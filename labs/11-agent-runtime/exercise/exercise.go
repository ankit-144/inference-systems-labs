// Package exercise: build part of it yourself. Run the oracle with:  make exercise CH=11
package exercise

import "inferencelabs/pkg/agent"

// LeaseStore coordinates exclusive time-bounded ownership with monotonic fencing tokens.
type LeaseStore struct {
	// TODO: your fields.
}

func NewLeaseStore() *LeaseStore { return &LeaseStore{} }

func (s *LeaseStore) Acquire(runID, workerID string, now, ttl int64) (agent.Lease, bool) {
	return agent.Lease{}, false // TODO
}

func (s *LeaseStore) Renew(runID, workerID string, token uint64, now, ttl int64) bool {
	return false // TODO
}

func (s *LeaseStore) Release(runID, workerID string, token uint64) bool {
	return false // TODO
}

func (s *LeaseStore) ValidateFence(runID string, token uint64) bool {
	return false // TODO
}

// IdempotentExec runs fn at most once per key, caching and replaying its result thereafter.
type IdempotentExec struct {
	// TODO: your fields.
}

func NewIdempotentExec() *IdempotentExec { return &IdempotentExec{} }

func (b *IdempotentExec) Execute(key string, fn func() string) (result string, replayed bool) {
	return "", false // TODO
}
