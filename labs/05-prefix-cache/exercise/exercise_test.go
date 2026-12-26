//go:build exercise

package exercise

import (
	"math/rand"
	"testing"

	"inferencelabs/pkg/radix"
)

func refLCP(a, b []int) int {
	i := 0
	for i < len(a) && i < len(b) && a[i] == b[i] {
		i++
	}
	return i
}

func TestAgainstNaive(t *testing.T) {
	r := rand.New(rand.NewSource(9))
	mine := New()
	var all [][]int
	gen := func() []int {
		s := make([]int, 1+r.Intn(14))
		for i := range s {
			s[i] = r.Intn(3)
		}
		return s
	}
	for i := 0; i < 500; i++ {
		s := gen()
		all = append(all, s)
		mine.Insert(s)
		q := gen()
		want := 0
		for _, a := range all {
			want = max(want, refLCP(a, q))
		}
		if got := mine.Match(q); got != want {
			t.Fatalf("iter %d: Match(%v)=%d want %d", i, q, got, want)
		}
	}
}

func TestSizeMatchesReference(t *testing.T) {
	r := rand.New(rand.NewSource(2))
	ref, mine := radix.New(1<<30), New()
	for i := 0; i < 300; i++ {
		s := make([]int, 1+r.Intn(10))
		for j := range s {
			s[j] = r.Intn(4)
		}
		if a, b := ref.Insert(s), mine.Insert(s); a != b {
			t.Fatalf("Insert(%v) added ref=%d mine=%d", s, a, b)
		}
		if ref.Size() != mine.Size() {
			t.Fatalf("size ref=%d mine=%d", ref.Size(), mine.Size())
		}
	}
}
