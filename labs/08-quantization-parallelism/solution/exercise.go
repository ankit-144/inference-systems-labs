package exercise

import (
	"inferencelabs/pkg/parallel"
	"inferencelabs/pkg/quant"
)

func QuantizeGroupInt4(x []float64, groupSize int) (q []int8, scales, zeros []float64) {
	return quant.QuantizeGroupInt4(x, groupSize)
}

func DequantizeGroupInt4(q []int8, scales, zeros []float64, groupSize int) []float64 {
	return quant.DequantizeGroupInt4(q, scales, zeros, groupSize)
}

func PipelineBubbleFraction(stages, microbatches int) float64 {
	return parallel.PipelineBubbleFraction(stages, microbatches)
}
