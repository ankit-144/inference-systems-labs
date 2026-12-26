// Package agent models a durable agent runtime: append-only event log, leases with monotonic
// fencing tokens (Gray & Cheriton / Kleppmann), idempotent tool execution, crash-and-resume replay,
// and per-tenant fair scheduling under noisy-neighbor bursts.
package agent

import (
	"errors"
	"math/rand"
)

var (
	ErrStaleFence = errors.New("agent: stale fencing token")
	ErrNoLease    = errors.New("agent: lease not held by worker")
)

// SideEffectClass distinguishes safe-to-retry reads from writes requiring idempotency keys.
type SideEffectClass string

const (
	ReadOnly      SideEffectClass = "read_only"
	Idempotent    SideEffectClass = "idempotent_write"
	NonIdempotent SideEffectClass = "non_idempotent"
)

// Event is one immutable record in a run's append-only durable log.
type Event struct {
	Seq            int
	RunID          string
	Type           string // "model_call", "tool_intent", "tool_result", "completed"
	Step           int
	FenceToken     uint64
	IdempotencyKey string
	Payload        string
}

// EventLog stores durable run events in strict append order.
type EventLog struct {
	events []Event
}

func (l *EventLog) Append(e Event) Event {
	e.Seq = len(l.events)
	l.events = append(l.events, e)
	return e
}

func (l *EventLog) EventsFor(runID string) []Event {
	var out []Event
	for _, e := range l.events {
		if e.RunID == runID {
			out = append(out, e)
		}
	}
	return out
}

// Lease represents exclusive time-bounded ownership of a run.
type Lease struct {
	RunID     string
	Owner     string
	Token     uint64 // monotonically increasing fencing token
	ExpiresAt int64
}

// LeaseStore coordinates worker leases and rejects stale fencing tokens.
type LeaseStore struct {
	nextToken uint64
	leases    map[string]Lease
	highWater map[string]uint64 // highest fencing token ever issued per run
}

func NewLeaseStore() *LeaseStore {
	return &LeaseStore{
		leases:    map[string]Lease{},
		highWater: map[string]uint64{},
	}
}

// Acquire grants a lease if none is active or the current lease has expired.
func (s *LeaseStore) Acquire(runID, workerID string, now, ttl int64) (Lease, bool) {
	if cur, ok := s.leases[runID]; ok && cur.ExpiresAt > now && cur.Owner != workerID {
		return Lease{}, false
	}
	s.nextToken++
	l := Lease{RunID: runID, Owner: workerID, Token: s.nextToken, ExpiresAt: now + ttl}
	s.leases[runID] = l
	if l.Token > s.highWater[runID] {
		s.highWater[runID] = l.Token
	}
	return l, true
}

// Renew extends an existing lease only if owned by workerID with matching unexpired token.
func (s *LeaseStore) Renew(runID, workerID string, token uint64, now, ttl int64) bool {
	cur, ok := s.leases[runID]
	if !ok || cur.Owner != workerID || cur.Token != token || cur.ExpiresAt <= now {
		return false
	}
	cur.ExpiresAt = now + ttl
	s.leases[runID] = cur
	return true
}

// Release relinquishes ownership when owner and token match.
func (s *LeaseStore) Release(runID, workerID string, token uint64) bool {
	cur, ok := s.leases[runID]
	if !ok || cur.Owner != workerID || cur.Token != token {
		return false
	}
	delete(s.leases, runID)
	return true
}

// ValidateFence returns true iff token is at least as new as the highest token issued for runID.
// Storage backends enforce this check on every write to defeat zombie workers after GC pauses.
func (s *LeaseStore) ValidateFence(runID string, token uint64) bool {
	hw, ok := s.highWater[runID]
	return ok && token >= hw && token > 0
}

// IdempotentToolBus ensures each idempotency key executes its underlying side effect at most once.
type IdempotentToolBus struct {
	results map[string]string
	Execs   map[string]int // actual side-effect executions per key
	Hits    int            // cached replays served without re-executing
}

