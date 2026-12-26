package toy

import (
	"reflect"
	"testing"
)

func TestCacheMatchesNaive(t *testing.T) {
	m := New(1, 50, 16)
	prompt := []int{3, 14, 15, 9, 2, 6}
	a, _ := m.GenerateCached(prompt, 20)
	b := m.GenerateNaive(prompt, 20)
	if !reflect.DeepEqual(a, b) {
		t.Fatalf("cached %v != naive %v", a, b)
	}
}

func TestCacheIsCheaper(t *testing.T) {
	prompt := []int{1, 2, 3, 4, 5, 6, 7, 8}
	m1 := New(7, 50, 16)
	m1.GenerateCached(prompt, 64)
	m2 := New(7, 50, 16)
	m2.GenerateNaive(prompt, 64)
	if m2.Ops < 10*m1.Ops {
		t.Fatalf("expected naive >> cached, got naive=%d cached=%d", m2.Ops, m1.Ops)
	}
}

func TestCacheGrowsLinearly(t *testing.T) {
	m := New(1, 50, 16)
	_, c := m.GenerateCached([]int{1, 2, 3}, 10)
	// 3 prompt + 10 generated tokens each pushed through Step once (the last generated token's logits are
	// computed too, but we stop reading them): 3 + 10 entries.
	if len(c.K) != 13 || c.Bytes() != 2*2*13*16 {
		t.Fatalf("len=%d bytes=%d", len(c.K), c.Bytes())
	}
}
