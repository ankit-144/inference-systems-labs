# <Project title>: benchmark write-up (one page)

**Date / commit / machine:** <fill in>   **Go version:** <fill in>   **Command:** `make bench` (SCALE=<x>, DUR=<x>)

## 1. Question
One sentence. Example: "How much does iteration-level scheduling improve tail latency and throughput over static
batching at 5 to 25 req/s on a simulated 8B / A100?"

## 2. Setup (be exact)
- Simulated hardware and model (preset, efficiency factors, overhead). State that the GPU is a roofline-based sleep.
- Workload: arrival process (open loop, Poisson), prompt/output length distributions, seed, duration, warmup.
- Server config: batch slots, token budget, KV blocks, queue limit, time-scale.

## 3. Prediction
What you expected before running and why (roofline, queueing). Be specific: "static saturates near X tok/s".

## 4. Results
Table: rate, policy, ok, 429, tok/s, TTFT p50/p99, ITL p50/p99, E2E p99. One plot of latency versus load if possible.

## 5. Explanation
Which mechanism explains each difference. Link metrics to causes (queue depth, KV blocks used, preemptions).

## 6. Threats to validity
Simulated GPU; time-scale distortion; single machine; synthetic lengths; no network. What would change on real hardware.

## 7. What I would do next
Two concrete items, with expected effect.
