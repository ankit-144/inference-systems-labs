package sim

import (
	"math"
	"math/rand"
	"sort"
)

// Request is one generation job: Prompt tokens in, Out tokens out, arriving at Arrival seconds.
type Request struct {
	ID      int
	Arrival float64
	Prompt  int
	Out     int
}

// Workload describes a synthetic open-loop trace: Poisson arrivals, log-normal lengths.
type Workload struct {
	Seed         int64
	N            int
	Rate         float64 // requests per second
	PromptMedian float64
	PromptSigma  float64 // log-space sigma; 0.8 gives a heavy right tail
	OutMedian    float64
	OutSigma     float64
	MaxLen       int     // prompt+out is clamped to this (the model's context window)
	LongFrac     float64 // fraction of requests that are "long document" prompts
	LongPrompt   int
}

func (w Workload) logn(r *rand.Rand, median, sigma float64) int {
	v := median * math.Exp(sigma*r.NormFloat64())
	return max(1, int(v))
}

// Generate is deterministic for a given Seed.
func (w Workload) Generate() []Request {
	r := rand.New(rand.NewSource(w.Seed))
	reqs := make([]Request, w.N)
	t := 0.0
	for i := range reqs {
		t += r.ExpFloat64() / w.Rate
		p := w.logn(r, w.PromptMedian, w.PromptSigma)
		if w.LongFrac > 0 && r.Float64() < w.LongFrac {
			p = w.LongPrompt
		}
		o := w.logn(r, w.OutMedian, w.OutSigma)
		if w.MaxLen > 0 {
			p = min(p, w.MaxLen-2)
			o = min(o, w.MaxLen-p)
		}
		reqs[i] = Request{ID: i, Arrival: t, Prompt: p, Out: max(1, o)}
	}
	return reqs
}

// Percentile of xs (0..100) using nearest-rank on a sorted copy.
func Percentile(xs []float64, p float64) float64 {
	if len(xs) == 0 {
		return 0
	}
	s := append([]float64(nil), xs...)
	sort.Float64s(s)
	i := int(math.Ceil(p/100*float64(len(s)))) - 1
	return s[max(0, min(len(s)-1, i))]
}
