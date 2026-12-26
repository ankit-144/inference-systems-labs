// Package sim is a discrete-event simulator of one LLM serving engine: a scheduler deciding, every
// iteration, which sequences run, against a KV-cache memory manager, with step times from the roofline
// model in pkg/model. It reproduces the qualitative behaviour of static batching, Orca/vLLM-style
// continuous batching, and Sarathi-style chunked prefill. It is a teaching model, not a vLLM clone.
package sim

import (
	"inferencelabs/pkg/kv"
	"inferencelabs/pkg/model"
)

type Policy int

const (
	// Static: form a batch, run it to completion (longest sequence decides), then form the next.
	Static Policy = iota
	// Continuous: iteration-level scheduling. New sequences join and finished ones leave every step.
	// A step is either "prefill the newcomers" (decoders wait) or "decode everyone".
	Continuous
	// Chunked: every step has a token budget; decoders go first, leftover budget carries a slice of a
	// prompt. Mixed prefill+decode steps (Sarathi-Serve).
	Chunked
)

func (p Policy) String() string { return [...]string{"static", "continuous", "chunked"}[p] }

type KVMode int

const (
	KVReserve KVMode = iota // reserve MaxModelLen contiguous slots per sequence up front
	KVPaged                 // block table, grow on demand, preempt-by-recompute when full
)

func (k KVMode) String() string { return [...]string{"reserve", "paged"}[k] }

type Config struct {
	Model  model.Config
	HW     model.Hardware
	Eff    model.Efficiency
	Policy Policy

	MaxSeqs     int // max sequences in the running batch
	TokenBudget int // Chunked: tokens per step. Continuous: cap on prompt tokens per prefill step (0 = no cap)

	KV          KVMode
	KVTokens    int // KV capacity in tokens
	BlockSize   int // paged block size
	MaxModelLen int // reservation size in KVReserve mode
}

// DefaultConfig is an 8B model on an A100 with a roughly-realistic KV budget.
func DefaultConfig(p Policy) Config {
	return Config{Model: model.Llama8B, HW: model.A100, Eff: model.DefaultEff, Policy: p, MaxSeqs: 64,
		TokenBudget: 512, KV: KVPaged, KVTokens: model.KVCapacityTokens(model.Llama8B, model.A100, 0.1),
		BlockSize: 16, MaxModelLen: 4096}
}

type seq struct {
	req       Request
	need      int // tokens to (re)prefill
	prefilled int
	kv        int // tokens currently in the KV cache
	gen       int
	running   bool
	first     float64
	last      float64
	maxGap    float64
	preempts  int
	done      float64
}

type kvm interface {
	admit(id, need int) bool
	grow(id int) bool
	free(id int)
	util() (stored, total int)
}

type pagedKV struct {
	p         *kv.Paged
	watermark int
}

func (m *pagedKV) admit(id, need int) bool {
	blocks := (need + m.p.BlockSize - 1) / m.p.BlockSize
	return m.p.FreeBlocks() >= blocks+m.watermark && m.p.Allocate(id, need) == nil
}
func (m *pagedKV) grow(id int) bool { return m.p.Append(id) == nil }
func (m *pagedKV) free(id int)      { m.p.Free(id) }
func (m *pagedKV) util() (int, int) { s := m.p.Stats(); return s.TokensStored, s.SlotsTotal }

type reserveKV struct {
	c       *kv.Contig
	reserve int
	fill    map[int]int
}

func (m *reserveKV) admit(id, need int) bool {
	if m.c.Allocate(id, m.reserve, need) != nil {
		return false
	}
	m.fill[id] = need
	return true
}
func (m *reserveKV) grow(id int) bool { m.fill[id]++; m.c.SetTokens(id, m.fill[id]); return true }
func (m *reserveKV) free(id int)      { m.c.Free(id); delete(m.fill, id) }
func (m *reserveKV) util() (int, int) { s := m.c.Stats(); return s.TokensStored, s.SlotsTotal }

// Result is what a run measured.
type Result struct {
	Policy, KV  string
	Completed   int
	Rejected    int
	Makespan    float64
	Throughput  float64 // output tokens / second
	TTFTp50     float64
	TTFTp99     float64
	E2Ep50      float64
	E2Ep99      float64
	TPOTp50     float64 // mean seconds/token after the first, per request
	ITLp99      float64 // 99th percentile gap between consecutive tokens of the same request
	ITLMax      float64
	AvgBatch    float64
	AvgKVUtil   float64 // tokens stored / capacity, time weighted
	Preemptions int
}