func NewToolBus() *IdempotentToolBus {
	return &IdempotentToolBus{
		results: map[string]string{},
		Execs:   map[string]int{},
	}
}

// Execute runs fn once per key; subsequent calls with the same key return the cached result.
func (b *IdempotentToolBus) Execute(key string, fn func() string) (result string, replayed bool) {
	if prev, ok := b.results[key]; ok {
		b.Hits++
		return prev, true
	}
	res := fn()
	b.results[key] = res
	b.Execs[key]++
	return res, false
}

// CrashResumeResult summarizes a crash-mid-run and replay recovery test.
type CrashResumeResult struct {
	TotalSteps      int
	CrashAfterStep  int
	ReplayedSteps   int
	FreshModelCalls int
	ToolExecutions  int
	DuplicateTools  int
}

// SimulateCrashAndResume runs a totalSteps agent loop, crashes worker-1 after crashAfter,
// acquires a new fenced lease on worker-2, and resumes from the durable event log.
func SimulateCrashAndResume(totalSteps, crashAfter int) CrashResumeResult {
	log := &EventLog{}
	ls := NewLeaseStore()
	bus := NewToolBus()
	runID := "run-42"

	l1, _ := ls.Acquire(runID, "worker-1", 0, 30)
	freshCalls := 0
	for step := 1; step <= crashAfter; step++ {
		log.Append(Event{RunID: runID, Type: "model_call", Step: step, FenceToken: l1.Token})
		freshCalls++
		key := runID + ":step:" + string(rune('A'+step%26))
		bus.Execute(key, func() string { return "ok" })
		log.Append(Event{RunID: runID, Type: "tool_result", Step: step, FenceToken: l1.Token, IdempotencyKey: key})
	}
	// Worker-1 dies; lease expires at t=30. Worker-2 acquires lease at t=31 with higher fencing token.
	l2, _ := ls.Acquire(runID, "worker-2", 31, 30)
	completed := map[int]bool{}
	replayed := 0
	for _, ev := range log.EventsFor(runID) {
		if ev.Type == "tool_result" {
			completed[ev.Step] = true
			replayed++
		}
	}
	for step := 1; step <= totalSteps; step++ {
		if completed[step] {
			continue
		}
		if !ls.ValidateFence(runID, l2.Token) {
			panic("worker-2 fence rejected")
		}
		log.Append(Event{RunID: runID, Type: "model_call", Step: step, FenceToken: l2.Token})
		freshCalls++
		key := runID + ":step:" + string(rune('A'+step%26))
		bus.Execute(key, func() string { return "ok" })
		log.Append(Event{RunID: runID, Type: "tool_result", Step: step, FenceToken: l2.Token, IdempotencyKey: key})
	}
	dups, execs := 0, 0
	for _, n := range bus.Execs {
		execs += n
		if n > 1 {
			dups += n - 1
		}
	}
	return CrashResumeResult{
		TotalSteps:      totalSteps,
		CrashAfterStep:  crashAfter,
		ReplayedSteps:   replayed,
		FreshModelCalls: freshCalls,
		ToolExecutions:  execs,
		DuplicateTools:  dups,
	}
}

// SplitBrainResult tracks stale writes across GC-pause trials.
type SplitBrainResult struct {
	Trials       int
	StaleAttempt int
	StaleWritten int
	StaleBlocked int
}

// SimulateSplitBrain models worker-1 stalling in a GC pause past lease expiry while worker-2
// takes over with a newer fencing token. Without fencing, worker-1 corrupts state on every trial.
func SimulateSplitBrain(seed int64, trials int, useFencing bool) SplitBrainResult {
	r := rand.New(rand.NewSource(seed))
	res := SplitBrainResult{Trials: trials}
	for i := 0; i < trials; i++ {
		ls := NewLeaseStore()
		runID := "run-sb"
		l1, _ := ls.Acquire(runID, "worker-1", 0, 10)
		// Worker-1 freezes for pause > TTL.
		pause := int64(11 + r.Intn(20))
		_, ok := ls.Acquire(runID, "worker-2", pause, 10)
		if !ok {
			continue
		}
		res.StaleAttempt++
		if useFencing {
			if ls.ValidateFence(runID, l1.Token) {
				res.StaleWritten++
			} else {
				res.StaleBlocked++
			}
		} else {
			res.StaleWritten++
		}
	}
	return res
}

