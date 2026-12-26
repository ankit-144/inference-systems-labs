# Chapter 06 · Chunked prefill and the stall problem

> **Question to answer first:** 63 users are streaming tokens at 12 ms each. A 7,000-token prompt arrives. What do the 63
> users see?

## Run it

```bash
make lab CH=06
make exercise CH=06 ; make solution CH=06
```

## Theory

- A prefill of N tokens is one large compute-bound step (about 0.6 s for 7k tokens on the preset). In a prefill-priority
  scheduler (original vLLM style), decoders **wait** for it: every streaming user sees one long pause. Throughput looks fine;
  **inter-token latency (ITL) p99** is ruined.
- **Chunked prefill** (Sarathi, Agrawal et al., arXiv 2308.16369; **Sarathi-Serve**, OSDI 2024, arXiv 2403.02310): give each step a
  **token budget**. Decodes (1 token each) go first, the remaining budget carries a chunk of a prompt. Because decode steps are
  memory-bound, adding chunk tokens to them is nearly free ("piggybacking"): prefill rides along on weights being read
  anyway. Stall-free batching.
- The knob is the budget: large = fewer steps for the prompt (better TTFT), more ITL variance; small = smooth ITL, but long
  prompts take many iterations (TTFT up, more KV-read repetition for each chunk's attention).
- Related: **prefill/decode disaggregation** (ch09) removes the interference by giving them separate GPUs instead.

## What you will see (6 req/s, 10% of prompts are 7,000 tokens)

| policy | ITL p99 | ITL max | TTFT p50 | TTFT p99 | tok/s |
|---|---|---|---|---|---|
| continuous, no cap | 736 ms | 4,618 ms | 2.12 s | 4.84 s | 1,086 |
| chunked 2048 | 211 ms | 211 ms | 0.86 s | 4.19 s | 1,112 |
| chunked 512 | 53 ms | 53 ms | 0.55 s | 3.56 s | 1,133 |
| chunked 128 | 14 ms | 14 ms | 0.77 s | 4.35 s | 1,205 |

Interpretation: ITL is bounded by the step time of a budget-sized step. In this model chunking costs no throughput (the
mixed step is memory-bound), so the optimum is a mid budget; at 128, TTFT p99 turns back up. The simulator ignores that
real chunked attention re-reads earlier KV for each chunk and that small steps leave kernels less efficient; real systems
show a more visible throughput cost. State this when presenting numbers.

## Read

- Agrawal et al., *Taming Throughput-Latency Tradeoff in LLM Inference with Sarathi-Serve* (OSDI 2024, arXiv 2403.02310).
- Agrawal et al., *SARATHI* (arXiv 2308.16369).
- vLLM docs: `enable_chunked_prefill`, `max_num_batched_tokens`.

## Build it yourself

`exercise/exercise.go`: write `Plan` (decodes first, leftover budget to prefill chunks in FIFO order). The oracle has hand
cases plus randomized invariants (never over budget, chunk <= remaining, work-conserving). Then make `pkg/sim` choose the
budget adaptively from an ITL SLO.

## Interview questions

1. *What is the prefill-decode interference problem?* Long prefills stall all decoders in the same engine.
2. *How does chunked prefill fix it, and why is it cheap?* Token budget per step; decode steps are memory-bound so extra
   tokens are nearly free.
3. *How do you choose the token budget?* From ITL SLO: budget x per-token compute time must fit the SLO; then check TTFT.
4. *Chunked prefill vs disaggregation?* Chunking shares one GPU pool and tolerates some interference; disaggregation
   isolates at the cost of KV transfer and more operational complexity.
5. *What does it do to prefix caching?* They compose: cached tokens are simply skipped before chunking.
