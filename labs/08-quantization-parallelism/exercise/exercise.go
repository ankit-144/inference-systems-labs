// Package exercise: build part of it yourself. Run the oracle with:  make exercise CH=08
package exercise

// QuantizeGroupInt4 performs asymmetric 4-bit quantization (range [0,15]) per group of groupSize.
func QuantizeGroupInt4(x []float64, groupSize int) (q []int8, scales, zeros []float64) {
	return make([]int8, len(x)), nil, nil // TODO
}

// DequantizeGroupInt4 reconstructs float64 values from group-wise asymmetric int4 values.
func DequantizeGroupInt4(q []int8, scales, zeros []float64, groupSize int) []float64 {
	return make([]float64, len(q)) // TODO
}

// PipelineBubbleFraction returns the steady-state bubble fraction for p stages and m microbatches.
func PipelineBubbleFraction(stages, microbatches int) float64 {
	return 0 // TODO
}
