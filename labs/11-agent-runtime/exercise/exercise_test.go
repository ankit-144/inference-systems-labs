//go:build exercise

package exercise

import (
	"fmt"
	"math/rand"
	"testing"

	"inferencelabs/pkg/agent"
)

func TestLeaseAndFencingOracle(t *testing.T) {
	r := rand.New(rand.NewSource(99))
	ref, mine := agent.NewLeaseStore(), NewLeaseStore()
	now := int64(0)
	tokens := map[string]uint64{}
	for step := 0; step < 500; step++ {
		now += int64(1 + r.Intn(8))
		run := fmt.Sprintf("run-%d", r.Intn(4))
		worker := fmt.Sprintf("w-%d", r.Intn(3))
		switch r.Intn(4) {
		case 0, 1:
			l1, ok1 := ref.Acquire(run, worker, now, 10)
			l2, ok2 := mine.Acquire(run, worker, now, 10)
			if ok1 != ok2 {
				t.Fatalf("step %d Acquire(%s,%s,%d): ref=%v mine=%v", step, run, worker, now, ok1, ok2)
			}
			if ok1 {
				if l2.Token <= tokens[run] {
					t.Fatalf("step %d non-monotonic token %d <= %d", step, l2.Token, tokens[run])
				}
				tokens[run] = l2.Token
				_ = l1
			}
		case 2:
			tok := tokens[run]
			ok1 := ref.ValidateFence(run, tok)
			ok2 := mine.ValidateFence(run, tok)
			if ok1 != ok2 {
				t.Fatalf("step %d ValidateFence(%s,%d): ref=%v mine=%v", step, run, tok, ok1, ok2)
			}
			if tok > 1 && mine.ValidateFence(run, tok-1) {
				t.Fatalf("step %d stale fence %d accepted (current %d)", step, tok-1, tok)
			}
		default:
			tok := tokens[run]
			ref.Release(run, worker, tok)
			mine.Release(run, worker, tok)
		}
	}
}

func TestIdempotentExecOracle(t *testing.T) {
	exec := NewIdempotentExec()
	calls := 0
	r1, rep1 := exec.Execute("tool:charge:order-1", func() string {
		calls++
		return "receipt-123"
	})
	r2, rep2 := exec.Execute("tool:charge:order-1", func() string {
		calls++
		return "receipt-999"
	})
	if calls != 1 || rep1 || !rep2 || r1 != "receipt-123" || r2 != "receipt-123" {
		t.Fatalf("idempotency violated: calls=%d rep=(%v,%v) res=(%q,%q)", calls, rep1, rep2, r1, r2)
	}
}
