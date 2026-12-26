package sim

import "testing"

func wl(rate float64, n int) Workload {
	return Workload{Seed: 42, N: n, Rate: rate, PromptMedian: 300, PromptSigma: 0.8, OutMedian: 150, OutSigma: 0.9, MaxLen: 4096}
}

func TestAllRequestsComplete(t *testing.T) {
	for _, p := range []Policy{Static, Continuous, Chunked} {
		for _, k := range []KVMode{KVReserve, KVPaged} {
			cfg := DefaultConfig(p)
			cfg.KV = k
			r := Run(cfg, wl(5, 200).Generate())
			if r.Completed != 200 || r.Rejected != 0 {
				t.Errorf("%v/%v completed=%d rejected=%d", p, k, r.Completed, r.Rejected)
			}
		}
	}
}

func TestDeterministic(t *testing.T) {
	a := Run(DefaultConfig(Continuous), wl(10, 150).Generate())
	b := Run(DefaultConfig(Continuous), wl(10, 150).Generate())
	if a != b {
		t.Fatal("simulator must be deterministic")
	}
}

func TestContinuousBeatsStaticUnderLoad(t *testing.T) {
	reqs := wl(25, 400).Generate()
	s := Run(DefaultConfig(Static), reqs)
	c := Run(DefaultConfig(Continuous), reqs)
	if c.Throughput < 1.3*s.Throughput {
		t.Fatalf("continuous %.0f tok/s vs static %.0f tok/s", c.Throughput, s.Throughput)
	}
	if c.E2Ep99 > s.E2Ep99 {
		t.Fatalf("continuous p99 %.2f worse than static %.2f", c.E2Ep99, s.E2Ep99)
	}
}

func TestLightLoadPoliciesAgree(t *testing.T) {
	reqs := wl(0.03, 40).Generate() // one request at a time: no batching to be had
	s := Run(DefaultConfig(Static), reqs)
	c := Run(DefaultConfig(Continuous), reqs)
	if d := s.E2Ep50 / c.E2Ep50; d < 0.9 || d > 1.1 {
		t.Fatalf("at idle static and continuous should match, ratio %.2f", d)
	}
}

func TestPagedFitsMoreThanReserve(t *testing.T) {
	reqs := wl(40, 400).Generate()
	res := DefaultConfig(Continuous)
	res.KV, res.MaxSeqs = KVReserve, 256
	pg := DefaultConfig(Continuous)
	pg.KV, pg.MaxSeqs = KVPaged, 256
	// squeeze memory so KV is the bottleneck: 40k tokens
	res.KVTokens, pg.KVTokens = 40000, 40000
	a, b := Run(res, reqs), Run(pg, reqs)
	if b.AvgBatch < 1.5*a.AvgBatch || b.Throughput <= a.Throughput {
		t.Fatalf("paged batch %.1f thr %.0f vs reserve batch %.1f thr %.0f", b.AvgBatch, b.Throughput, a.AvgBatch, a.Throughput)
	}
}

func TestPreemptionHappensAndCompletes(t *testing.T) {
	cfg := DefaultConfig(Continuous)
	cfg.KVTokens = 6000
	cfg.MaxSeqs = 64
	r := Run(cfg, wl(40, 300).Generate())
	if r.Preemptions == 0 || r.Completed != 300 {
		t.Fatalf("preempt=%d completed=%d", r.Preemptions, r.Completed)
	}
}

func TestChunkedCutsDecodeStalls(t *testing.T) {
	w := wl(6, 300)
	w.LongFrac, w.LongPrompt = 0.1, 3500
	reqs := w.Generate()
	c := Run(DefaultConfig(Continuous), reqs)
	k := Run(DefaultConfig(Chunked), reqs)
	if k.ITLp99 >= 0.6*c.ITLp99 {
		t.Fatalf("chunked ITL p99 %.1fms vs continuous %.1fms", k.ITLp99*1e3, c.ITLp99*1e3)
	}
}
