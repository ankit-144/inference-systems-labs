// Package parallel models multi-GPU inference parallelism (Tensor Parallelism, Pipeline Parallelism,
// and MoE Expert Parallelism) on top of pkg/model's single-GPU roofline equations.
package parallel

import (
	"math"

	"inferencelabs/pkg/model"
)

// Interconnect represents effective per-GPU collective bandwidth and launch latency.
// Figures are approximate public datasheet classes; verify against vendor specs before quoting.
type Interconnect struct {
	Name    string
	BW      float64 // bytes/s effective bidirectional ring bandwidth per GPU
	Latency float64 // seconds fixed launch/sync overhead per collective
}

var (
	// NVLink class (approximate H100/A100 NVLink/NVSwitch bidirectional class).
	NVLink = Interconnect{Name: "NVLink-class", BW: 450e9, Latency: 5e-6}
	// PCIe Gen4 x16 class (~32 GB/s bidirectional, ~25 GB/s effective).
	PCIe = Interconnect{Name: "PCIe-Gen4-x16", BW: 32e9, Latency: 15e-6}
)

// TPResult breaks down one engine iteration under tp-way Tensor Parallelism.
type TPResult struct {
	TP                int
	WeightsPerGPU     float64
	KVCapTokensPerGPU int
	FitsPerGPU        bool
	ComputeSec        float64
	MemSec            float64
	CommSec           float64
	TotalSec          float64
	Bound             string
}

// TensorParallelStep models Megatron-style TP where weights, KV cache, and FLOPs split across tp
// GPUs, while every transformer layer adds 2 all-reduces (after attention output and after MLP).
// Ring all-reduce transfers 2 * (tp-1)/tp * messageBytes per GPU per collective.
func TensorParallelStep(c model.Config, h model.Hardware, e model.Efficiency, s model.Step, tp, hiddenDim int, link Interconnect) TPResult {
	if tp < 1 {
		tp = 1
	}
	wPerGPU := c.WeightBytes() / float64(tp)
	free := h.MemBytes*0.9 - wPerGPU
	fits := free > 0
	kvCap := 0
	if fits {
		kvCap = int(free / (c.KVBytesPerToken() / float64(tp)))
	}
	compute := float64(s.NewTokens) * (c.FLOPsPerToken() / float64(tp)) / (h.FLOPs * e.Compute)
	bytes := wPerGPU + float64(s.CtxTokens)*(c.KVBytesPerToken()/float64(tp))
	mem := bytes / (h.MemBW * e.Memory)

	comm := 0.0
	if tp > 1 {
		// 2 bytes/element activation (fp16/bf16) for the residual stream tensor [NewTokens, hiddenDim].
		msgBytes := float64(s.NewTokens*hiddenDim) * 2
		ringBytes := 2 * float64(tp-1) / float64(tp) * msgBytes
		perAR := ringBytes/link.BW + link.Latency
		comm = 2 * float64(c.Layers) * perAR
	}
	bound := "memory"
	if compute > mem {
		bound = "compute"
	}
	if comm > math.Max(compute, mem) {
		bound = "comm"
	}
	total := math.Max(compute, mem) + comm + e.Overhead
	return TPResult{
		TP:                tp,
		WeightsPerGPU:     wPerGPU,
		KVCapTokensPerGPU: kvCap,
		FitsPerGPU:        fits,
		ComputeSec:        compute,
		MemSec:            mem,
		CommSec:           comm,
		TotalSec:          total,
		Bound:             bound,
	}
}

// PipelineBubbleFraction returns the steady-state bubble fraction (p-1)/(m+p-1) for a p-stage
// pipeline processing m microbatches (GPipe / 1F1B fill+drain overhead, ignoring imbalance/comm).
func PipelineBubbleFraction(stages, microbatches int) float64 {
	if stages <= 1 || microbatches <= 0 {
		return 0
	}
	return float64(stages-1) / float64(microbatches+stages-1)
}

// PipelineSlot is one microbatch execution slot on a pipeline stage.
type PipelineSlot struct {
	Stage      int
	Microbatch int
	StartSec   float64
	EndSec     float64
}

// PipelineSim summarizes a discrete pipeline schedule simulation.
type PipelineSim struct {
	Stages          int
	Microbatches    int
	Mode            string // "gpipe" or "1f1b"
	MakespanSec     float64
	BubbleFraction  float64
	PeakActivations int
	Slots           []PipelineSlot
}

// SimulatePipeline runs a discrete schedule of m microbatches through p equal stages.
// GPipe keeps all m microbatches' activations alive simultaneously; 1F1B caps peak in-flight
// activations to at most p per stage (useful in training/prefill pipelines).
func SimulatePipeline(stages, microbatches int, stageSec float64, mode string) PipelineSim {
	if stages < 1 {
		stages = 1
	}
	if microbatches < 1 {
		microbatches = 1
	}
	if mode == "" {
		mode = "1f1b"
	}
	stageFree := make([]float64, stages)
	mbReady := make([]float64, microbatches)
	slots := make([]PipelineSlot, 0, stages*microbatches)
	for m := 0; m < microbatches; m++ {
		for p := 0; p < stages; p++ {
			start := math.Max(stageFree[p], mbReady[m])
			end := start + stageSec
			stageFree[p] = end
			mbReady[m] = end
			slots = append(slots, PipelineSlot{Stage: p, Microbatch: m, StartSec: start, EndSec: end})
		}
	}
	makespan := stageFree[stages-1]
	busy := float64(stages*microbatches) * stageSec
	total := float64(stages) * makespan
	bubble := 0.0
	if total > 0 {
		bubble = (total - busy) / total
	}
	peak := microbatches
	if mode == "1f1b" {
		peak = min(stages, microbatches)
	}
	return PipelineSim{
		Stages:          stages,
		Microbatches:    microbatches,
		Mode:            mode,
		MakespanSec:     makespan,
		BubbleFraction:  bubble,
		PeakActivations: peak,
		Slots:           slots,
	}
}

// MoEResult estimates per-GPU memory and All-to-All communication cost for an MoE layer.
type MoEResult struct {
	WeightBytesPerGPU float64
	ActiveFLOPsPerTok float64
	AllToAllBytes     float64
	AllToAllSec       float64
}

// MoECost models a Mixture-of-Experts model sharded across ep expert-parallel GPUs.
// Each token routes to topK experts (so roughly (ep-1)/ep of routed tokens cross the network
// twice: dispatch + combine).
func MoECost(totalParams, activeParams, bytesPerParam float64, layers, topK, ep, tokens, hiddenDim int, link Interconnect) MoEResult {
	if ep < 1 {
		ep = 1
	}
	wPerGPU := totalParams * bytesPerParam / float64(ep)
	flops := 2 * activeParams
	a2aBytes := 0.0
	a2aSec := 0.0
	if ep > 1 {
		remoteFrac := float64(ep-1) / float64(ep)
		// Dispatch + combine for each token's topK experts in fp16/bf16.
		a2aBytes = 2 * remoteFrac * float64(tokens*topK*hiddenDim) * 2
		a2aSec = float64(layers) * (a2aBytes/link.BW + 2*link.Latency)
	}
	return MoEResult{
		WeightBytesPerGPU: wPerGPU,
		ActiveFLOPsPerTok: flops,
		AllToAllBytes:     a2aBytes,
		AllToAllSec:       a2aSec,
	}
}
