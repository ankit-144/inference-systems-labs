// Lab 10: Observability, goodput vs raw throughput, failure-injection triage, and canary eval gates.
package main

import (
	"fmt"
	"math/rand"

	"inferencelabs/pkg/observe"
)

func synthLoad(seed int64, rps float64, durSec float64) []observe.RequestSample {
	r := rand.New(rand.NewSource(seed))
	n := int(rps * durSec)
	out := make([]observe.RequestSample, n)
	for i := range out {
		loadFactor := rps / 12.0
		if loadFactor > 1.25 && r.Float64() < (loadFactor-1.2)/loadFactor {
			out[i] = observe.RequestSample{Status: 429}
			continue
		}
		ttft := 0.12 + 0.08*loadFactor*loadFactor*r.ExpFloat64()
		itl := 0.02 + 0.015*loadFactor*r.ExpFloat64()
		out[i] = observe.RequestSample{Status: 200, TTFT: ttft, ITLp99: itl, Tokens: 100 + r.Intn(80)}
	}
	return out
}

func main() {
	fmt.Println("== 1. Raw tok/s vs Goodput RPS as load rises (SLO: TTFT<=0.50s, ITL<=0.06s) ==")
	fmt.Printf("%6s %9s %9s %11s %11s %9s %9s\n", "req/s", "raw RPS", "tok/s", "goodput RPS", "goodput%", "429%", "TTFT ok%")
	for _, rps := range []float64{6, 10, 14, 18, 24} {
		g := observe.ComputeGoodput(synthLoad(42+int64(rps), rps, 60), 60, 0.50, 0.06)
		fmt.Printf("%6.0f %9.2f %9.0f %11.2f %10.1f%% %8.1f%% %8.1f%%\n",
			rps, g.RawRPS, g.RawTokPerSec, g.GoodputRPS, g.GoodputRatio*100,
			100*float64(g.Rej429)/float64(g.TotalReqs), g.TTFTCompliance*100)
	}

	fmt.Println("\n== 2. Failure-injection telemetry matrix (diagnose from metrics alone) ==")
	fmt.Printf("%-30s %7s %8s %8s %6s %8s %6s %6s  %-28s\n",
		"scenario", "tok/s", "TTFTp99", "ITLp99", "KV%", "preempt", "429%", "eval%", "diagnosed")
	for _, s := range observe.FailureScenarios() {
		fmt.Printf("%-30s %7.0f %7.0fms %7.0fms %5.0f%% %7.1f/m %5.1f%% %5.1f%%  %-28s\n",
			s.Name, s.TokPerSec, s.TTFTp99Ms, s.ITLp99Ms, s.KVUtilPct, s.PreemptPerMin, s.Rate429Pct, s.EvalPassPct,
			observe.DiagnoseIncident(s))
	}

	fmt.Println("\n== 3. Multi-window burn-rate alerts (SLO target: 99.9%) ==")
	for _, tc := range []struct {
		label      string
		e5m, e1h   float64
	}{
		{"normal noise (0.05%)", 0.0005, 0.0005},
		{"slow leak (0.35%)", 0.0035, 0.0035},
		{"fast burn (1.5%)", 0.015, 0.015},
	} {
		fmt.Printf("%-24s  5m burn=%5.1fx  1h burn=%5.1fx  state=%s\n",
			tc.label, observe.BurnRate(tc.e5m, 0.999), observe.BurnRate(tc.e1h, 0.999),
			observe.MultiWindowAlert(tc.e5m, tc.e1h, 0.999))
	}

	fmt.Println("\n== 4. Canary eval gate: catching a broken INT4 rollout whose latency looks GREAT ==")
	base := make([]observe.EvalItem, 100)
	cand := make([]observe.EvalItem, 100)
	for i := 0; i < 100; i++ {
		base[i] = observe.EvalItem{ID: fmt.Sprintf("q-%d", i), Passed: i < 92, KLDiff: 0}
		cand[i] = observe.EvalItem{ID: fmt.Sprintf("q-%d", i), Passed: i < 61, KLDiff: 0.38}
	}
	dec := observe.EvalGate(base, cand, 85.0, 2.0, 0.10)
	fmt.Printf("baseline=%.1f%%  candidate=%.1f%%  meanKL=%.3f  verdict=%s\n", dec.BasePassPct, dec.CandPassPct, dec.MeanKLDiff, dec.Verdict)
	for _, r := range dec.Reasons {
		fmt.Printf("  - %s\n", r)
	}
	fmt.Println("\nTakeaway: raw tokens/s peaks past saturation while goodput collapses; a fast broken quantization passes every latency dashboard and only fails the eval gate.")
}
