// Package exercise is the reference solution. Try the exercise first.
package exercise

import (
	"math"
	"math/rand"
)

func Accept(r *rand.Rand, p, q []float64, x int) int {
	if q[x] > 0 && r.Float64() < math.Min(1, p[x]/q[x]) {
		return x
	}
	res := make([]float64, len(p))
	sum := 0.0
	for i := range p {
		res[i] = math.Max(0, p[i]-q[i])
		sum += res[i]
	}
	u := r.Float64() * sum
	for i, v := range res {
		if u < v {
			return i
		}
		u -= v
	}
	return len(p) - 1
}
