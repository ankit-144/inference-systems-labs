# Interview prep: inference systems, ML platform, agent infra

Companion to the chapter READMEs (each ends with questions and model answers). This file adds the cross-cutting material.

## 1. How these interviews usually look (verify with each company)

Typical loops mix: (a) a coding round (Go/Python/C++, often a concurrency or scheduler-flavoured problem), (b) a systems design round
on serving or platform, (c) a "deep dive" on something you built, (d) for GPU-adjacent roles, questions on batching, KV cache, memory,
parallelism. Inference *systems* roles rarely ask you to derive backprop. They do expect the vocabulary and the numbers in this repo.

## 2. Rapid-fire questions with short answers

| Question | Answer in two sentences |
|---|---|
| TTFT vs TPOT vs throughput? | TTFT is queue + prefill time; TPOT/ITL is the gap between tokens; throughput is total tokens/s. Batching raises throughput and can hurt the other two. |
| Why is decode memory-bound? | One token per sequence per step must stream all weights and that sequence's KV from HBM; math per byte is far below the GPU ridge point. |
| What is the KV cache and how big? | Per-token K and V for every layer; `2 x layers x kv_heads x head_dim x bytes`, 128 KiB/token for an 8B Llama-like model. |
| Continuous batching? | Scheduling per iteration so finished sequences leave and new ones join immediately, instead of waiting for a whole batch. |
| PagedAttention? | KV in fixed blocks with per-sequence block tables: bounded waste, no external fragmentation, sharing via ref counts and copy-on-write. |
| Prefix caching? | Reuse KV for an identical token prefix (radix tree or block hashes); saves compute-bound prefill, needs eviction and pinning. |
| Chunked prefill? | Cap tokens per step; decodes first, leftover budget to prompt chunks, so streaming users do not stall behind long prompts. |
| Speculative decoding? | Draft proposes k tokens, target verifies in one pass; rejection sampling keeps output identical; best at low batch with high acceptance. |
| Quantization trade-off? | Weight-only int4/int8 cuts bytes streamed in decode (big win) with small quality loss; does little for compute-bound prefill; needs eval. |
| TP vs PP? | TP splits each layer (needs all-reduce per layer, wants NVLink-class links, lowers latency); PP splits layers across stages (cheap links, adds bubbles, raises throughput). |
| Why disaggregate prefill and decode? | Different bottlenecks and SLOs; isolating them removes interference at the price of KV transfer and two pools to size. |
| What do you autoscale on? | Queue depth/waiting tokens, KV pressure and SLO attainment, not CPU; cold start (loading weights) means scale early and keep warm capacity. |
| Backpressure for LLM APIs? | Bounded queue, fast 429 + Retry-After, deadline-aware admission, per-tenant limits, free slots on client disconnect. |
| Why routing needs to be token-aware? | Request cost varies by orders of magnitude (prompt and output length); balance outstanding tokens and prefix locality, not request counts. |
| What is goodput? | Requests per second that meet their SLO, which is what to optimise instead of raw tokens/s. |

## 3. System design prompts with outlines

Use this skeleton every time: requirements and SLOs, workload numbers, data flow, the bottleneck resource, scheduling and admission,
failure modes, metrics, rollout, cost. Say the bottleneck out loud early.

### A. Design an LLM serving platform (multi-tenant, multiple models)

1. **Clarify:** models and sizes, context lengths, streaming, latency SLOs (TTFT, ITL), tenants and tiers, traffic shape, cost goal.
2. **Estimate:** KV per token and per-GPU concurrency (ch02, ch04); decode tok/s per GPU (ch01); replicas = peak tokens/s / per-GPU tokens/s with headroom.
3. **Architecture:** API gateway (auth, quotas, rate limits) -> router (token-aware, prefix-affinity, model routing) -> replica pools (engine:
   continuous batching, paged KV, chunked prefill, optional prefix cache and speculative decoding) -> model/weight store -> metrics and eval pipeline.
4. **Admission and fairness:** bounded queues per tier, priority classes, token-bucket per tenant, preemption policy, load shedding by deadline.
5. **Scaling:** autoscale on queue depth and KV pressure; weight loading time dictates warm pool; scale-down only when drained; spot capacity for batch tier.
6. **Failures:** replica crash mid-stream (client retry or resume policy, idempotency), slow replica ejection, KV exhaustion storms, retry storms after 429s, bad model rollout (canary, eval gate, instant rollback).
7. **Observability:** TTFT/ITL percentiles, goodput, queue depth, KV use, preemptions, batch size, step time; per-tenant cost accounting.
8. **Trade-offs to discuss:** disaggregation vs colocated chunked prefill; quantization vs quality; prefix cache memory vs batch size; dedicated vs shared capacity per tenant.

