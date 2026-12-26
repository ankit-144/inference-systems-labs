package radix

import (
	"math/rand"
	"testing"
)

func seq(xs ...int) []int { return xs }

func TestMatchInsertSplit(t *testing.T) {
	tr := New(1000)
	if tr.Insert(seq(1, 2, 3, 4)) != 4 {
		t.Fatal()
	}
	if tr.Insert(seq(1, 2, 9, 9)) != 2 { // shares [1 2], adds [9 9]
		t.Fatal("shared prefix must not be stored twice")
	}
	if tr.Size() != 6 {
		t.Fatalf("size=%d", tr.Size())
	}
	for _, c := range []struct {
		q    []int
		want int
	}{{seq(1, 2, 3, 4, 5), 4}, {seq(1, 2, 9), 3}, {seq(1, 2), 2}, {seq(1, 5), 1}, {seq(7), 0}, {nil, 0}} {
		if got := tr.Match(c.q); got != c.want {
			t.Errorf("Match(%v)=%d want %d", c.q, got, c.want)
		}
	}
}

// Oracle: a naive "longest common prefix against every inserted sequence" must agree with the tree.
func TestAgainstNaiveOracle(t *testing.T) {
	r := rand.New(rand.NewSource(3))
	tr := New(1 << 30)
	var all [][]int
	gen := func() []int {
		n := 1 + r.Intn(12)
		s := make([]int, n)
		for i := range s {
			s[i] = r.Intn(3)
		}
		return s
	}
	for i := 0; i < 300; i++ {
		s := gen()
		all = append(all, s)
		tr.Insert(s)
		q := gen()
		want := 0
		for _, a := range all {
			want = max(want, common(a, q))
		}
		if got := tr.Match(q); got != want {
			t.Fatalf("iter %d: tree=%d naive=%d q=%v", i, got, want, q)
		}
	}
}

func TestSizeIsDistinctPrefixTokens(t *testing.T) {
	tr := New(1 << 30)
	tr.Insert(seq(1, 2, 3))
	tr.Insert(seq(1, 2, 3))
	if tr.Size() != 3 {
		t.Fatalf("duplicate insert grew tree: %d", tr.Size())
	}
}

func TestEvictionLRUAndPins(t *testing.T) {
	tr := New(6)
	tr.Insert(seq(1, 1, 1))
	tr.Insert(seq(2, 2, 2))
	tr.Match(seq(1, 1, 1))  // make [1 1 1] recent
	tr.Insert(seq(3, 3, 3)) // 9 > 6: evict LRU leaf = [2 2 2]
	if tr.Match(seq(2, 2, 2)) != 0 || tr.Match(seq(1, 1, 1)) != 3 {
		t.Fatal("LRU leaf should be evicted, recent kept")
	}
	m, unpin := tr.MatchAndPin(seq(1, 1, 1))
	if m != 3 {
		t.Fatal()
	}
	tr.Insert(seq(4, 4, 4))
	tr.Insert(seq(5, 5, 5))
	if tr.Match(seq(1, 1, 1)) != 3 {
		t.Fatal("pinned prefix must survive eviction pressure")
	}
	unpin()
	tr.Insert(seq(6, 6, 6))
	tr.Insert(seq(7, 7, 7))
	if tr.Size() > 6 {
		t.Fatalf("size %d over capacity after unpin", tr.Size())
	}
}

func TestPinPartialEdgeSplits(t *testing.T) {
	tr := New(4)
	tr.Insert(seq(1, 2, 3, 4))
	m, unpin := tr.MatchAndPin(seq(1, 2, 9))
	if m != 2 {
		t.Fatal(m)
	}
	tr.Insert(seq(8, 8, 8, 8)) // pressure: [3 4] tail is unpinned and evictable, [1 2] is not
	if tr.Match(seq(1, 2)) != 2 {
		t.Fatal("pinned [1 2] must stay")
	}
	unpin()
}
