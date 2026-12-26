# Chapter 12 · Capstone: miniserve, a mini inference server

A portfolio project. Real scheduler, queue, KV accounting, streaming, backpressure, metrics and load generator; the GPU is
replaced by a sleep whose length comes from the roofline model, so everything runs on a laptop and results are reproducible.

```
 client ──HTTP/SSE──▶ handler ──Submit (bounded queue, 429 + Retry-After)──▶ scheduler goroutine ──▶ fake GPU step (sleep)
                          ▲                                   │  continuous | static batching, token budget (chunked prefill)
                          └────── token events (per-request channel) ◀──┘  paged KV (pkg/kv), preemption by recompute
 /metrics (Prometheus text): queue depth, running seqs, KV blocks, TTFT / ITL / E2E / step histograms, 429s, preemptions
```

Code: `internal/miniserve` (engine, HTTP, metrics), `cmd/miniserve`, `cmd/loadgen`, `scripts/bench.sh`.

## Run it

```bash
make test                      # engine tests under -race: batching, backpressure, cancel, preemption, drain, SSE, 429
make serve MODE=continuous     # terminal 1  (SCALE=10: simulated GPU runs 10x faster than real time)
curl -N localhost:8080/v1/completions -d '{"prompt_tokens":200,"max_tokens":20,"stream":true}'
curl localhost:8080/metrics | grep -E 'queue|running|ttft_seconds_count'
make loadtest RATE=10          # terminal 2: open-loop Poisson load, one table row
make bench                     # static vs continuous sweep -> bench/results.md
```

`-time-scale` caveat: with scale 10 a 10 ms step sleeps about 1 ms, where Go timer granularity and scheduler overhead are
a visible fraction, so ITL numbers inflate. Use `SCALE=1` for the most faithful latencies at low rates.

## Measured (see bench/results.md; your numbers will differ by machine)

| simulated req/s | static: tok/s, 429s, TTFT p50 | continuous: tok/s, 429s, TTFT p50 |
|---|---|---|
| 5 | 595, 0, 5.3 s | 629, 0, 0.06 s |
| 10 | 738, 62, 52.7 s | 1,193, 0, 0.09 s |
| 15 | 725, 745, 71 s | 1,699, 0, 5.5 s |
| 25 | 743, 2,251, 87.9 s | 1,724, 1,060, 35.9 s |

Static saturates near 740 tok/s; continuous near 1,700 tok/s on this setup. Past saturation a bounded queue turns overload into fast
429s instead of an unbounded latency spike. (Continuous ITL p99 is higher than static's because prefill chunks share steps with decode: a
latency-for-throughput trade you can tune with `-token-budget`.)

## What it demonstrates (interview map)

| Behaviour | Where | Test |
|---|---|---|
| Continuous batching, slot refill | `engine.go` loop | `TestBatchesConcurrentRequests` |
| Admission control and backpressure | `Submit`, 429 + Retry-After | `TestBackpressure`, `TestHTTP429` |
| Client disconnect frees slot and KV | `ctx` checks each iteration | `TestCancelFreesSlotAndKV` |
| KV exhaustion handled by preemption without duplicate or missing tokens | `preempt` | `TestPreemptionStillDeliversEveryToken` |
| Request that can never fit is rejected up front | `ErrTooLong` | `TestTooLongRejected` |
| Graceful drain on SIGTERM | `Shutdown` | `TestGracefulShutdownDrains` |
| Streaming over SSE | `http.go` | `TestHTTPStreamAndMetrics` |
| Observability | `metrics.go` | metrics assertions |

## Extension menu (pick 2 to 3 for a strong portfolio piece)

1. **Prefix cache:** plug `pkg/radix` into admission; skip cached prompt tokens; add `mini_prefix_hit_ratio`; benchmark on a shared-system-prompt trace.
2. **Priority and fairness:** two tenants/classes, weighted fair queueing, per-tenant token-bucket limits; show a noisy neighbour being contained.
3. **Deadlines and load shedding:** reject at admission when predicted wait exceeds the SLO; drop expired work in the queue.
4. **Router + N replicas:** a Go front-end with least-outstanding-tokens and prefix-affinity routing; compare tail latency (chapter 09).
5. **Autoscaler:** scale replica count on queue depth and KV pressure with a cooldown; replay a bursty trace; show flapping, then fix it.
6. **Speculative mode:** simulate variable tokens per step using `pkg/spec` and show the batch-size crossover.
7. **Grafana:** wire `/metrics` to Prometheus and Grafana (the system-design-basics repo has compose files to copy).
8. **Failure injection:** kill a replica mid-stream; make a step slow; add a slow client; document recovery behaviour.

## Write-up template

See [WRITEUP_TEMPLATE.md](WRITEUP_TEMPLATE.md): a one-page benchmark report format for the README or a blog post.

## Interview questions this project lets you answer from experience

1. Walk me through what happens between a request arriving and the last token leaving.
2. How do you apply backpressure on a streaming LLM endpoint, and what should the client do on 429?
3. What do you do when the client disconnects mid-generation?
4. How would you measure and report latency honestly under load? (open loop vs closed loop, coordinated omission)
5. Which metrics tell you that you are KV-bound versus compute-bound versus queue-bound?
