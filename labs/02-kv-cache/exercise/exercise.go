// Package exercise: build part of it yourself. Run the oracle with:  make exercise CH=02
package exercise

import "inferencelabs/pkg/toy"

// Generate must produce the same n greedy tokens as m.GenerateCached(prompt, n) but WITHOUT calling
// m.Step, m.GenerateCached or m.GenerateNaive. Use the exported weights (m.E, m.Wq, m.Wk, m.Wv, m.Wo,
// m.Out) and keep your own K/V cache. Hints: embedding is E[tok][i] + 0.1*sin((pos+1)*(i+1)*0.37);
// attention is softmax(q.k/sqrt(D)) over every cached position including the current one; the output is
// (Wo * context + x) * Out; greedy = argmax.
//
// TODO: implement.
func Generate(m *toy.Model, prompt []int, n int) []int {
	return nil
}
