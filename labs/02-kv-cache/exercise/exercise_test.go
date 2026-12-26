//go:build exercise

package exercise

import (
	"reflect"
	"testing"

	"inferencelabs/pkg/toy"
)

func TestMatchesReference(t *testing.T) {
	for seed := int64(1); seed <= 5; seed++ {
		m := toy.New(seed, 50, 16)
		prompt := []int{int(seed), 7, 11, 2}
		want, _ := m.GenerateCached(prompt, 25)
		if got := Generate(m, prompt, 25); !reflect.DeepEqual(got, want) {
			t.Fatalf("seed %d: got %v want %v", seed, got, want)
		}
	}
}
