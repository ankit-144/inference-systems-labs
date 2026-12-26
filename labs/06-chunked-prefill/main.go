// Lab 06: chunked prefill. A long prompt monopolises a step and every decoding user sees a stall.
package main

import (
	"fmt"

	"inferencelabs/pkg/sim"
)

func main() {
	w := sim.Workload{Seed: 42, N: 600, Rate: 6, PromptMedian: 300, PromptSigma: 0.8, OutMedian: 150, OutSigma: 0.9, MaxLen: 8192,
		LongFrac: 0.1, LongPrompt: 7000}
	reqs := w.Generate()
	fmt.Println("8B / A100, 6 req/s, 10% of requests carry a 7000-token prompt")
	fmt.Println()
	fmt.Println(" policy (budget)       tok/s   TTFT p50  TTFT p99   ITL p99   ITL max   E2E p99")
	row := func(name string, r sim.Result) {
		fmt.Printf(" %-18s %8.0f  %8.2fs %8.2fs %7.0fms %7.0fms %8.2fs\n", name, r.Throughput, r.TTFTp50, r.TTFTp99, r.ITLp99*1e3, r.ITLMax*1e3, r.E2Ep99)
	}
	c := sim.DefaultConfig(sim.Continuous)
	c.TokenBudget = 0
	row("continuous (no cap)", sim.Run(c, reqs))
	for _, b := range []int{4096, 2048, 1024, 512, 256, 128} {
		k := sim.DefaultConfig(sim.Chunked)
		k.TokenBudget = b
		row(fmt.Sprintf("chunked (%d)", b), sim.Run(k, reqs))
	}
	fmt.Println("\nITL = inter-token latency: the gap a streaming user sees between two tokens. Small budgets protect ITL almost for free, until the budget is so small that long prompts take many steps to finish (watch TTFT p99 turn back up at 128).")
}