// Run simulates the trace to completion.
func Run(cfg Config, reqs []Request) Result {
	var mem kvm
	if cfg.KV == KVPaged {
		mem = &pagedKV{p: kv.NewPaged(cfg.KVTokens/cfg.BlockSize, cfg.BlockSize), watermark: max(1, cfg.KVTokens/cfg.BlockSize/100)}
	} else {
		mem = &reserveKV{c: kv.NewContig(cfg.KVTokens), reserve: cfg.MaxModelLen, fill: map[int]int{}}
	}
	var (
		now       float64
		next      int
		waiting   []*seq
		running   []*seq
		all       []*seq
		gaps      []float64
		rejected  int
		preempts  int
		batchArea float64
		utilArea  float64
	)
	remove := func(s *seq) {
		for i, r := range running {
			if r == s {
				running = append(running[:i], running[i+1:]...)
				break
			}
		}
		s.running = false
	}
	preempt := func(s *seq) {
		mem.free(s.req.ID)
		remove(s)
		s.need, s.prefilled, s.kv = s.req.Prompt+s.gen, 0, 0
		s.preempts++
		preempts++
		waiting = append([]*seq{s}, waiting...)
	}
	emit := func(s *seq, t float64) {
		s.gen++
		if s.gen == 1 {
			s.first = t
		} else {
			g := t - s.last
			gaps = append(gaps, g)
			s.maxGap = max(s.maxGap, g)
		}
		s.last = t
		if s.gen >= s.req.Out {
			s.done = t
			mem.free(s.req.ID)
			remove(s)
			return
		}
		for !mem.grow(s.req.ID) { // need a slot for the token just produced
			var victim *seq
			for i := len(running) - 1; i >= 0; i-- {
				if running[i] != s {
					victim = running[i]
					break
				}
			}
			if victim == nil {
				preempt(s)
				return
			}
			preempt(victim)
		}
		s.kv++
	}

	for next < len(reqs) || len(waiting) > 0 || len(running) > 0 {
		for next < len(reqs) && reqs[next].Arrival <= now {
			s := &seq{req: reqs[next], need: reqs[next].Prompt}
			all = append(all, s)
			waiting = append(waiting, s)
			next++
		}
		if len(running) == 0 && len(waiting) == 0 {
			now = reqs[next].Arrival
			continue
		}
		// ---- admission ----
		for len(waiting) > 0 && len(running) < cfg.MaxSeqs && !(cfg.Policy == Static && len(running) > 0 && running[0].gen > 0) {
			h := waiting[0]
			if !mem.admit(h.req.ID, h.need) {
				break
			}
			waiting = waiting[1:]
			h.running, h.kv = true, 0
			running = append(running, h)
		}
		if len(running) == 0 { // head request can never fit
			rejected++
			waiting[0].done = -1
			waiting = waiting[1:]
			continue
		}
		// ---- plan the step ----
		type chunk struct {
			s *seq
			n int
		}
		var pre []chunk
		var dec []*seq
		step := model.Step{}
		unprefilled := false
		for _, s := range running {
			if s.prefilled < s.need {
				unprefilled = true
			}
		}
		switch {
		case cfg.Policy == Chunked:
			budget := cfg.TokenBudget
			for _, s := range running {
				if s.prefilled >= s.need && budget > 0 {
					dec = append(dec, s)
					budget--
				}
			}
			for _, s := range running {
				if s.prefilled < s.need && budget > 0 {
					n := min(budget, s.need-s.prefilled)
					pre = append(pre, chunk{s, n})
					budget -= n
				}
			}
		case unprefilled: // prefill-only step; decoders stall
			budget := cfg.TokenBudget
			if budget == 0 {
				budget = 1 << 30
			}
			for _, s := range running {
				if s.prefilled < s.need && budget > 0 {
					n := min(budget, s.need-s.prefilled)
					pre = append(pre, chunk{s, n})
					budget -= n
				}
			}
		default:
			dec = append(dec, running...)
		}
		for _, c := range pre {
			step.NewTokens += c.n
			step.CtxTokens += c.s.kv
		}
		for _, s := range dec {
			step.NewTokens++
			step.CtxTokens += s.kv
		}
		dt := model.StepTime(cfg.Model, cfg.HW, cfg.Eff, step)
		stored, total := mem.util()
		batchArea += dt * float64(len(running))
		utilArea += dt * float64(stored) / float64(total)
		now += dt
		// ---- apply ----
		for _, c := range pre {
			c.s.prefilled += c.n
			c.s.kv += c.n
			if c.s.prefilled == c.s.need && c.s.running {
				emit(c.s, now)
			}
		}
		for _, s := range dec {
			if s.running {
				emit(s, now)
			}
		}
	}

	res := Result{Policy: cfg.Policy.String(), KV: cfg.KV.String(), Rejected: rejected, Preemptions: preempts}
	var ttft, e2e, tpot []float64
	outTok := 0
	for _, s := range all {
		if s.done <= 0 {
			continue
		}
		res.Completed++
		outTok += s.req.Out
		ttft = append(ttft, s.first-s.req.Arrival)
		e2e = append(e2e, s.done-s.req.Arrival)
		if s.req.Out > 1 {
			tpot = append(tpot, (s.done-s.first)/float64(s.req.Out-1))
		}
		res.Makespan = max(res.Makespan, s.done)
	}
	if len(reqs) > 0 {
		res.Makespan -= reqs[0].Arrival
	}
	res.Throughput = float64(outTok) / res.Makespan
	res.TTFTp50, res.TTFTp99 = Percentile(ttft, 50), Percentile(ttft, 99)
	res.E2Ep50, res.E2Ep99 = Percentile(e2e, 50), Percentile(e2e, 99)
	res.TPOTp50 = Percentile(tpot, 50)
	res.ITLp99, res.ITLMax = Percentile(gaps, 99), Percentile(gaps, 100)
	if now > 0 {
		res.AvgBatch, res.AvgKVUtil = batchArea/now, utilArea/now
	}
	return res
}
