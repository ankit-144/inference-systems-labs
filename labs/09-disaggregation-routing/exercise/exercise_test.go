//go:build exercise

package exercise

import (
	"testing"

	"inferencelabs/pkg/fleet"
)

func TestPickLeastTokensOracle(t *testing.T) {
	states := []fleet.ReplicaSnapshot{
		{ID: 0, Running: 1, OutstandingTokens: 5000},
		{ID: 1, Running: 4, OutstandingTokens: 400},
		{ID: 2, Running: 2, OutstandingTokens: 1200},
	}
	if got := PickLeastTokens(states); got != 1 {
		t.Fatalf("got %d want 1", got)
	}
}

func TestPickPrefixAwareOracle(t *testing.T) {
	balanced := []fleet.ReplicaSnapshot{
		{ID: 0, OutstandingTokens: 600, HasPrefix: true},
		{ID: 1, OutstandingTokens: 500, HasPrefix: false},
		{ID: 2, OutstandingTokens: 700, HasPrefix: false},
	}
	if got := PickPrefixAware(balanced, 7, 1.5); got != 0 {
		t.Fatalf("balanced warm replica should be chosen, got %d want 0", got)
	}
	hot := []fleet.ReplicaSnapshot{
		{ID: 0, OutstandingTokens: 3000, HasPrefix: true},
		{ID: 1, OutstandingTokens: 500, HasPrefix: false},
		{ID: 2, OutstandingTokens: 700, HasPrefix: false},
	}
	if got := PickPrefixAware(hot, 7, 1.5); got != 1 {
		t.Fatalf("hot warm replica must overflow to replica 1, got %d want 1", got)
	}
}
