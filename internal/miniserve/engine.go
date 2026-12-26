// Package miniserve is a small LLM-serving engine with a FAKE model: the scheduler, queue, KV-block
// accounting, streaming and backpressure are real; the forward pass is a sleep whose length comes from the
// roofline model in pkg/model. That makes every systems behaviour observable on a laptop with no GPU.
package miniserve

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"time"

	"inferencelabs/pkg/kv"
	"inferencelabs/pkg/model"
)

var (
	ErrOverloaded = errors.New("queue full")
	ErrDraining   = errors.New("server draining")
	ErrTooLong    = errors.New("request can never fit in KV cache")
)

type Mode string

const (
	Continuous Mode = "continuous"
	Static     Mode = "static"
)

type Config struct {
	Mode        Mode
	MaxSeqs     int // batch slots
	MaxQueue    int // waiting requests allowed before we answer 429
	TokenBudget int // tokens per step (chunked prefill); 0 = unlimited prefill
	KVBlocks    int // paged KV capacity in blocks
	BlockSize   int
	TimeScale   float64 // simulated time runs this many times faster than wall clock (1 = real time)
	Model       model.Config
	HW          model.Hardware
	Eff         model.Efficiency
}

func DefaultConfig() Config {
	return Config{Mode: Continuous, MaxSeqs: 64, MaxQueue: 256, TokenBudget: 512, KVBlocks: 8192, BlockSize: 16, TimeScale: 1,
		Model: model.Llama8B, HW: model.A100, Eff: model.DefaultEff}
}

// Event is what a client reads from a Job: one per generated token, then the channel closes.
type Event struct {
	Index int
	Token int
}

type Job struct {
	ID        int
	Prompt    int
	MaxTokens int
	Events    chan Event
	ctx       context.Context
	submitted time.Time
	// scheduler-owned state
	need, prefilled, emitted int
	lastEmit                 time.Time
	running                  bool
	Err                      error // set before Events closes; read after
}

type Engine struct {
	cfg  Config
	mem  *kv.Paged
	in   chan *Job
	wake chan struct{}
	quit chan struct{}
	done chan struct{}

	queued   atomic.Int64 // jobs submitted but not yet admitted (channel + waiting)
	runningN atomic.Int64
	draining atomic.Bool
	nextID   atomic.Int64

	M  Metrics
	mu sync.Mutex // guards nothing but metrics.Counters map
}

type Metrics struct {
	TTFT, ITL, E2E, StepSec *Hist
	counters                sync.Map // string -> *atomic.Int64
}

func (m *Metrics) Inc(name string)       { m.counter(name).Add(1) }
func (m *Metrics) Get(name string) int64 { return m.counter(name).Load() }
func (m *Metrics) counter(name string) *atomic.Int64 {
	v, _ := m.counters.LoadOrStore(name, new(atomic.Int64))
	return v.(*atomic.Int64)
}

func NewEngine(cfg Config) *Engine {
	e := &Engine{cfg: cfg, mem: kv.NewPaged(cfg.KVBlocks, cfg.BlockSize), in: make(chan *Job, cfg.MaxQueue+1),
		wake: make(chan struct{}, 1), quit: make(chan struct{}), done: make(chan struct{})}
	lat := []float64{.001, .0025, .005, .01, .025, .05, .1, .25, .5, 1, 2.5, 5, 10, 30}
	e.M.TTFT, e.M.ITL, e.M.E2E, e.M.StepSec = NewHist(lat...), NewHist(lat...), NewHist(lat...), NewHist(lat...)
	go e.loop()
	return e
}

// Submit enqueues a request or fails fast (backpressure). It never blocks.
func (e *Engine) Submit(ctx context.Context, prompt, maxTokens int) (*Job, error) {
	if e.draining.Load() {
		e.M.Inc("rejected_draining")
		return nil, ErrDraining
	}
	if (prompt+maxTokens+e.cfg.BlockSize-1)/e.cfg.BlockSize > e.cfg.KVBlocks {
		e.M.Inc("rejected_too_long")
		return nil, ErrTooLong
	}
	if e.queued.Add(1) > int64(e.cfg.MaxQueue) {
		e.queued.Add(-1)
		e.M.Inc("rejected_overloaded")
		return nil, ErrOverloaded
	}
	j := &Job{ID: int(e.nextID.Add(1)), Prompt: prompt, MaxTokens: maxTokens, ctx: ctx, submitted: time.Now(),
		Events: make(chan Event, maxTokens+1), need: prompt}
	e.in <- j
	select {
	case e.wake <- struct{}{}:
	default:
	}
	return j, nil
}

// Shutdown stops accepting work, lets in-flight requests finish (until ctx expires), then stops the loop.
func (e *Engine) Shutdown(ctx context.Context) error {
	e.draining.Store(true)
	for e.queued.Load() > 0 || e.runningN.Load() > 0 {
		select {
		case <-ctx.Done():
			close(e.quit)
			<-e.done
			return ctx.Err()
		case <-time.After(5 * time.Millisecond):
		}
	}
	close(e.quit)
	<-e.done
	return nil
}

func (e *Engine) QueueDepth() int   { return int(e.queued.Load()) }
func (e *Engine) Running() int      { return int(e.runningN.Load()) }
func (e *Engine) KVUsedBlocks() int { return e.cfg.KVBlocks - e.mem.FreeBlocks() }

func fakeToken(id, i int) int { return (id*7919 + i*104729) % 50000 }

