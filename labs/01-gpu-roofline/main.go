// Lab 01: GPU basics and the roofline. Prints the numbers every inference interview starts from.
package main

import (
	"fmt"

	"inferencelabs/pkg/model"
)

func main() {
	e := model.DefaultEff
	for _, c := range []model.Config{model.Llama8B, model.Llama70B} {
		for _, h := range []model.Hardware{model.A100, model.H100} {
			fmt.Printf("\n== %s on %s  (compute eff %.0f%%, bw eff %.0f%%) ==\n", c.Name, h.Name, e.Compute*100, e.Memory*100)
			fmt.Printf("weights            %6.1f GB   (fits on one GPU: %v)\n", c.WeightBytes()/1e9, c.WeightBytes() < h.MemBytes)
			fmt.Printf("KV per token       %6.0f KiB\n", c.KVBytesPerToken()/1024)
			fmt.Printf("KV per 4k sequence %6.2f GiB\n", 4096*c.KVBytesPerToken()/(1<<30))
			fmt.Printf("KV capacity        %6d tokens  (~%d concurrent 4k sequences)\n",
				model.KVCapacityTokens(c, h, 0.1), model.KVCapacityTokens(c, h, 0.1)/4096)
			fmt.Printf("ridge point        %6.0f tokens/step  (below this a step is memory-bound)\n", model.RidgeTokens(c, h, e))
			if c.WeightBytes() > h.MemBytes {
				continue
			}
			fmt.Println("decode step, 1k context per sequence:")
			fmt.Println("  batch   step ms   tok/s (total)   tok/s/seq   bound")
			for _, b := range []int{1, 2, 4, 8, 16, 32, 64, 128, 256} {
				s := model.Step{NewTokens: b, CtxTokens: b * 1024}
				dt := model.StepTime(c, h, e, s)
				fmt.Printf("  %5d  %8.2f  %13.0f  %10.1f   %s\n", b, dt*1e3, float64(b)/dt, 1/dt, model.Bound(c, h, e, s))
			}
			fmt.Println("prefill (one prompt, no other work):")
			for _, n := range []int{128, 512, 2048, 8192} {
				s := model.Step{NewTokens: n}
				fmt.Printf("  %5d tokens  %8.1f ms  %s\n", n, model.StepTime(c, h, e, s)*1e3, model.Bound(c, h, e, s))
			}
		}
	}
	fmt.Println("\nTakeaway: decode streams ALL weights per step, so batch 1 is bandwidth-bound and 64 sequences cost almost the same as 1.")
}
