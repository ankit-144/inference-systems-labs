//go:build exercise

package exercise

import (
	"math"
	"math/rand"
	"testing"
)

func TestOutputDistributionIsTarget(t *testing.T) {
	cases := [][2][]float64{
		{{0.5, 0.3, 0.15, 0.05}, {0.1, 0.1, 0.1, 0.7}},
		{{0.25, 0.25, 0.25, 0.25}, {0.25, 0.25, 0.25, 0.25}},
		{{0.9, 0.05, 0.03, 0.02}, {0.02, 0.03, 0.05, 0.9}},
		{{0.7, 0.3, 0, 0}, {0.1, 0.2, 0.3, 0.4}},
	}
	for ci, c := range cases {
		p, q := c[0], c[1]
		r := rand.New(rand.NewSource(int64(ci)))
		counts := make([]float64, len(p))
		const n = 300000
		for i := 0; i < n; i++ {
			u, x := r.Float64(), 0
			for x < len(q)-1 && u >= q[x] {
				u -= q[x]
				x++
			}
			counts[Accept(r, p, q, x)]++
		}
		for i := range p {
			if math.Abs(counts[i]/n-p[i]) > 0.006 {
				t.Errorf("case %d token %d: got %.4f want %.4f", ci, i, counts[i]/n, p[i])
			}
		}
	}
}
