// Lab 05: prefix caching with a radix tree. Hit rate vs cache size for shared system prompts and chat history.
package main

import (
	"fmt"
	"math/rand"

	"inferencelabs/pkg/radix"
)

type req struct{ tokens []int }

var nextTok = 1_000_000

func fresh(n int) []int {
	s := make([]int, n)
	for i := range s {
		nextTok++
		s[i] = nextTok
	}
	return s
}

// agentTrace: a few system prompts (1500 tokens, Zipf popularity), each request adds a unique 100-300 token question.
func agentTrace(r *rand.Rand, n int) []req {
	sys := make([][]int, 20)
	for i := range sys {
		sys[i] = fresh(1500)
	}
	z := rand.NewZipf(r, 1.2, 1, uint64(len(sys)-1))
	out := make([]req, n)
	for i := range out {
		out[i] = req{append(append([]int(nil), sys[z.Uint64()]...), fresh(100+r.Intn(200))...)}
	}
	return out
}

// chatTrace: 200 conversations interleaved; every turn resends the full history plus a new message and the previous answer.
func chatTrace(r *rand.Rand, n int) []req {
	hist := make([][]int, 200)
	for i := range hist {
		hist[i] = fresh(300) // system prompt + first message
	}
	out := make([]req, 0, n)
	for len(out) < n {
		c := r.Intn(len(hist))
		out = append(out, req{append([]int(nil), hist[c]...)})
		hist[c] = append(hist[c], fresh(150+80)...) // assistant answer + next user message
	}
	return out
}

func run(trace []req, capacity int) (hit float64, evicted int) {
	t := radix.New(capacity)
	var total, hits int
	for _, q := range trace {
		m, unpin := t.MatchAndPin(q.tokens)
		total += len(q.tokens)
		hits += m
		t.Insert(q.tokens)
		unpin()
	}
	return float64(hits) / float64(total), t.Evicted
}

func main() {
	for _, tc := range []struct {
		name  string
		trace func(*rand.Rand, int) []req
	}{{"agent/RAG-style: shared system prompt + unique question", agentTrace}, {"multi-turn chat: history resent each turn", chatTrace}} {
		fmt.Println("==", tc.name)
		fmt.Println(" cache capacity (tokens)   prompt-token hit rate   tokens evicted")
		for _, c := range []int{0, 5_000, 20_000, 50_000, 200_000, 1_000_000} {
			nextTok = 1_000_000
			tr := tc.trace(rand.New(rand.NewSource(5)), 2000)
			h, ev := run(tr, c)
			fmt.Printf(" %22d   %20.1f%%   %14d\n", c, 100*h, ev)
		}
		fmt.Println()
	}
	fmt.Println("Every hit token is prefill compute you do not pay for. Prefill is compute-bound (lab 01), so hit rate maps almost directly to saved GPU time and lower TTFT.")
}