// QueueJob represents a tenant's agent step waiting for a worker slot.
type QueueJob struct {
	Tenant string
	Arrive int
	Dur    int
}

// FairResult compares tail wait time between noisy and interactive tenants.
type FairResult struct {
	Policy            string
	InteractiveAvgWt  float64
	InteractiveMaxWt  int
	NoisyAvgWt        float64
	NoisyMaxWt        int
}

// SimulateTenantQueue runs a single-worker or multi-worker queue comparing FIFO vs weighted
// round-robin (per-tenant fairness) when a noisy tenant floods 40 jobs alongside 10 interactive jobs.
func SimulateTenantQueue(fair bool, workers int) FairResult {
	jobs := make([]QueueJob, 0, 50)
	for i := 0; i < 40; i++ {
		jobs = append(jobs, QueueJob{Tenant: "noisy", Arrive: 0, Dur: 1})
	}
	for i := 0; i < 10; i++ {
		jobs = append(jobs, QueueJob{Tenant: "interactive", Arrive: 1, Dur: 1})
	}
	type item struct {
		j QueueJob
	}
	noisyQ := []item{}
	interQ := []item{}
	for _, j := range jobs {
		if j.Tenant == "noisy" {
			noisyQ = append(noisyQ, item{j})
		} else {
			interQ = append(interQ, item{j})
		}
	}
	fifo := append([]QueueJob(nil), jobs...)
	slotFree := make([]int, max(1, workers))
	var interWaits, noisyWaits []int

	nextWorker := func() int {
		b := 0
		for i := 1; i < len(slotFree); i++ {
			if slotFree[i] < slotFree[b] {
				b = i
			}
		}
		return b
	}

	if !fair {
		for _, j := range fifo {
			w := nextWorker()
			start := max(slotFree[w], j.Arrive)
			slotFree[w] = start + j.Dur
			wait := start - j.Arrive
			if j.Tenant == "interactive" {
				interWaits = append(interWaits, wait)
			} else {
				noisyWaits = append(noisyWaits, wait)
			}
		}
	} else {
		turn := 0
		for len(noisyQ) > 0 || len(interQ) > 0 {
			w := nextWorker()
			now := slotFree[w]
			var j QueueJob
			// Strict round-robin between tenants with ready jobs.
			pickInter := (turn%2 == 1 && len(interQ) > 0 && interQ[0].j.Arrive <= now) || (len(noisyQ) == 0 && len(interQ) > 0)
			if !pickInter && len(interQ) > 0 && interQ[0].j.Arrive <= now && turn%2 == 0 && len(noisyQ) > 0 && now == 0 {
				pickInter = false
			}
			if pickInter {
				j = interQ[0].j
				interQ = interQ[1:]
			} else if len(noisyQ) > 0 {
				j = noisyQ[0].j
				noisyQ = noisyQ[1:]
			} else {
				j = interQ[0].j
				interQ = interQ[1:]
			}
			turn++
			start := max(now, j.Arrive)
			slotFree[w] = start + j.Dur
			wait := start - j.Arrive
			if j.Tenant == "interactive" {
				interWaits = append(interWaits, wait)
			} else {
				noisyWaits = append(noisyWaits, wait)
			}
		}
	}
	avgMax := func(xs []int) (float64, int) {
		sum, mx := 0, 0
		for _, v := range xs {
			sum += v
			if v > mx {
				mx = v
			}
		}
		return float64(sum) / max(1, float64(len(xs))), mx
	}
	ia, im := avgMax(interWaits)
	na, nm := avgMax(noisyWaits)
	pol := "FIFO"
	if fair {
		pol = "fair-rr"
	}
	return FairResult{
		Policy:           pol,
		InteractiveAvgWt: ia,
		InteractiveMaxWt: im,
		NoisyAvgWt:       na,
		NoisyMaxWt:       nm,
	}
}
