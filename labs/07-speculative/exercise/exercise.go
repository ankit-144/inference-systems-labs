// Package exercise: build part of it yourself. Run the oracle with:  make exercise CH=07
package exercise

import "math/rand"

// Accept is the heart of speculative decoding. The draft sampled token x from distribution q; the target's
// distribution is p. Return the token to emit such that it is distributed EXACTLY as p:
// accept x with probability min(1, p[x]/q[x]); otherwise sample from the residual proportional to
// max(0, p[i]-q[i]).  Use r for all randomness.
//
// TODO: implement.
func Accept(r *rand.Rand, p, q []float64, x int) int {
	return x
}
