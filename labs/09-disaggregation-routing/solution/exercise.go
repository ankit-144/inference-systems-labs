package exercise

import "inferencelabs/pkg/fleet"

func PickLeastTokens(states []fleet.ReplicaSnapshot) int {
	return fleet.PickReplica(fleet.LeastTokens, states, 0, 0, 1.5)
}

func PickPrefixAware(states []fleet.ReplicaSnapshot, prefixID int, maxLoadRatio float64) int {
	return fleet.PickReplica(fleet.PrefixAffinity, states, 0, prefixID, maxLoadRatio)
}