### B. Design an agent runtime

1. **Clarify:** run length (seconds to hours), tools with side effects, human-in-the-loop, tenants, SLOs, cost limits.
2. **Core model:** a run is a durable state machine; every model call and tool call is an event appended to a log before its result is acted on.
3. **Execution:** workers lease runs (heartbeat, expiry, fencing token); on lease loss another worker replays the log and continues; tools get idempotency keys; non-idempotent
   tools need a write-ahead intent and a check-before-retry.
4. **Scheduling:** per-tenant concurrency and token budgets, fair queues, priority for interactive runs, backoff and jitter on retries, dead-letter queue for poison runs.
5. **Model integration:** prompt-cache-friendly context layout (stable prefix first), streaming to the user while tools run, context compaction, cost metering per run.
6. **Safety:** sandboxed tool execution, timeouts, output caps, allow-lists, audit log, cancellation that actually stops work.
7. **Failures:** worker crash mid tool call, duplicate side effect, runaway loop (step/cost caps), model outage (fallback model, pause and resume), stuck lease.
8. **Observability:** run timelines, step latencies, tool error rates, retries, cost per run, queue age.

### C. Design a routing + autoscaling layer for a GPU fleet
Cover: signals (outstanding tokens, queue age, KV free, prefix hit), policy (power-of-two choices on tokens with prefix affinity), health and draining, cold starts,
scale-up/scale-down hysteresis, multi-model bin packing, multi-region failover. This is chapter 09; sketch before you build it.

### D. Design an eval and release pipeline for a serving stack
Golden set plus regression metrics, shadow traffic, canary by percentage with automatic rollback on SLO and quality metrics, separate gates for quantization, kernel and
scheduler changes, reproducible seeds, drift monitoring.

## 4. Mapping your experience (fill in with real numbers from your own work)

I only know your profile at the level of a summary, so treat these as angles to sharpen, not claims. Replace every bracket with a real fact you can defend.

| Your experience | Maps to | How to say it |
|---|---|---|
| 20K RPS services, multi-DC (PhonePe/Rippling) | Serving at scale, routing, capacity planning | "I have run latency-sensitive services at [N] RPS across [M] DCs. The skill that transfers is capacity modelling and tail-latency control; what changes with LLMs is that request cost varies by 100x, so I balance on tokens and KV, not request counts." |
| Service discovery, load balancing | Replica registry, health checks, token-aware router | "I built [what]. An LLM router is the same problem with a new cost function and a warm-cache affinity constraint." |
| Backpressure, retries, overload handling | 429 policy, queue limits, retry storms | "I have seen retry amplification take down [system]. The capstone enforces a bounded queue, Retry-After, and frees slots on client disconnect." |
| FluxKV (Go distributed KV store) | KV cache management, replication, consistency, leases; cache eviction; durable agent state | "FluxKV taught me [replication/failure handling you actually built]. The same instincts apply to block-level KV management (ref counts, eviction, pinning) and to durable agent state (leases, fencing)." |
| On-call, observability | SLOs, goodput, dashboards, failure drills | "I define SLOs first, then pick metrics that explain breaches: queue depth, KV pressure, preemptions." |
| Go concurrency | Scheduler loops, streaming, cancellation | Point at `internal/miniserve`: single scheduler goroutine owning state, channels for events, context for cancellation, tests under the race detector. |

Gaps to be honest about (and how this repo closes them): no GPU kernel experience (say so; show you understand what the kernels need from the scheduler: block
tables, token budgets, batch shapes), no model training experience (not needed for systems roles; show vocabulary), limited ML-specific tooling (learn vLLM/SGLang
configuration by reading `~/dev/sglang`).

## 5. A 60-second story for your capstone

"I built a mini inference server in Go with a fake GPU driven by a roofline model so I could study scheduling without hardware. It does continuous batching,
paged KV accounting with preemption, chunked prefill, bounded-queue backpressure, cancellation, SSE streaming and Prometheus metrics. I benchmarked static vs
continuous batching with an open-loop load generator and saw throughput go from about 740 to about 1,700 tokens/s at saturation, with the overload turning into 429s
instead of unbounded latency. I can walk through what each metric would look like when it is KV-bound versus queue-bound." Then be ready to say what the simulator
gets wrong (see ROADMAP known limitations).

## 6. Things interviewers probe that this repo does not cover

CUDA kernels and Triton (understand what FlashAttention and the PagedAttention kernel do conceptually), NCCL and collective algorithms, MoE routing and expert parallelism,
LoRA multiplexing, multimodal inputs, structured/guided decoding, long-context techniques. Read the docs and one paper each; write three bullet points per topic.
