//go:build exercise

package exercise

import (
	"math/rand"
	"reflect"
	"testing"
)

func TestHandCases(t *testing.T) {
	d, c := Plan(512, 10, []int{2000, 100})
	if d != 10 || !reflect.DeepEqual(c, []int{502, 0}) {
		t.Fatalf("got %d %v", d, c)
	}
	d, c = Plan(512, 10, []int{100, 2000})
	if d != 10 || !reflect.DeepEqual(c, []int{100, 402}) {
		t.Fatalf("got %d %v", d, c)
	}
	d, c = Plan(8, 20, []int{50})
	if d != 8 || !reflect.DeepEqual(c, []int{0}) {
		t.Fatalf("decodes capped by budget: got %d %v", d, c)
	}
}

func TestInvariants(t *testing.T) {
	r := rand.New(rand.NewSource(4))
	for i := 0; i < 2000; i++ {
		budget, dec := r.Intn(600), r.Intn(100)
		rem := make([]int, r.Intn(6))
		for j := range rem {
			rem[j] = 1 + r.Intn(3000)
		}
		d, ch := Plan(budget, dec, rem)
		used := d
		for j, x := range ch {
			if x < 0 || x > rem[j] {
				t.Fatalf("chunk %d out of range", x)
			}
			used += x
		}
		if used > budget || d > dec {
			t.Fatalf("budget=%d dec=%d rem=%v -> d=%d ch=%v", budget, dec, rem, d, ch)
		}
		// work conserving: budget is wasted only if there was nothing left to schedule
		left := 0
		for j, x := range ch {
			left += rem[j] - x
		}
		if used < budget && (d < dec || left > 0) {
			t.Fatalf("not work-conserving: budget=%d used=%d", budget, used)
		}
	}
}
