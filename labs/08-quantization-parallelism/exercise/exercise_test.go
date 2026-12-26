//go:build exercise

package exercise

import (
	"math"
	"testing"

	"inferencelabs/pkg/parallel"
	"inferencelabs/pkg/quant"
)

func TestGroupInt4Oracle(t *testing.T) {
	pair := quant.MakeActivationWeight(11, 1, 256, 1, 4, 15.0)
	q, sc, z := QuantizeGroupInt4(pair.X[0], 32)
	if len(q) != len(pair.X[0]) {
		t.Fatalf("len(q)=%d want %d", len(q), len(pair.X[0]))
	}
	for i, v := range q {
		if v < 0 || v > 15 {
			t.Fatalf("q[%d]=%d out of [0,15]", i, v)
		}
	}
	got := DequantizeGroupInt4(q, sc, z, 32)
	rq, rsc, rz := quant.QuantizeGroupInt4(pair.X[0], 32)
	want := quant.DequantizeGroupInt4(rq, rsc, rz, 32)
	if rmse := quant.RMSE(got, want); rmse > 1e-6 {
		t.Fatalf("dequant RMSE vs reference=%g", rmse)
	}
}

func TestPipelineBubbleOracle(t *testing.T) {
	for _, p := range []int{1, 2, 4, 8} {
		for _, m := range []int{4, 8, 16, 32} {
			sim := parallel.SimulatePipeline(p, m, 0.01, "1f1b")
			got := PipelineBubbleFraction(p, m)
			if math.Abs(got-sim.BubbleFraction) > 1e-9 {
				t.Fatalf("p=%d m=%d: got %.6f want %.6f", p, m, got, sim.BubbleFraction)
			}
		}
	}
}
