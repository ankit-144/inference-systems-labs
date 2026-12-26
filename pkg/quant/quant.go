// Package quant implements simple block-wise and per-tensor quantization primitives to demonstrate
// why outliers break naive quantization, how SmoothQuant and AWQ protect salient channels, and how
// much memory/bandwidth quantization saves for LLM serving.
package quant

import (
	"math"
	"math/rand"
)

// Pair holds a synthetic activation matrix X (rows x cols) and weight matrix W (cols x outCols).
type Pair struct {
	X [][]float64
	W [][]float64
}

// MakeActivationWeight builds a deterministic activation/weight pair. When outlierCols > 0, the
// first outlierCols channels of X are multiplied by outlierScale to mimic the heavy-tailed activation
// outlier channels documented in LLM.int8() and SmoothQuant.
func MakeActivationWeight(seed int64, rows, cols, outCols, outlierCols int, outlierScale float64) Pair {
	r := rand.New(rand.NewSource(seed))
	X := make([][]float64, rows)
	for i := range X {
		X[i] = make([]float64, cols)
		for j := range X[i] {
			v := r.NormFloat64()
			if j < outlierCols {
				v *= outlierScale
			}
			X[i][j] = v
		}
	}
	W := make([][]float64, cols)
	for i := range W {
		W[i] = make([]float64, outCols)
		for j := range W[i] {
			W[i][j] = r.NormFloat64() / math.Sqrt(float64(cols))
		}
	}
	return Pair{X: X, W: W}
}

// QuantizePerTensorInt8 maps float values symmetrically into [-127, 127] with a single scale.
func QuantizePerTensorInt8(x []float64) ([]int8, float64) {
	maxAbs := 0.0
	for _, v := range x {
		if a := math.Abs(v); a > maxAbs {
			maxAbs = a
		}
	}
	scale := maxAbs / 127.0
	if scale == 0 {
		scale = 1
	}
	q := make([]int8, len(x))
	for i, v := range x {
		r := math.Round(v / scale)
		if r > 127 {
			r = 127
		} else if r < -127 {
			r = -127
		}
		q[i] = int8(r)
	}
	return q, scale
}

// DequantizePerTensorInt8 reconstructs floats from symmetric int8 values.
func DequantizePerTensorInt8(q []int8, scale float64) []float64 {
	out := make([]float64, len(q))
	for i, v := range q {
		out[i] = float64(v) * scale
	}
	return out
}

// QuantizeGroupInt4 performs asymmetric 4-bit quantization (stored in int8 range [0, 15]) per group
// of groupSize consecutive elements.
func QuantizeGroupInt4(x []float64, groupSize int) (q []int8, scales, zeros []float64) {
	if groupSize <= 0 {
		groupSize = 128
	}
	nGroups := (len(x) + groupSize - 1) / groupSize
	q = make([]int8, len(x))
	scales = make([]float64, nGroups)
	zeros = make([]float64, nGroups)
	for g := 0; g < nGroups; g++ {
		start := g * groupSize
		end := min(len(x), start+groupSize)
		mn, mx := x[start], x[start]
		for i := start + 1; i < end; i++ {
			if x[i] < mn {
				mn = x[i]
			}
			if x[i] > mx {
				mx = x[i]
			}
		}
		scale := (mx - mn) / 15.0
		if scale == 0 {
			scale = 1
		}
		scales[g] = scale
		zeros[g] = mn
		for i := start; i < end; i++ {
			r := math.Round((x[i] - mn) / scale)
			if r < 0 {
				r = 0
			} else if r > 15 {
				r = 15
			}
			q[i] = int8(r)
		}
	}
	return q, scales, zeros
}

// DequantizeGroupInt4 reconstructs floats from asymmetric group-wise int4 values.
func DequantizeGroupInt4(q []int8, scales, zeros []float64, groupSize int) []float64 {
	if groupSize <= 0 {
		groupSize = 128
	}
	out := make([]float64, len(q))
	for i, v := range q {
		g := i / groupSize
		out[i] = float64(v)*scales[g] + zeros[g]
	}
	return out
}

// SmoothQuantScale computes the per-channel migration factor s_j = max(|X_j|)^alpha / max(|W_j|)^(1-alpha)
// so that Y = (X * diag(s^-1)) * (diag(s) * W) preserves exact output while balancing dynamic range.
func SmoothQuantScale(X, W [][]float64, alpha float64) []float64 {
	if len(X) == 0 || len(W) == 0 {
		return nil
	}
	cols := len(X[0])
	s := make([]float64, cols)
	for j := 0; j < cols; j++ {
		xMax := 0.0
		for i := range X {
			if a := math.Abs(X[i][j]); a > xMax {
				xMax = a
			}
		}
		wMax := 0.0
		for k := range W[j] {
			if a := math.Abs(W[j][k]); a > wMax {
				wMax = a
			}
		}
		if xMax == 0 || wMax == 0 {
			s[j] = 1
			continue
		}
		s[j] = math.Pow(xMax, alpha) / math.Pow(wMax, 1-alpha)
	}
	return s
}

