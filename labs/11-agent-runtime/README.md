# Chapter 11 · Agent runtime: durable loops, queues, leases, tool execution

> **Question to answer first:** an agent run takes 40 minutes, calls 60 tools and 25 model requests. The worker dies at minute 31. What happens?

## Run it

```bash
make lab CH=11
go test -race ./pkg/agent
make exercise CH=11 ; make solution CH=11
```

## Measured output (`make lab CH=11`)

### 1. Crash-and-resume (25-step run, worker-1 dies after step 18)

`total_steps=25  replayed_from_log=18  fresh_model_calls=25  tool_execs=25  duplicate_side_effects=0`

### 2. GC-pause split-brain (100 seeded trials)

| mode | trials | stale attempts | stale written | stale blocked |
|---|---|---|---|---|
| no fencing | 100 | 100 | 100 | 0 |
| fencing token | 100 | 100 | 0 | 100 |

### 3. Noisy-neighbor scheduling (40 noisy + 10 interactive jobs, 2 workers)

| policy | interactive avg | interactive max | noisy avg | noisy max |
|---|---|---|---|---|
| FIFO | 21.0 | 23 | 9.5 | 19 |
| fair-rr | 4.5 | 9 | 13.6 | 24 |

## Read

- ReAct (arXiv 2210.03629), Gray & Cheriton "Leases" (SOSP 1989), Martin Kleppmann "How to do distributed locking" (fencing tokens).
- Temporal durable execution docs.

## Build it yourself

`labs/11-agent-runtime/exercise/exercise.go`: implement `LeaseStore` (Acquire, Renew, Release, ValidateFence) and `IdempotentExec`.
