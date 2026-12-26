// Package model holds the numbers every chapter shares: a transformer's shape, a GPU's speeds, and a
// roofline step-time estimate. Nothing here runs a model; it only does arithmetic about one.
//
// The presets are ROUGH, publicly quoted figures (Llama-3-8B-like shape, A100-80GB / H100-SXM datasheet
// peaks). They exist to give realistic orders of magnitude, not to predict a benchmark. Change them freely.
package model

import "math"

// Config is the shape of a decoder-only transformer, enough to size weights, KV cache and FLOPs.
type Config struct {
	Name          string
	Params        float64 // total parameters
	Layers        int
	KVHeads       int // GQA: fewer KV heads than query heads shrinks the cache
	HeadDim       int
	BytesPerParam float64 // 2 = fp16/bf16, 1 = int8/fp8, 0.5 = 4-bit
	BytesPerKV    float64 // bytes per KV element (2 = fp16, 1 = fp8)
}

// Hardware is one accelerator's peak speeds. Real kernels reach a fraction of these (see Efficiency).
type Hardware struct {
	Name     string
	FLOPs    float64 // peak dense fp16/bf16 FLOP/s
	MemBW    float64 // HBM bytes/s
	MemBytes float64 // HBM capacity
}

// Efficiency scales the peaks to what kernels typically reach, plus a fixed per-step overhead
// (kernel launches, sampling, scheduler) that makes tiny batches slower than the roofline says.
type Efficiency struct {
	Compute  float64 // fraction of peak FLOPs reached (MFU), e.g. 0.5
	Memory   float64 // fraction of peak bandwidth reached, e.g. 0.8
	Overhead float64 // seconds of fixed cost per engine step
}

var (
	Llama8B  = Config{Name: "llama3-8b-like", Params: 8e9, Layers: 32, KVHeads: 8, HeadDim: 128, BytesPerParam: 2, BytesPerKV: 2}
	Llama70B = Config{Name: "llama3-70b-like", Params: 70e9, Layers: 80, KVHeads: 8, HeadDim: 128, BytesPerParam: 2, BytesPerKV: 2}

	A100 = Hardware{Name: "A100-80GB", FLOPs: 312e12, MemBW: 2.039e12, MemBytes: 80e9}
	H100 = Hardware{Name: "H100-SXM", FLOPs: 989e12, MemBW: 3.35e12, MemBytes: 80e9}

	DefaultEff = Efficiency{Compute: 0.5, Memory: 0.8, Overhead: 0.0005}
)

// WeightBytes is the memory the weights occupy (and the bytes a decode step must stream, once per step).
func (c Config) WeightBytes() float64 { return c.Params * c.BytesPerParam }

// KVBytesPerToken is 2 (K and V) x layers x kvHeads x headDim x bytes. For the Llama-8B-like preset it is
// exactly 131072 bytes = 128 KiB per token.
func (c Config) KVBytesPerToken() float64 {
	return 2 * float64(c.Layers) * float64(c.KVHeads) * float64(c.HeadDim) * c.BytesPerKV
}

// FLOPsPerToken is the usual 2 x params approximation for a forward pass of one token (ignores the
// attention score term, which matters only at very long context).
func (c Config) FLOPsPerToken() float64 { return 2 * c.Params }

// KVCapacityTokens is how many tokens of KV cache fit after weights and a reserved fraction for
// activations/fragmentation overhead (reserve is e.g. 0.1 for 10%).
func KVCapacityTokens(c Config, h Hardware, reserve float64) int {
	free := h.MemBytes*(1-reserve) - c.WeightBytes()
	if free <= 0 {
		return 0
	}
	return int(free / c.KVBytesPerToken())
}

// Step describes the work in one engine iteration.
type Step struct {
	NewTokens int // tokens pushed through the weights this step: prefill tokens + one per decoding sequence
	CtxTokens int // KV tokens that must be READ by attention this step (sum of context over active sequences)
}

// StepTime is the roofline estimate: the step takes as long as the slower of "do the math" and "move the
// bytes", plus fixed overhead. Weights are streamed once per step no matter how many tokens share them,
// which is the entire reason batching helps decode.
func StepTime(c Config, h Hardware, e Efficiency, s Step) float64 {
	compute := float64(s.NewTokens) * c.FLOPsPerToken() / (h.FLOPs * e.Compute)
	bytes := c.WeightBytes() + float64(s.CtxTokens)*c.KVBytesPerToken()
	mem := bytes / (h.MemBW * e.Memory)
	return math.Max(compute, mem) + e.Overhead
}

// Bound reports which side of the roofline a step is on.
func Bound(c Config, h Hardware, e Efficiency, s Step) string {
	compute := float64(s.NewTokens) * c.FLOPsPerToken() / (h.FLOPs * e.Compute)
	mem := (c.WeightBytes() + float64(s.CtxTokens)*c.KVBytesPerToken()) / (h.MemBW * e.Memory)
	if compute > mem {
		return "compute"
	}
	return "memory"
}

// RidgeTokens is the batch size (tokens per step, ignoring KV reads) where compute time equals the time to
// stream the weights: below it a step is memory-bound, above it compute-bound.
func RidgeTokens(c Config, h Hardware, e Efficiency) float64 {
	return c.WeightBytes() / (h.MemBW * e.Memory) * (h.FLOPs * e.Compute) / c.FLOPsPerToken()
}
