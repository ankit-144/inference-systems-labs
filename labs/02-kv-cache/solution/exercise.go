// Package exercise is the reference solution. Try the exercise first.
package exercise

import (
	"math"

	"inferencelabs/pkg/toy"
)

func mv(w [][]float64, x []float64) []float64 {
	out := make([]float64, len(w[0]))
	for i, row := range w {
		for j, v := range row {
			out[j] += x[i] * v
		}
	}
	return out
}

func Generate(m *toy.Model, prompt []int, n int) []int {
	var K, V [][]float64
	step := func(tok, pos int) []float64 {
		x := make([]float64, m.D)
		for i := range x {
			x[i] = m.E[tok][i] + 0.1*math.Sin(float64(pos+1)*float64(i+1)*0.37)
		}
		q := mv(m.Wq, x)
		K = append(K, mv(m.Wk, x)) // the cache: computed once per token, never again
		V = append(V, mv(m.Wv, x))
		sc := make([]float64, len(K))
		mx := math.Inf(-1)
		for i, k := range K {
			for j := range q {
				sc[i] += q[j] * k[j]
			}
			sc[i] /= math.Sqrt(float64(m.D))
			mx = math.Max(mx, sc[i])
		}
		sum := 0.0
		for i := range sc {
			sc[i] = math.Exp(sc[i] - mx)
			sum += sc[i]
		}
		ctx := make([]float64, m.D)
		for i, v := range V {
			for j := range ctx {
				ctx[j] += sc[i] / sum * v[j]
			}
		}
		h := mv(m.Wo, ctx)
		for j := range h {
			h[j] += x[j]
		}
		return mv(m.Out, h)
	}
	var logits []float64
	for i, t := range prompt {
		logits = step(t, i)
	}
	var out []int
	for pos := len(prompt); len(out) < n; pos++ {
		b := 0
		for i := range logits {
			if logits[i] > logits[b] {
				b = i
			}
		}
		out = append(out, b)
		logits = step(b, pos)
	}
	return out
}
