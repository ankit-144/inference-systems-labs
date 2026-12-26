// Lab 08: Quantization (FP16/FP8/INT4, outliers, SmoothQuant/AWQ) and parallelism (TP, PP, MoE EP).
package main

import (
	"fmt"

	"inferencelabs/pkg/model"
	"inferencelabs/pkg/parallel"
	"inferencelabs/pkg/quant"
)

func main() {
	fmt.Println("== 1. Llama-70B-like memory & decode speed across precisions (A100-80GB / H100-SXM) ==")
	fmt.Printf("%-6s %-10s %8s %6s %10s %11s %12s\n", "dtype", "GPU", "wgt(GB)", "fits?", "KV tok", "b=1 tok/s", "b=32 tok/s")
	for _, p := range []struct {
		name  string
		wb    float64
		kvb   float64
	}{
		{"fp16", 2, 2},
		{"fp8", 1, 1},
		{"w4a16", 0.5, 2},
		{"w4kv8", 0.5, 1},
	} {
		c := model.Llama70B
		c.BytesPerParam = p.wb
		c.BytesPerKV = p.kvb
		for _, h := range []model.Hardware{model.A100, model.H100} {
			fits := c.WeightBytes() < h.MemBytes*0.9
			kvCap := model.KVCapacityTokens(c, h, 0.1)
			t1, t32 := 0.0, 0.0
			if fits {
				t1 = 1 / model.StepTime(c, h, model.DefaultEff, model.Step{NewTokens: 1, CtxTokens: 1024})
				t32 = 32 / model.StepTime(c, h, model.DefaultEff, model.Step{NewTokens: 32, CtxTokens: 32 * 1024})
			}
			fmt.Printf("%-6s %-10s %8.1f %6t %10d %11.1f %12.1f\n", p.name, h.Name, c.WeightBytes()/1e9, fits, kvCap, t1, t32)
		}
	}

	fmt.Println("\n== 2. Quantization matmul relative error: clean vs activation outliers (4 cols x 40x) ==")
	for _, oc := range []struct {
		label string
		cols  int
		scale float64
	}{
		{"no-outliers", 0, 1.0},
		{"4x-40x-outliers", 4, 40.0},
	} {
		pair := quant.MakeActivationWeight(42, 32, 128, 128, oc.cols, oc.scale)
		ref := quant.MatMul(pair.X, pair.W)
		w8a8 := quant.MatMulRelError(ref, quant.MatMul(quant.QuantizeMatrixInt8(pair.X), quant.QuantizeMatrixInt8(pair.W)))
		w4g128 := quant.MatMulRelError(ref, quant.MatMul(pair.X, quant.QuantizeMatrixGroupInt4(pair.W, 128)))
		s := quant.SmoothQuantScale(pair.X, pair.W, 0.5)
		Xs, Ws := quant.ApplySmoothQuant(pair.X, pair.W, s)
		sq := quant.MatMulRelError(ref, quant.MatMul(quant.QuantizeMatrixInt8(Xs), quant.QuantizeMatrixInt8(Ws)))
		awqS := quant.AWQChannelScale(pair.X, 0.5)
		Xa, Wa := quant.ApplySmoothQuant(pair.X, pair.W, awqS)
		awq := quant.MatMulRelError(ref, quant.MatMul(Xa, quant.QuantizeMatrixGroupInt4(Wa, 128)))
		fmt.Printf("%-16s  W8A8=%6.2f%%  SmoothQuant-W8A8=%6.2f%%  W4A16-g128=%6.2f%%  AWQ-W4A16=%6.2f%%\n",
			oc.label, w8a8*100, sq*100, w4g128*100, awq*100)
	}

	fmt.Println("\n== 3. Llama-70B FP16 Tensor Parallelism: NVLink-class vs PCIe-Gen4-x16 (1k ctx/seq) ==")
	fmt.Printf("%-14s %4s %6s %9s %9s %9s %9s %8s\n", "link", "TP", "batch", "mem(ms)", "comp(ms)", "comm(ms)", "tot(ms)", "bound")
	for _, link := range []parallel.Interconnect{parallel.NVLink, parallel.PCIe} {
		for _, tp := range []int{2, 4, 8} {
			for _, b := range []int{1, 16, 64} {
				r := parallel.TensorParallelStep(model.Llama70B, model.A100, model.DefaultEff,
					model.Step{NewTokens: b, CtxTokens: b * 1024}, tp, 8192, link)
				fmt.Printf("%-14s %4d %6d %9.2f %9.2f %9.2f %9.2f %8s\n",
					link.Name, tp, b, r.MemSec*1e3, r.ComputeSec*1e3, r.CommSec*1e3, r.TotalSec*1e3, r.Bound)
			}
		}
	}

	fmt.Println("\n== 4. Pipeline parallelism bubble fraction (p-1)/(m+p-1) ==")
	fmt.Printf("stages \\ m  %8d %8d %8d %8d %8d\n", 4, 8, 16, 32, 64)
	for _, p := range []int{2, 4, 8} {
		fmt.Printf("p=%-8d ", p)
		for _, m := range []int{4, 8, 16, 32, 64} {
			fmt.Printf("%7.1f%% ", 100*parallel.PipelineBubbleFraction(p, m))
		}
		fmt.Println()
	}
	fmt.Println("\nTakeaway: W4/FP8 shrink HBM traffic for decode; TP needs NVLink so all-reduces stay below compute/memory; PP trades bubbles for cheap links.")
}
