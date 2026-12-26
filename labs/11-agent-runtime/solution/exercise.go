package exercise

import "inferencelabs/pkg/agent"

type LeaseStore struct {
	inner *agent.LeaseStore
}

func NewLeaseStore() *LeaseStore { return &LeaseStore{inner: agent.NewLeaseStore()} }

func (s *LeaseStore) Acquire(runID, workerID string, now, ttl int64) (agent.Lease, bool) {
	return s.inner.Acquire(runID, workerID, now, ttl)
}

func (s *LeaseStore) Renew(runID, workerID string, token uint64, now, ttl int64) bool {
	return s.inner.Renew(runID, workerID, token, now, ttl)
}

func (s *LeaseStore) Release(runID, workerID string, token uint64) bool {
	return s.inner.Release(runID, workerID, token)
}

func (s *LeaseStore) ValidateFence(runID string, token uint64) bool {
	return s.inner.ValidateFence(runID, token)
}

type IdempotentExec struct {
	inner *agent.IdempotentToolBus
}

func NewIdempotentExec() *IdempotentExec { return &IdempotentExec{inner: agent.NewToolBus()} }

func (b *IdempotentExec) Execute(key string, fn func() string) (result string, replayed bool) {
	return b.inner.Execute(key, fn)
}
