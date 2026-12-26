// Lab 07: speculative decoding. Closed form, Monte Carlo check, and why it fades under load.
package main

import (
	"fmt"

	"inferencelabs/pkg/model"
	"inferencelabs/pkg/spec"
)

func main() {
	fmt.Println("== Speedup vs acceptance rate alpha and draft length k  (draft step costs c=5% of a target step)")
	fmt.Printf("alpha \\ k ")
	ks := []int{1, 2, 3, 4, 6, 8, 12}
	for _, k := range ks {
		fmt.Printf("%7d", k)
	}
	fmt.Println("   best k")
	for _, a := range []float64{0.3, 0.5, 0.7, 0.8, 0.9, 0.95} {
		fmt.Printf("%8.2f  ", a)
		for _, k := range ks {
			fmt.Printf("%6.2fx", spec.Speedup(a, k, 0.05))
		}
		bk, _ := spec.BestK(a, 0.05, 16)
		fmt.Printf("   %d\n", bk)
	}
	fmt.Println("\n== Monte Carlo vs formula: tokens per target pass (alpha=0.8)")
	for _, k := range []int{1, 4, 8} {
		fmt.Printf("k=%d  simulated %.3f  closed form %.3f\n", k, spec.Simulate(1, 0.8, k, 300000), spec.ExpectedTokens(0.8, k))
	}
	fmt.Println("\n== Same draft (alpha=0.8, k=4) at growing batch size on an 8B/A100 target (roofline step times, 1k ctx)")
	stepTime := func(b int) func(tokens int) float64 {
		return func(tokens int) float64 {
			return model.StepTime(model.Llama8B, model.A100, model.DefaultEff, model.Step{NewTokens: tokens, CtxTokens: b * 1024})
		}
	}
	fmt.Println(" batch   speedup")
	for _, b := range []int{1, 4, 16, 64, 128, 256} {
		draftStep := 0.05 * stepTime(b)(b)
		fmt.Printf(" %5d   %5.2fx\n", b, spec.BatchedSpeedup(0.8, 4, b, stepTime(b), draftStep))
	}
	fmt.Println("\nSpeculation spends spare compute to save memory-bound steps. When the batch is big enough that the GPU is no longer idle, the spare compute is gone.")
}
