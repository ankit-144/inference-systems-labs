# Chapter 03 · Static vs continuous batching

> **Question to answer first:** your server batches 8 requests. One wants 2,000 tokens, seven want 20. When do the seven get
> their answer, and when does the next batch start?

## Run it

```bash
make lab CH=03
go test ./pkg/sim -run 'Continuous|Light' -v
make exercise CH=03 ; make solution CH=03
```

## Theory

- **Static (request-level) batching:** group requests, run the batch until the longest finishes. Short requests sit in dead
  slots; newcomers wait for the whole batch. This is the classic model-server design (and what a naive wrapper around
  `generate()` does).
- **Continuous (iteration-level) batching:** the scheduler runs every *iteration*. Sequences join as soon as a slot is free
  and leave the moment they hit EOS. Introduced as iteration-level scheduling in **Orca** (Yu et al., OSDI 2022); adopted
  by vLLM, TGI, TensorRT-LLM ("in-flight batching"), SGLang.
- It works because decode steps are memory-bound (ch01): adding a sequence is nearly free, and batch composition may change
  every step because attention is computed per sequence against its own KV.
- New problems: the scheduler needs admission control (slots **and** KV memory), fairness (FIFO vs priority), and must
  decide what to do when a prefill arrives (stall decoders, or chunk it: chapter 06).
- Latency metrics: **TTFT** (time to first token), **ITL/TPOT** (time per output token), **E2E**. Throughput and latency trade
  off; the interesting plot is latency versus load.

## What you will see (simulated, 8B on A100, 64 slots, prompt median 300, output median 150, log-normal tails)

| req/s | policy | tok/s | TTFT p50 | E2E p99 |
|---|---|---|---|---|
| 5 | static | 779 | 32.3 s | 51 s |
| 5 | continuous | 1,013 | 0.04 s | 15.7 s |
| 10 | static | 743 | 48 s | 108 s |
| 10 | continuous | 1,818 | 0.06 s | 21 s |
| 40 | continuous | 2,024 | 15.8 s | 43.9 s |

Static throughput plateaus below 850 tok/s because slots idle behind the longest sequence. Continuous reaches about 2,000 tok/s,
then saturates (TTFT grows without bound under overload: it is just a queue; see the system-design-basics lab 01 on
queueing). Honest caveat: in this simulator finished sequences leave a static batch's compute (a real padded static batch
still pays for them), so static is flattered here.

## Read

- Yu et al., *Orca: A Distributed Serving System for Transformer-Based Generative Models* (OSDI 2022).
- Kwon et al., *vLLM* (arXiv 2309.06180), Section 4.
- Anyscale's "How continuous batching enables 23x throughput in LLM inference" (blog; treat the 23x as that setup's number).
- Hugging Face TGI and vLLM docs on scheduler configuration (`max_num_seqs`, `max_num_batched_tokens`).

## Build it yourself

`exercise/exercise.go`: implement `ContinuousFinish` and `StaticFinish` over a unit-time step model. Hand-computed cases plus
an invariant (continuous never has worse total latency) are the oracle. Then change `pkg/sim` so waiting requests are
ordered shortest-prompt-first and see what happens to p99 (starvation!).

## Interview questions

1. *Explain continuous batching and why it beats static.* Iteration-level scheduling; no idle slots behind long sequences;
   queue time collapses. Mention memory-bound decode as the reason mixing sequences is cheap.
2. *What limits the batch size?* Slots/`max_num_seqs`, KV memory (ch04), per-step token budget (ch06), and latency SLO.
3. *Throughput went up but p99 ITL got worse. Why?* Larger batches, and prefill steps that stall decoders.
4. *How do you do admission control for an LLM server?* Bounded queue, 429 with Retry-After, KV-aware admission, deadlines,
   per-tenant limits (capstone).
5. *Why can't you batch across different models/adapters?* Different weights per step; LoRA batching is possible with special
   kernels; otherwise route to separate replicas.
