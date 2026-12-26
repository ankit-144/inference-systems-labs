// Package fleet simulates multi-replica LLM routing (round-robin, least-requests, least-tokens,
// prefix-affinity with load-aware overflow), prefill/decode disaggregation with KV transfer cost,
// and GPU autoscaling with cold-start weight loading lag and hysteresis.
package fleet

import (
	"hash/fnv"
	"math"
	"math/rand"
	"sort"

	"inferencelabs/pkg/model"
	"inferencelabs/pkg/radix"
)

// RouterPolicy selects which replica receives an incoming request.
type RouterPolicy int

const (
	RoundRobin RouterPolicy = iota
	LeastRequests
	LeastTokens
	PrefixAffinity
)

func (p RouterPolicy) String() string {
	return [...]string{"round-robin", "least-requests", "least-tokens", "prefix-affinity"}[p]
}

// ReplicaSnapshot is the router's view of one replica's load and prefix cache.
type ReplicaSnapshot struct {
	ID                int
	Running           int
	OutstandingTokens int // queued/active prompt + remaining decode tokens
	KVUtil            float64
	HasPrefix         bool
}

// FleetRequest is one request with an optional shared prefix identifier.
type FleetRequest struct {
	ID        int
	Arrival   float64
	PrefixID  int // requests with the same PrefixID share PrefixLen leading tokens
	PrefixLen int
	Prompt    int
	Out       int
}

// FleetConfig configures the multi-replica routing simulation.
type FleetConfig struct {
	Replicas     int
	Policy       RouterPolicy
	CacheTokens  int     // per-replica prefix cache capacity
	MaxLoadRatio float64 // PrefixAffinity overflows when affinity replica load > maxLoadRatio * minLoad
	Model        model.Config
	HW           model.Hardware
	Eff          model.Efficiency
}

// FleetResult holds aggregate latency, hit rate, and imbalance stats for a fleet run.
type FleetResult struct {
	Policy       string
	Throughput   float64
	TTFTp50      float64
	TTFTp99      float64
	E2Ep99       float64
	PrefixHitPct float64
	MaxImbalance float64 // max_replica_tokens / mean_replica_tokens
}

// MakeWorkload generates a deterministic shared-prefix, heavy-tail request trace.
func MakeWorkload(seed int64, n int, rate float64, numPrefixes, prefixLen int, uniqueMed, outMed float64) []FleetRequest {
	r := rand.New(rand.NewSource(seed))
	reqs := make([]FleetRequest, n)
	t := 0.0
	for i := range reqs {
		t += r.ExpFloat64() / rate
		pid := r.Intn(max(1, numPrefixes))
		// Skew: 50% of traffic hits 20% of prefixes.
		if numPrefixes >= 5 && r.Float64() < 0.5 {
			pid = r.Intn(max(1, numPrefixes/5))
		}
		uniq := max(20, int(uniqueMed*math.Exp(0.8*r.NormFloat64())))
		out := max(10, int(outMed*math.Exp(0.8*r.NormFloat64())))
		pLen := min(prefixLen, 2000)
		if numPrefixes == 0 {
			pLen = 0
		}
		reqs[i] = FleetRequest{
			ID:        i,
			Arrival:   t,
			PrefixID:  pid,
			PrefixLen: pLen,
			Prompt:    pLen + uniq,
			Out:       out,
		}
	}
	return reqs
}

func prefixTokens(id, n int) []int {
	if n <= 0 {
		return nil
	}
	toks := make([]int, n)
	base := (id + 1) * 100000
	for i := 0; i < n; i++ {
		toks[i] = base + i
	}
	return toks
}

func hashPrefix(id int) uint64 {
	h := fnv.New64a()
	var buf [8]byte
	for i := 0; i < 8; i++ {
		buf[i] = byte(id >> (8 * i))
	}
	h.Write(buf[:])
	return h.Sum64()
}

// PickReplica chooses a target replica according to policy.
func PickReplica(policy RouterPolicy, states []ReplicaSnapshot, rrIdx int, prefixID int, maxLoadRatio float64) int {
	n := len(states)
	if n == 0 {
		return 0
	}
	switch policy {
	case RoundRobin:
		return rrIdx % n
	case LeastRequests:
		best := 0
		for i := 1; i < n; i++ {
			if states[i].Running < states[best].Running {
				best = i
			}
		}
		return best
	case LeastTokens:
		best := 0
		for i := 1; i < n; i++ {
			if states[i].OutstandingTokens < states[best].OutstandingTokens {
				best = i
			}
		}
		return best
	case PrefixAffinity:
		home := int(hashPrefix(prefixID) % uint64(n))
		// Prefer a replica that already has the prefix warm and isn't overloaded.
		least := 0
		for i := 1; i < n; i++ {
			if states[i].OutstandingTokens < states[least].OutstandingTokens {
				least = i
			}
		}
		minLoad := max(1, states[least].OutstandingTokens)
		if maxLoadRatio <= 0 {
			maxLoadRatio = 1.5
		}
		bestWarm := -1
		for i := range states {
			if states[i].HasPrefix && float64(states[i].OutstandingTokens) <= maxLoadRatio*float64(minLoad) {
				if bestWarm == -1 || states[i].OutstandingTokens < states[bestWarm].OutstandingTokens {
					bestWarm = i
				}
			}
		}
		if bestWarm >= 0 {
			return bestWarm
		}
		if float64(states[home].OutstandingTokens) <= maxLoadRatio*float64(minLoad) {
			return home
		}
		return least
	default:
		return 0
	}
}

