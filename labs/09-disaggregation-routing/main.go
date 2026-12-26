// Lab 09: Fleet routing, prefill/decode disaggregation, and GPU autoscaling with cold-start lag.
package main

import (
	"fmt"

	"inferencelabs/pkg/fleet"
	"inferencelabs/pkg/model"
)

func main() {
	fmt.Println("== 1. Four-replica routing on shared system prompts (12 prefixes x 1200 tok, 400 reqs, 14 req/s) ==")
	reqs := fleet.MakeWorkload(7, 400, 14, 12, 1200, 220, 140)
	fmt.Printf("%-16s %8s %9s %9s %9s %10s %10s\n", "policy", "tok/s", "TTFT p50", "TTFT p99", "E2E p99", "prefix hit", "imbalance")
	for _, p := range []fleet.RouterPolicy{fleet.RoundRobin, fleet.LeastRequests, fleet.LeastTokens, fleet.PrefixAffinity} {
		r := fleet.RunFleet(fleet.FleetConfig{
			Replicas: 4, Policy: p, CacheTokens: 32000, MaxLoadRatio: 1.5,
			Model: model.Llama8B, HW: model.A100, Eff: model.DefaultEff,
		}, reqs)
		fmt.Printf("%-16s %8.0f %8.3fs %8.3fs %8.2fs %9.1f%% %9.2fx\n",
			r.Policy, r.Throughput, r.TTFTp50, r.TTFTp99, r.E2Ep99, r.PrefixHitPct, r.MaxImbalance)
	}

	fmt.Println("\n== 2. Colocated (chunked 512) vs Disaggregated P:D across 4 GPUs (SLO: TTFT<=0.5s, ITL<=60ms) ==")
	pdReqs := fleet.MakeWorkload(19, 400, 12, 0, 0, 1400, 150)
	fmt.Printf("%-22s %9s %9s %10s %11s %10s\n", "topology", "TTFT p50", "TTFT p99", "ITL p99ms", "goodput%", "KV xfer ms")
	co := fleet.RunColocated(4, 512, pdReqs, 0.5, 60)
	fmt.Printf("%-22s %8.3fs %8.3fs %9.1f %10.1f%% %9.1f\n", co.Label, co.TTFTp50, co.TTFTp99, co.ITLp99Ms, co.GoodputPct, co.KVXferMs)
	for _, tc := range []struct {
		label string
		p, d  int
		bw    float64
	}{
		{"1P+3D (25Gbps TCP)", 1, 3, 3.125e9},
		{"2P+2D (25Gbps TCP)", 2, 2, 3.125e9},
		{"2P+2D (200Gbps RDMA)", 2, 2, 25e9},
		{"3P+1D (200Gbps RDMA)", 3, 1, 25e9},
	} {
		r := fleet.RunDisaggregated(tc.label, tc.p, tc.d, tc.bw, pdReqs, 0.5, 60)
		fmt.Printf("%-22s %8.3fs %8.3fs %9.1f %10.1f%% %9.1f\n", r.Label, r.TTFTp50, r.TTFTp99, r.ITLp99Ms, r.GoodputPct, r.KVXferMs)
	}

	fmt.Println("\n== 3. Autoscaler on bursty 30-min trace (3-min cold start to load weights, cap=5 req/s/GPU) ==")
	trace := []float64{
		8, 9, 10, 26, 28, 12, 30, 11, 29, 14,
		10, 9, 8, 35, 38, 40, 34, 15, 11, 10,
		9, 25, 27, 10, 9, 8, 8, 8, 8, 8,
	}
	fmt.Printf("%-24s %8s %7s %11s %11s %9s\n", "policy", "events", "flaps", "breach mins", "GPU-mins", "peak GPU")
	for _, ac := range []struct {
		name string
		cfg  fleet.AutoscaleConfig
	}{
		{"reactive (no cooldown)", fleet.AutoscaleConfig{CapPerGPU: 5, MinGPUs: 2, MaxGPUs: 14, ColdStartMins: 3, Headroom: 1.0, CooldownMins: 0, ScaleDownStreak: 1}},
		{"hysteresis + 30% hdr", fleet.AutoscaleConfig{CapPerGPU: 5, MinGPUs: 2, MaxGPUs: 14, ColdStartMins: 3, Headroom: 0.7, CooldownMins: 6, ScaleDownStreak: 3}},
	} {
		r := fleet.SimulateAutoscaler(trace, ac.cfg)
		fmt.Printf("%-24s %8d %7d %11d %11d %9d\n", ac.name, r.ScaleEvents, r.Flaps, r.BreachMins, r.GPUMinutes, r.PeakReady)
	}
	fmt.Println("\nTakeaway: LLM routing balances tokens and prefix warmth, not request counts; disaggregation isolates ITL when inter-node KV bandwidth is fast; cold starts demand headroom + hysteresis.")
}
