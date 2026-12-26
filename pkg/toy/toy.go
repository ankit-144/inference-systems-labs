// Package toy is a tiny single-layer, single-head causal-attention language model with seeded random
// weights. It is not a useful model. It exists so that "KV cache" is a real data structure you can read,
// count and break, and so that "cache on" and "cache off" can be proven to produce identical tokens.
package toy

import (
	"math"
	"math/rand"
)

type Model struct {
	V, D           int
	E              [][]float64 // V x D token embeddings
	Wq, Wk, Wv, Wo [][]float64 // D x D
	Out            [][]float64 // D x V
	Ops            int64       // multiply-adds performed (the "FLOPs" counter)
}

func mat(r *rand.Rand, n, m int) [][]float64 {
	a := make([][]float64, n)
	for i := range a {
		a[i] = make([]float64, m)
		for j := range a[i] {
			a[i][j] = r.NormFloat64() / math.Sqrt(float64(n))
		}
	}
	return a
}

func New(seed int64, vocab, dim int) *Model {
	r := rand.New(rand.NewSource(seed))
	return &Model{V: vocab, D: dim, E: mat(r, vocab, dim), Wq: mat(r, dim, dim), Wk: mat(r, dim, dim),
		Wv: mat(r, dim, dim), Wo: mat(r, dim, dim), Out: mat(r, dim, vocab)}
}

func (m *Model) matvec(w [][]float64, x []float64) []float64 {
	out := make([]float64, len(w[0]))
	for i, row := range w {
		for j, v := range row {
			out[j] += x[i] * v
		}
	}
	m.Ops += int64(len(w) * len(w[0]))
	return out
}

// embed adds a cheap deterministic position signal so attention is not permutation-invariant.
func (m *Model) embed(tok, pos int) []float64 {
	x := make([]float64, m.D)
	for i := range x {
		x[i] = m.E[tok][i] + 0.1*math.Sin(float64(pos+1)*float64(i+1)*0.37)
	}
	return x
}

// Cache holds K and V vectors for every token already processed: the "KV cache".
type Cache struct{ K, V [][]float64 }

// Bytes is what the cache costs at fp16 (2 bytes/element), the number to compare with GPU memory.
func (c *Cache) Bytes() int {
	if len(c.K) == 0 {
		return 0
	}
	return 2 * 2 * len(c.K) * len(c.K[0])
}

// Step processes ONE new token at position pos, appends its K/V to cache, attends over the whole cache
// and returns the logits for the next token. This is the decode step; prefill is just Step in a loop here.
func (m *Model) Step(c *Cache, tok, pos int) []float64 {
	x := m.embed(tok, pos)
	q := m.matvec(m.Wq, x)
	c.K = append(c.K, m.matvec(m.Wk, x))
	c.V = append(c.V, m.matvec(m.Wv, x))
	return m.attend(q, c.K, c.V, x)
}

func (m *Model) attend(q []float64, K, V [][]float64, x []float64) []float64 {
	scores := make([]float64, len(K))
	mx := math.Inf(-1)
	for i, k := range K {
		s := 0.0
		for j := range q {
			s += q[j] * k[j]
		}
		m.Ops += int64(m.D)
		scores[i] = s / math.Sqrt(float64(m.D))
		mx = math.Max(mx, scores[i])
	}
	sum := 0.0
	for i := range scores {
		scores[i] = math.Exp(scores[i] - mx)
		sum += scores[i]
	}
	ctx := make([]float64, m.D)
	for i, v := range V {
		w := scores[i] / sum
		for j := range ctx {
			ctx[j] += w * v[j]
		}
		m.Ops += int64(m.D)
	}
	h := m.matvec(m.Wo, ctx)
	for j := range h {
		h[j] += x[j] // residual
	}
	return m.matvec(m.Out, h)
}

func argmax(v []float64) int {
	b := 0
	for i := range v {
		if v[i] > v[b] {
			b = i
		}
	}
	return b
}

// GenerateCached is the real thing: prefill the prompt once, then each new token costs one Step.
func (m *Model) GenerateCached(prompt []int, n int) (out []int, cache *Cache) {
	cache = &Cache{}
	var logits []float64
	for i, t := range prompt {
		logits = m.Step(cache, t, i)
	}
	pos := len(prompt)
	for len(out) < n {
		next := argmax(logits)
		out = append(out, next)
		logits = m.Step(cache, next, pos)
		pos++
	}
	return out, cache
}

// GenerateNaive recomputes K and V for the entire sequence at every step (what you would write without
// knowing about the KV cache). Output must be identical; cost is quadratic in length.
func (m *Model) GenerateNaive(prompt []int, n int) []int {
	seq := append([]int(nil), prompt...)
	var out []int
	for len(out) < n {
		c := &Cache{}
		var logits []float64
		for i, t := range seq {
			logits = m.Step(c, t, i)
		}
		next := argmax(logits)
		out = append(out, next)
		seq = append(seq, next)
	}
	return out
}
