// Package exercise: build part of it yourself. Run the oracle with:  make exercise CH=09
package exercise

import "inferencelabs/pkg/fleet"

// PickLeastTokens returns the index of the replica with the smallest OutstandingTokens.
func PickLeastTokens(states []fleet.ReplicaSnapshot) int {
	return 0 // TODO
}

// PickPrefixAware picks a warm replica with HasPrefix==true whose OutstandingTokens is within
// maxLoadRatio * minLoad; otherwise falls back to the least-loaded replica.
func PickPrefixAware(states []fleet.ReplicaSnapshot, prefixID int, maxLoadRatio float64) int {
	return 0 // TODO
}
