# Chapter 09 · Prefill/decode disaggregation, LLM routing and autoscaling

> **Question to answer first:** prefill wants compute and decode wants bandwidth, but they share GPUs and fight (ch06). What if they did not share? What does the router need to know that a normal L7 load balancer does not?

## Run it

```bash
make lab CH=09
go test -race ./pkg/fleet
make exercise CH=09 ; make solution CH=09
```

## Measured output (`make lab CH=09`)

### 1. Four-replica routing (12 shared prefixes x 1200 tok, 400 reqs, 14 req/s)

| policy | tok/s | TTFT p50 | TTFT p99 | E2E p99 | prefix hit | imbalance |
|---|---|---|---|---|---|---|
| round-robin | 1,923 | 0.629 s | 1.631 s | 9.19 s | 69.3% | 1.03x |
| least-requests | 1,938 | 0.599 s | 1.824 s | 9.32 s | 69.5% | 1.06x |
| least-tokens | 1,948 | 0.485 s | 1.305 s | 9.54 s | 69.3% | 1.01x |
| prefix-affinity | 1,954 | 0.461 s | 1.280 s | 9.12 s | 72.0% | 1.15x |

### 2. Colocated (chunked 512) vs Disaggregated P:D across 4 GPUs

| topology | TTFT p50 | TTFT p99 | ITL p99 ms | goodput% | KV xfer ms |
|---|---|---|---|---|---|
| colocated | 0.207 s | 2.303 s | 53.0 | 74.8% | 0.0 |
| 1P+3D (25Gbps TCP) | 20.115 s | 42.750 s | 12.1 | 1.0% | 60.5 |
| 2P+2D (25Gbps TCP) | 3.013 s | 5.833 s | 16.1 | 11.2% | 60.5 |
| 2P+2D (200Gbps RDMA) | 2.930 s | 5.621 s | 16.8 | 13.2% | 8.0 |
| 3P+1D (200Gbps RDMA) | 0.260 s | 1.095 s | 30.2 | 75.8% | 8.0 |

### 3. Autoscaler on bursty 30-min trace (3-min cold start)

| policy | events | flaps | breach mins | GPU-mins | peak GPU |
|---|---|---|---|---|---|
| reactive (no cooldown) | 13 | 7 | 9 | 125 | 8 |
| hysteresis + 30% hdr | 10 | 5 | 7 | 210 | 12 |

## Read

- DistServe (OSDI 2024, arXiv 2401.09670), Splitwise (arXiv 2311.18677), Mooncake (arXiv 2407.00079).
- Current docs for vLLM production stack, llm-d, NVIDIA Dynamo, KServe, Ray Serve (verify current APIs/flags).

## Build it yourself

`labs/09-disaggregation-routing/exercise/exercise.go`: implement `PickLeastTokens` and `PickPrefixAware`.
