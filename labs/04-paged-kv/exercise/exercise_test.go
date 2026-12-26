//go:build exercise

package exercise

import (
	"math/rand"
	"testing"

	"inferencelabs/pkg/kv"
)

// Differential test: random operations against the reference must agree on every observable.
func TestDifferential(t *testing.T) {
	for seed := int64(1); seed <= 20; seed++ {
		r := rand.New(rand.NewSource(seed))
		ref, mine := kv.NewPaged(64, 4), New(64, 4)
		live := []int{}
		next := 0
		for step := 0; step < 3000; step++ {
			switch op := r.Intn(10); {
			case op < 3 || len(live) == 0:
				n := 1 + r.Intn(30)
				e1, e2 := ref.Allocate(next, n), mine.Allocate(next, n)
				if (e1 == nil) != (e2 == nil) {
					t.Fatalf("seed %d step %d Allocate(%d): ref=%v mine=%v", seed, step, n, e1, e2)
				}
				if e1 == nil {
					live = append(live, next)
				}
				next++
			case op < 7:
				id := live[r.Intn(len(live))]
				if e1, e2 := ref.Append(id), mine.Append(id); (e1 == nil) != (e2 == nil) {
					t.Fatalf("seed %d step %d Append: ref=%v mine=%v", seed, step, e1, e2)
				}
			case op < 8:
				id := live[r.Intn(len(live))]
				e1, e2 := ref.Fork(id, next), mine.Fork(id, next)
				if (e1 == nil) != (e2 == nil) {
					t.Fatalf("Fork mismatch %v %v", e1, e2)
				}
				if e1 == nil {
					live = append(live, next)
				}
				next++
			default:
				i := r.Intn(len(live))
				ref.Free(live[i])
				mine.Free(live[i])
				live = append(live[:i], live[i+1:]...)
			}
			if ref.FreeBlocks() != mine.FreeBlocks() {
				t.Fatalf("seed %d step %d: free blocks ref=%d mine=%d", seed, step, ref.FreeBlocks(), mine.FreeBlocks())
			}
			for _, id := range live {
				if len(ref.BlockTable(id)) != mine.BlockTableLen(id) {
					t.Fatalf("seed %d step %d seq %d: table len ref=%d mine=%d", seed, step, id, len(ref.BlockTable(id)), mine.BlockTableLen(id))
				}
			}
		}
		for _, id := range live {
			mine.Free(id)
		}
		if mine.FreeBlocks() != 64 {
			t.Fatalf("seed %d: leaked blocks, free=%d", seed, mine.FreeBlocks())
		}
	}
}
