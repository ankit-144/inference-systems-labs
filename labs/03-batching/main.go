// Lab 03: static vs continuous batching under increasing load.
package main

import (
	"fmt"

	"inferencelabs/pkg/sim"
)

func main() {
	fmt.Println("8B model, A100, 64 batch slots, paged KV. Prompt median 300, output median 150 tokens (log-normal tails).")
	fmt.Println()
	fmt.Println(" rate  policy      tok/s   TTFT p50   TTFT p99   E2E p50    E2E p99   avg batch")
	for _, rate := range []float64{2, 5, 10, 20, 30, 40} {
		w := sim.Workload{Seed: 42, N: 600, Rate: rate, PromptMedian: 300, PromptSigma: 0.8, OutMedian: 150, OutSigma: 0.9, MaxLen: 4096}
		reqs := w.Generate()
		for _, p := range []sim.Policy{sim.Static, sim.Continuous} {
			r := sim.Run(sim.DefaultConfig(p), reqs)
			fmt.Printf("%5.0f  %-10s %6.0f  %8.2fs  %8.2fs  %7.2fs  %8.2fs   %6.1f\n", rate, p, r.Throughput, r.TTFTp50, r.TTFTp99, r.E2Ep50, r.E2Ep99, r.AvgBatch)
		}
	}
	fmt.Println("\nStatic batching holds every slot until the LONGEST sequence in the batch finishes, and newcomers wait for the whole batch.")
	fmt.Println("Continuous batching refills a slot the iteration after it frees.")
}