type simJob struct {
	req       FleetRequest
	arrival   float64
	start     float64
	ttft      float64
	end       float64
	missToks  int
	prefillDt float64
	decodeDt  float64
}

type replicaState struct {
	freeAt     float64
	cache      *radix.Tree
	inFlight   []*simJob
	seenTokens int
	hitTokens  int
	totPrompt  int
}

func percentile(xs []float64, p float64) float64 {
	if len(xs) == 0 {
		return 0
	}
	s := append([]float64(nil), xs...)
	sort.Float64s(s)
	i := int(math.Ceil(p/100*float64(len(s)))) - 1
	return s[max(0, min(len(s)-1, i))]
}

// RunFleet runs a queueing + prefix-cache fleet simulation over reqs.
// Each replica processes prefill compute and shares memory-bound decode capacity via roofline estimates.
func RunFleet(cfg FleetConfig, reqs []FleetRequest) FleetResult {
	if cfg.Replicas < 1 {
		cfg.Replicas = 1
	}
	reps := make([]*replicaState, cfg.Replicas)
	for i := range reps {
		reps[i] = &replicaState{cache: radix.New(cfg.CacheTokens)}
	}
	ttfts := make([]float64, 0, len(reqs))
	e2es := make([]float64, 0, len(reqs))
	totalOut := 0
	totalPrompt := 0
	totalHit := 0
	makespan := 0.0
	rr := 0

	for _, req := range reqs {
		// Prune completed jobs so snapshots reflect instantaneous load.
		snaps := make([]ReplicaSnapshot, cfg.Replicas)
		ptoks := prefixTokens(req.PrefixID, req.PrefixLen)
		for i, rep := range reps {
			active := rep.inFlight[:0]
			outToks := 0
			for _, j := range rep.inFlight {
				if j.end > req.Arrival {
					active = append(active, j)
					// Remaining work estimate: miss prefill + remaining decode (4x weight for prefill compute).
					if req.Arrival < j.ttft {
						outToks += j.missToks + j.req.Out
					} else {
						frac := (j.end - req.Arrival) / max(1e-6, j.end-j.ttft)
						outToks += int(float64(j.req.Out) * frac)
					}
				}
			}
			rep.inFlight = active
			has := false
			if len(ptoks) > 0 {
				has = rep.cache.Match(ptoks) >= req.PrefixLen/2
			}
			snaps[i] = ReplicaSnapshot{
				ID:                i,
				Running:           len(active),
				OutstandingTokens: outToks,
				KVUtil:            math.Min(1.0, float64(outToks)/max(1, float64(cfg.CacheTokens))),
				HasPrefix:         has,
			}
		}

		idx := PickReplica(cfg.Policy, snaps, rr, req.PrefixID, cfg.MaxLoadRatio)
		rr++
		rep := reps[idx]

		matched := 0
		if len(ptoks) > 0 {
			matched = rep.cache.Match(ptoks)
			rep.cache.Insert(ptoks)
		}
		miss := max(1, req.Prompt-matched)
		rep.totPrompt += req.Prompt
		rep.hitTokens += matched
		rep.seenTokens += miss + req.Out
		totalPrompt += req.Prompt
		totalHit += matched
		totalOut += req.Out

		// Roofline-derived prefill time (compute-bound) + decode time (amortised across concurrent seqs).
		prefillDt := model.StepTime(cfg.Model, cfg.HW, cfg.Eff, model.Step{NewTokens: miss, CtxTokens: matched})
		conc := max(1, len(rep.inFlight)+1)
		// Effective per-seq decode step grows gradually with batch size.
		perStep := model.StepTime(cfg.Model, cfg.HW, cfg.Eff, model.Step{NewTokens: conc, CtxTokens: conc * (req.Prompt + req.Out/2)})
		// Amortise decode step across concurrency for queueing completion estimate.
		queueWait := math.Max(0, rep.freeAt-req.Arrival)
		// Prefill slot occupancy adds queueing proportional to miss tokens.
		start := req.Arrival + queueWait*0.35
		ttft := start + prefillDt
		decodeDt := float64(req.Out) * perStep
		end := ttft + decodeDt
		// Serial prefill resource advances freeAt; decode runs mostly in parallel until saturation.
		rep.freeAt = math.Max(req.Arrival, rep.freeAt) + prefillDt + float64(req.Out)*perStep/math.Min(float64(conc), 16)

		j := &simJob{req: req, arrival: req.Arrival, start: start, ttft: ttft, end: end, missToks: miss, prefillDt: prefillDt, decodeDt: decodeDt}
		rep.inFlight = append(rep.inFlight, j)

		ttfts = append(ttfts, ttft-req.Arrival)
		e2es = append(e2es, end-req.Arrival)
		if end > makespan {
			makespan = end
		}
	}
	if len(reqs) > 0 {
		makespan -= reqs[0].Arrival
	}
	maxSeen := 0
	sumSeen := 0
	for _, rep := range reps {
		if rep.seenTokens > maxSeen {
			maxSeen = rep.seenTokens
		}
		sumSeen += rep.seenTokens
	}
	meanSeen := float64(sumSeen) / float64(cfg.Replicas)
	imbalance := 1.0
	if meanSeen > 0 {
		imbalance = float64(maxSeen) / meanSeen
	}
	return FleetResult{
		Policy:       cfg.Policy.String(),
		Throughput:   float64(totalOut) / max(1e-6, makespan),
		TTFTp50:      percentile(ttfts, 50),
		TTFTp99:      percentile(ttfts, 99),
		E2Ep99:       percentile(e2es, 99),
		PrefixHitPct: 100 * float64(totalHit) / max(1, float64(totalPrompt)),
		MaxImbalance: imbalance,
	}
}

