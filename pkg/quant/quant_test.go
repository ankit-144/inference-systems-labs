package quant

import (
	"math"
	"testing"
)

func TestInt8RoundTrip(t *testing.T) {
	x := []float64{-10, -5, -1, 0, 1, 5, 10}
	q, sc := QuantizePerTensorInt8(x)
	dq := DequantizePerTensorInt8(q, sc)
	if err := MaxAbsErr(x, dq); err > sc/2+1e-9 {
		t.Fatalf("max err %v exceeds half step %v", err, sc/2)
	}
}

func TestGroupInt4RangeAndError(t *testing.T) {
	pair := MakeActivationWeight(7, 1, 256, 1, 4, 20.0)
	q, sc, z := QuantizeGroupInt4(pair.X[0], 32)
	for i, v := range q {
		if v < 0 || v > 15 {
			t.Fatalf("q[%d]=%d out of [0,15]", i, v)
		}
	}
	dq := DequantizeGroupInt4(q, sc, z, 32)
	if rmse := RMSE(pair.X[0], dq); rmse > 0.5 {
		t.Fatalf("unexpectedly high group int4 RMSE: %v", rmse)
	}
}

func TestSmoothQuantReducesOutlierError(t *testing.T) {
	pair := MakeActivationWeight(42, 32, 128, 128, 4, 40.0)
	ref := MatMul(pair.X, pair.W)

	// Naive W8A8 per-tensor int8
	naive := MatMul(QuantizeMatrixInt8(pair.X), QuantizeMatrixInt8(pair.W))
	naiveErr := MatMulRelError(ref, naive)

	// SmoothQuant alpha=0.5 W8A8
	s := SmoothQuantScale(pair.X, pair.W, 0.5)
	Xs, Ws := ApplySmoothQuant(pair.X, pair.W, s)
	smooth := MatMul(QuantizeMatrixInt8(Xs), QuantizeMatrixInt8(Ws))
	smoothErr := MatMulRelError(ref, smooth)

	if !(smoothErr < naiveErr*0.6) {
		t.Fatalf("expected SmoothQuant to substantially reduce error: naive=%.4f smooth=%.4f", naiveErr, smoothErr)
	}
}

func TestApplySmoothQuantIsAlgebraicallyExact(t *testing.T) {
	pair := MakeActivationWeight(9, 8, 16, 12, 2, 15.0)
	ref := MatMul(pair.X, pair.W)
	s := SmoothQuantScale(pair.X, pair.W, 0.5)
	Xs, Ws := ApplySmoothQuant(pair.X, pair.W, s)
	got := MatMul(Xs, Ws)
	if err := MatMulRelError(ref, got); err > 1e-12 || math.IsNaN(err) {
		t.Fatalf("SmoothQuant changed exact product: relErr=%g", err)
	}
}