func (e *Engine) loop() {
	defer close(e.done)
	var waiting, running []*Job
	finish := func(j *Job, err error, status string) {
		e.mem.Free(j.ID)
		for i, r := range running {
			if r == j {
				running = append(running[:i], running[i+1:]...)
				break
			}
		}
		if j.running {
			j.running = false
			e.runningN.Add(-1)
		}
		j.Err = err
		e.M.Inc("requests_" + status) // before close: a client that sees the stream end can trust the counters
		if status == "ok" {
			e.M.E2E.Observe(time.Since(j.submitted).Seconds() * e.cfg.TimeScale)
		}
		close(j.Events)
	}
	preempt := func(j *Job) {
		e.mem.Free(j.ID)
		for i, r := range running {
			if r == j {
				running = append(running[:i], running[i+1:]...)
				break
			}
		}
		j.running = false
		e.runningN.Add(-1)
		j.need, j.prefilled = j.Prompt+j.emitted, 0
		waiting = append([]*Job{j}, waiting...)
		e.queued.Add(1)
		e.M.Inc("preemptions")
	}
	for {
		// intake
		for drained := false; !drained; {
			select {
			case j := <-e.in:
				waiting = append(waiting, j)
			default:
				drained = true
			}
		}
		// drop cancelled work (client went away or deadline passed): free its slot immediately
		for i := 0; i < len(waiting); {
			if waiting[i].ctx.Err() != nil {
				j := waiting[i]
				waiting = append(waiting[:i], waiting[i+1:]...)
				e.queued.Add(-1)
				j.Err = j.ctx.Err()
				e.M.Inc("requests_cancelled")
				close(j.Events)
				continue
			}
			i++
		}
		for _, j := range append([]*Job(nil), running...) {
			if j.ctx.Err() != nil {
				finish(j, j.ctx.Err(), "cancelled")
			}
		}
		// admission
		for len(waiting) > 0 && len(running) < e.cfg.MaxSeqs && !(e.cfg.Mode == Static && len(running) > 0 && running[0].emitted > 0) {
			h := waiting[0]
			blocks := (h.need + e.cfg.BlockSize - 1) / e.cfg.BlockSize
			if e.mem.FreeBlocks() < blocks+1 || e.mem.Allocate(h.ID, h.need) != nil {
				break
			}
			waiting = waiting[1:]
			e.queued.Add(-1)
			h.running = true
			e.runningN.Add(1)
			running = append(running, h)
		}
		if len(running) == 0 {
			select {
			case <-e.wake:
				continue
			case <-e.quit:
				return
			}
		}
		select {
		case <-e.quit:
			for _, j := range running {
				j.Err = errors.New("shutdown")
				close(j.Events)
			}
			return
		default:
		}
		// plan: decodes first, then prefill chunks within the budget (Static: prefill-only then decode-only)
		budget := e.cfg.TokenBudget
		if budget <= 0 {
			budget = 1 << 30
		}
		type chunk struct {
			j *Job
			n int
		}
		var pre []chunk
		var dec []*Job
		anyPrefill := false
		for _, j := range running {
			if j.prefilled < j.need {
				anyPrefill = true
			}
		}
		if e.cfg.Mode == Static {
			if anyPrefill {
				for _, j := range running {
					if j.prefilled < j.need {
						pre = append(pre, chunk{j, j.need - j.prefilled})
					}
				}
			} else {
				dec = append(dec, running...)
			}
		} else {
			for _, j := range running {
				if j.prefilled >= j.need && budget > 0 {
					dec = append(dec, j)
					budget--
				}
			}
			for _, j := range running {
				if j.prefilled < j.need && budget > 0 {
					n := min(budget, j.need-j.prefilled)
					pre = append(pre, chunk{j, n})
					budget -= n
				}
			}
		}
		st := model.Step{}
		for _, c := range pre {
			st.NewTokens += c.n
			st.CtxTokens += c.j.prefilled
		}
		for _, j := range dec {
			st.NewTokens++
			st.CtxTokens += j.need + j.emitted
		}
		simDT := model.StepTime(e.cfg.Model, e.cfg.HW, e.cfg.Eff, st)
		time.Sleep(time.Duration(simDT / e.cfg.TimeScale * float64(time.Second)))
		e.M.StepSec.Observe(simDT)
		now := time.Now()

		emit := func(j *Job) {
			if !j.running {
				return
			}
			if j.emitted == 0 {
				e.M.TTFT.Observe(now.Sub(j.submitted).Seconds() * e.cfg.TimeScale)
			} else {
				e.M.ITL.Observe(now.Sub(j.lastEmit).Seconds() * e.cfg.TimeScale)
			}
			j.lastEmit = now
			j.Events <- Event{Index: j.emitted, Token: fakeToken(j.ID, j.emitted)} // buffered to MaxTokens: never blocks
			j.emitted++
			if j.emitted >= j.MaxTokens {
				finish(j, nil, "ok")
				return
			}
			for e.mem.Append(j.ID) != nil {
				var victim *Job
				for i := len(running) - 1; i >= 0; i-- {
					if running[i] != j {
						victim = running[i]
						break
					}
				}
				if victim == nil {
					preempt(j)
					return
				}
				preempt(victim)
			}
		}
		for _, c := range pre {
			c.j.prefilled += c.n
			if c.j.prefilled == c.j.need {
				emit(c.j)
			}
		}
		for _, j := range dec {
			emit(j)
		}
	}
}