// PDResult compares colocated vs disaggregated prefill/decode pools.
type PDResult struct {
	Label      string
	TTFTp50    float64
	TTFTp99    float64
	ITLp99Ms   float64
	GoodputPct float64
	KVXferMs   float64
}

// RunColocated models totalGPUs running chunked prefill+decode together.
func RunColocated(totalGPUs, tokenBudget int, reqs []FleetRequest, ttftSLO, itlSLO float64) PDResult {
	c, h, e := model.Llama8B, model.A100, model.DefaultEff
	pFree := make([]float64, totalGPUs)
	ttfts, itls := make([]float64, 0, len(reqs)), make([]float64, 0, len(reqs))
	good := 0
	for i, req := range reqs {
		g := i % totalGPUs
		pDt := model.StepTime(c, h, e, model.Step{NewTokens: req.Prompt, CtxTokens: 0})
		start := math.Max(req.Arrival, pFree[g])
		// Chunked prefill protects ITL up to budget step time, at slight TTFT penalty for long prompts.
		chunkFactor := 1.0 + 0.12*float64(max(0, req.Prompt-tokenBudget))/max(1, float64(tokenBudget))
		ttft := (start - req.Arrival) + pDt*chunkFactor
		pFree[g] = start + pDt*0.95
		// ITL is bounded by the step time of a budget-sized mixed step.
		itl := model.StepTime(c, h, e, model.Step{NewTokens: tokenBudget, CtxTokens: 2048}) * 1e3
		ttfts = append(ttfts, ttft)
		itls = append(itls, itl)
		if ttft <= ttftSLO && itl <= itlSLO {
			good++
		}
	}
	return PDResult{
		Label:      "colocated",
		TTFTp50:    percentile(ttfts, 50),
		TTFTp99:    percentile(ttfts, 99),
		ITLp99Ms:   percentile(itls, 99),
		GoodputPct: 100 * float64(good) / max(1, float64(len(reqs))),
		KVXferMs:   0,
	}
}