// ApplySmoothQuant returns smoothed activations X*diag(s^-1) and weights diag(s)*W.
func ApplySmoothQuant(X, W [][]float64, s []float64) (Xs, Ws [][]float64) {
	Xs = make([][]float64, len(X))
	for i := range X {
		Xs[i] = make([]float64, len(X[i]))
		for j := range X[i] {
			Xs[i][j] = X[i][j] / s[j]
		}
	}
	Ws = make([][]float64, len(W))
	for j := range W {
		Ws[j] = make([]float64, len(W[j]))
		for k := range W[j] {
			Ws[j][k] = W[j][k] * s[j]
		}
	}
	return Xs, Ws
}

// AWQChannelScale computes activation-aware per-channel scales s_j = mean(|X_j|)^alpha,
// which enlarges weights on salient input channels before W4 quantization and divides activations
// accordingly at inference time.
func AWQChannelScale(X [][]float64, alpha float64) []float64 {
	if len(X) == 0 {
		return nil
	}
	cols := len(X[0])
	s := make([]float64, cols)
	for j := 0; j < cols; j++ {
		sum := 0.0
		for i := range X {
			sum += math.Abs(X[i][j])
		}
		mean := sum / float64(len(X))
		if mean == 0 {
			s[j] = 1
			continue
		}
		s[j] = math.Pow(mean, alpha)
	}
	return s
}

// QuantizeMatrixInt8 applies per-tensor symmetric int8 quantization and dequantization.
func QuantizeMatrixInt8(M [][]float64) [][]float64 {
	rows, cols := len(M), len(M[0])
	flat := make([]float64, 0, rows*cols)
	for _, r := range M {
		flat = append(flat, r...)
	}
	q, sc := QuantizePerTensorInt8(flat)
	dq := DequantizePerTensorInt8(q, sc)
	out := make([][]float64, rows)
	for i := 0; i < rows; i++ {
		out[i] = dq[i*cols : (i+1)*cols]
	}
	return out
}

// QuantizeMatrixGroupInt4 applies group-wise asymmetric int4 quantization and dequantization.
func QuantizeMatrixGroupInt4(M [][]float64, groupSize int) [][]float64 {
	rows, cols := len(M), len(M[0])
	flat := make([]float64, 0, rows*cols)
	for _, r := range M {
		flat = append(flat, r...)
	}
	q, sc, z := QuantizeGroupInt4(flat, groupSize)
	dq := DequantizeGroupInt4(q, sc, z, groupSize)
	out := make([][]float64, rows)
	for i := 0; i < rows; i++ {
		out[i] = dq[i*cols : (i+1)*cols]
	}
	return out
}

// MatMul computes C = A * B.
func MatMul(A, B [][]float64) [][]float64 {
	m, k, n := len(A), len(B), len(B[0])
	C := make([][]float64, m)
	for i := 0; i < m; i++ {
		C[i] = make([]float64, n)
		for p := 0; p < k; p++ {
			a := A[i][p]
			for j := 0; j < n; j++ {
				C[i][j] += a * B[p][j]
			}
		}
	}
	return C
}

// MatMulRelError returns the relative Frobenius error ||Ref - Approx||_F / ||Ref||_F.
func MatMulRelError(ref, approx [][]float64) float64 {
	num, den := 0.0, 0.0
	for i := range ref {
		for j := range ref[i] {
			d := ref[i][j] - approx[i][j]
			num += d * d
			den += ref[i][j] * ref[i][j]
		}
	}
	if den == 0 {
		return 0
	}
	return math.Sqrt(num / den)
}

// MSE returns the mean squared error between a and b.
func MSE(a, b []float64) float64 {
	sum := 0.0
	for i := range a {
		d := a[i] - b[i]
		sum += d * d
	}
	return sum / float64(len(a))
}

// RMSE returns root mean squared error.
func RMSE(a, b []float64) float64 { return math.Sqrt(MSE(a, b)) }

// MaxAbsErr returns max_i |a_i - b_i|.
func MaxAbsErr(a, b []float64) float64 {
	mx := 0.0
	for i := range a {
		if d := math.Abs(a[i] - b[i]); d > mx {
			mx = d
		}
	}
	return mx
}
