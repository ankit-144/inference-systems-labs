package fleet

import "testing"

func TestPickReplicaPolicies(t *testing.T) {
	states := []ReplicaSnapshot{
		{ID: 0, Running: 10, OutstandingTokens: 8000, HasPrefix: true},
		{ID: 1, Running: 2, OutstandingTokens: 500, HasPrefix: false},
		{ID: 2, Running: 3, OutstandingTokens: 4000, HasPrefix: false},
	}
	if got := PickReplica(LeastRequests, states, 0, 1, 1.5); got != 1 {
		t.Fatalf("LeastRequests got %d, want 1", got)
	}
	if got := PickReplica(LeastTokens, states, 0, 1, 1.5); got != 1 {
		t.Fatalf("LeastTokens got %d, want 1", got)
	}
	// Replica 0 has the prefix, but 8000 > 1.5 * 500, so PrefixAffinity must overflow to replica 1.
	if got := PickReplica(PrefixAffinity, states, 0, 1, 1.5); got != 1 {
		t.Fatalf("PrefixAffinity should overflow hot replica, got %d want 1", got)
	}
	// When replica 0 is balanced, PrefixAffinity keeps the warm cache hit.
	states[0].OutstandingTokens = 600
	if got := PickReplica(PrefixAffinity, states, 0, 1, 1.5); got != 0 {
		t.Fatalf("PrefixAffinity should keep warm replica, got %d want 0", got)
	}
}

func TestAutoscalerHysteresisReducesFlapping(t *testing.T) {
	trace := []float64{10, 10, 35, 12, 36, 11, 38, 10, 10, 40, 15, 12, 10, 10, 10, 10, 10, 10, 10, 10}
	reactive := SimulateAutoscaler(trace, AutoscaleConfig{CapPerGPU: 5, MinGPUs: 2, MaxGPUs: 12, ColdStartMins: 3, Headroom: 1.0, CooldownMins: 0, ScaleDownStreak: 1})
	stable := SimulateAutoscaler(trace, AutoscaleConfig{CapPerGPU: 5, MinGPUs: 2, MaxGPUs: 12, ColdStartMins: 3, Headroom: 0.7, CooldownMins: 5, ScaleDownStreak: 3})
	if !(stable.Flaps <= reactive.Flaps && stable.BreachMins <= reactive.BreachMins) {
		t.Fatalf("expected hysteresis to improve stability/breaches: reactive=%+v stable=%+v", reactive, stable)
	}
}