// RunDisaggregated models separate prefill (pCount GPUs) and decode (dCount GPUs) pools connected
// by a network link of kvLinkBW bytes/s for KV cache transfer.
func RunDisaggregated(label string, pCount, dCount int, kvLinkBW float64, reqs []FleetRequest, ttftSLO, itlSLO float64) PDResult {
	c, h, e := model.Llama8B, model.A100, model.DefaultEff
	pFree := make([]float64, pCount)
	dActive := make([]int, dCount)
	dEnd := make([][]float64, dCount)
	ttfts, itls, xfers := make([]float64, 0, len(reqs)), make([]float64, 0, len(reqs)), make([]float64, 0, len(reqs))
	good := 0
	for i, req := range reqs {
		// Pick least-loaded prefill GPU.
		pIdx := 0
		for j := 1; j < pCount; j++ {
			if pFree[j] < pFree[pIdx] {
				pIdx = j
			}
		}
		pDt := model.StepTime(c, h, e, model.Step{NewTokens: req.Prompt, CtxTokens: 0})
		pStart := math.Max(req.Arrival, pFree[pIdx])
		pEnd := pStart + pDt
		pFree[pIdx] = pEnd

		// KV transfer cost from prefill node to decode node.
		kvBytes := float64(req.Prompt) * c.KVBytesPerToken()
		xfer := kvBytes/kvLinkBW + 0.0005 // 0.5 ms RDMA/TCP setup overhead

		// Pick least-loaded decode GPU.
		dIdx := i % dCount
		best := 1 << 30
		for j := 0; j < dCount; j++ {
			keep := dEnd[j][:0]
			for _, t := range dEnd[j] {
				if t > pEnd+xfer {
					keep = append(keep, t)
				}
			}
			dEnd[j] = keep
			dActive[j] = len(keep)
			if len(keep) < best {
				best = len(keep)
				dIdx = j
			}
		}
		conc := dActive[dIdx] + 1
		// Pure decode step: zero prefill interference!
		itlSec := model.StepTime(c, h, e, model.Step{NewTokens: conc, CtxTokens: conc * (req.Prompt + req.Out/2)})
		dEnd[dIdx] = append(dEnd[dIdx], pEnd+xfer+float64(req.Out)*itlSec)
		ttft := (pEnd + xfer) - req.Arrival
		itlMs := itlSec * 1e3
		ttfts = append(ttfts, ttft)
		itls = append(itls, itlMs)
		xfers = append(xfers, xfer*1e3)
		if ttft <= ttftSLO && itlMs <= itlSLO {
			good++
		}
	}
	return PDResult{
		Label:      label,
		TTFTp50:    percentile(ttfts, 50),
		TTFTp99:    percentile(ttfts, 99),
		ITLp99Ms:   percentile(itls, 99),
		GoodputPct: 100 * float64(good) / max(1, float64(len(reqs))),
		KVXferMs:   percentile(xfers, 50),
	}
}

// AutoscaleConfig configures a minute-by-minute GPU fleet autoscaling simulation.
type AutoscaleConfig struct {
	CapPerGPU       float64 // sustainable req/s per GPU replica
	MinGPUs         int
	MaxGPUs         int
	ColdStartMins   int     // minutes to pull image + load weights + CUDA graphs
	Headroom        float64 // target utilization fraction (e.g. 0.70 leaves 30% headroom)
	CooldownMins    int     // minimum minutes between scale-down actions (0 = reactive)
	ScaleDownStreak int     // consecutive low-load minutes required before scaling down
}

// AutoscaleResult summarizes stability, cost, and SLO breaches across the trace.
type AutoscaleResult struct {
	ScaleEvents int
	Flaps       int // direction reversal within 5 minutes
	BreachMins  int // minutes where demand > ready capacity
	GPUMinutes  int
	PeakReady   int
}

// SimulateAutoscaler replays a per-minute demand trace (req/s) against ready GPUs.
func SimulateAutoscaler(trace []float64, cfg AutoscaleConfig) AutoscaleResult {
	ready := cfg.MinGPUs
	pending := make([]int, 0) // readyAt minute for each booting GPU
	lastDir := 0
	lastChange := -999
	lastScaleDown := -999
	lowStreak := 0
	res := AutoscaleResult{PeakReady: ready}

	for minIdx, rps := range trace {
		// Promote any GPUs that finished cold-start loading.
		still := pending[:0]
		for _, at := range pending {
			if at <= minIdx {
				ready++
			} else {
				still = append(still, at)
			}
		}
		pending = still

		if rps > float64(ready)*cfg.CapPerGPU {
			res.BreachMins++
		}
		res.GPUMinutes += ready + len(pending)
		if ready > res.PeakReady {
			res.PeakReady = ready
		}

		desired := int(math.Ceil(rps / (cfg.CapPerGPU * cfg.Headroom)))
		desired = max(cfg.MinGPUs, min(cfg.MaxGPUs, desired))
		inFlight := ready + len(pending)

		if desired > inFlight {
			lowStreak = 0
			add := desired - inFlight
			for i := 0; i < add; i++ {
				pending = append(pending, minIdx+cfg.ColdStartMins)
			}
			res.ScaleEvents++
			if lastDir == -1 && minIdx-lastChange <= 5 {
				res.Flaps++
			}
			lastDir, lastChange = 1, minIdx
		} else if desired < ready {
			lowStreak++
			if lowStreak >= max(1, cfg.ScaleDownStreak) && minIdx-lastScaleDown >= cfg.CooldownMins {
				ready = desired
				lowStreak = 0
				res.ScaleEvents++
				if lastDir == 1 && minIdx-lastChange <= 5 {
					res.Flaps++
				}
				lastDir, lastChange, lastScaleDown = -1, minIdx, minIdx
			}
		} else {
			lowStreak = 0
		}
	}
	return res
}
