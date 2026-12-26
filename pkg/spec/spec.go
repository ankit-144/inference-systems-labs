// Package spec models speculative decoding. A cheap draft proposes k tokens; the big target model checks
// all k in ONE forward pass and keeps the longest correct prefix plus one token of its own. Under the
// simplifying assumption that each drafted token is accepted independently with probability alpha, the
// math has a closed form (Leviathan et al. 2022), and we also simulate it so the two can be compared.
package spec

import (
	"math"
	"math/rand"
)

// ExpectedTokens is the mean number of tokens produced per target forward pass with draft length k:
// (1 - alpha^(k+1)) / (1 - alpha). With alpha=0 it is 1 (no gain, no loss in tokens); as alpha->1 it is k+1.
func ExpectedTokens(alpha float64, k int) float64 {
	if alpha >= 1 {
		return float64(k + 1)
	}
	return (1 - math.Pow(alpha, float64(k+1))) / (1 - alpha)
}

// Speedup is wall-clock speedup over plain decoding. c is the cost of one draft step relative to one
// target step (e.g. 0.05 for a 20x smaller draft). One round costs k draft steps + 1 target step.
func Speedup(alpha float64, k int, c float64) float64 {
	return ExpectedTokens(alpha, k) / (float64(k)*c + 1)
}

// BestK returns the k in [1,maxK] with the highest speedup.
func BestK(alpha, c float64, maxK int) (int, float64) {
	bk, bs := 1, Speedup(alpha, 1, c)
	for k := 2; k <= maxK; k++ {
		if s := Speedup(alpha, k, c); s > bs {
			bk, bs = k, s
		}
	}
	return bk, bs
}

// Round simulates one verification: draws up to k accept/reject decisions and returns how many tokens the
// round yields (accepted prefix + 1 token from the target). Exercise: implement this yourself.
func Round(r *rand.Rand, alpha float64, k int) int {
	n := 0
	for n < k && r.Float64() < alpha {
		n++
	}
	return n + 1
}

// Simulate averages Round over many trials.
func Simulate(seed int64, alpha float64, k, trials int) float64 {
	r := rand.New(rand.NewSource(seed))
	total := 0
	for i := 0; i < trials; i++ {
		total += Round(r, alpha, k)
	}
	return float64(total) / float64(trials)
}

// BatchedSpeedup shows why speculation helps less under load: verifying k+1 tokens for each of b
// sequences stops being "free" once the target step turns compute-bound. stepTime(tokens) is the target's
// step time for that many tokens in the step; draftStep is the time of one draft step at batch size b.
func BatchedSpeedup(alpha float64, k, b int, stepTime func(tokens int) float64, draftStep float64) float64 {
	plain := stepTime(b) // one token per sequence
	round := float64(k)*draftStep + stepTime(b*(k+1))
	return ExpectedTokens(alpha, k) * plain / round
}

// SpeculativeSample is the per-token accept/reject rule that makes speculative decoding EXACT. p is the
// target model's distribution, q the draft's, x a token sampled from q. Accept x with probability
// min(1, p[x]/q[x]); otherwise resample from the residual norm(max(0, p-q)). The returned token is
// distributed exactly as p, which is why speculation changes speed, never output quality.
func SpeculativeSample(r *rand.Rand, p, q []float64, x int) int {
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
