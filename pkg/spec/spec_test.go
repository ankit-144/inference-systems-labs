package spec

import (
	"math"
	"math/rand"
	"testing"
)

func TestClosedFormEdges(t *testing.T) {
	if ExpectedTokens(0, 5) != 1 || ExpectedTokens(1, 5) != 6 {
		t.Fatal("edges")
	}
	// alpha=0.8, k=4: (1-0.8^5)/0.2 = 3.3616
	if math.Abs(ExpectedTokens(0.8, 4)-3.3616) > 1e-9 {
		t.Fatal(ExpectedTokens(0.8, 4))
	}
}

func TestSimulationMatchesFormula(t *testing.T) {
	for _, alpha := range []float64{0.3, 0.6, 0.8, 0.95} {
		for _, k := range []int{1, 3, 5, 8} {
			got, want := Simulate(1, alpha, k, 200000), ExpectedTokens(alpha, k)
			if math.Abs(got-want) > 0.02*want {
				t.Errorf("alpha=%v k=%d sim=%v formula=%v", alpha, k, got, want)
			}
		}
	}
}

func TestBadDraftIsSlowerThanNoDraft(t *testing.T) {
	if Speedup(0.2, 4, 0.2) >= 1 {
		t.Fatal("a poor, expensive draft must lose")
	}
	if Speedup(0.9, 4, 0.05) < 2 {
		t.Fatal("a good cheap draft should win big")
	}
}

func TestBestKGrowsWithAlpha(t *testing.T) {
	kLow, _ := BestK(0.5, 0.05, 16)
	kHigh, _ := BestK(0.95, 0.05, 16)
	if kHigh <= kLow {
		t.Fatalf("kLow=%d kHigh=%d", kLow, kHigh)
	}
}

func TestSpeculativeSampleIsExact(t *testing.T) {
	p := []float64{0.5, 0.3, 0.15, 0.05}
	q := []float64{0.1, 0.1, 0.1, 0.7} // a bad draft
	r := rand.New(rand.NewSource(1))
	counts := make([]float64, 4)
	const n = 400000
	for i := 0; i < n; i++ {
		// draw x ~ q
		u, x := r.Float64(), 0
		for x < 3 && u >= q[x] {
			u -= q[x]
			x++
		}
		counts[SpeculativeSample(r, p, q, x)]++
	}
	for i := range p {
		if math.Abs(counts[i]/n-p[i]) > 0.005 {
			t.Errorf("token %d: got %.4f want %.4f", i, counts[i]/n, p[i])
		}
	}
}
