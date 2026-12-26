# Chapter 05 · Prefix caching and the radix tree

> **Question to answer first:** 2,000 requests share one of 20 system prompts of 1,500 tokens. How much of the GPU's prefill
> work is wasted recomputing KV you already had?

## Run it

```bash
make lab CH=05
make exercise CH=05 ; make solution CH=05
```

## Theory

- KV for token *i* depends only on tokens 0..i. So two prompts with a common **prefix** have identical KV for that prefix.
  Cache it once, skip that prefill. Savings go straight to TTFT and GPU time (prefill is compute-bound, ch01).
- Where prefixes repeat: system prompts, few-shot examples, RAG templates, **multi-turn chat** (history is resent), **agents**
  (tool schemas + growing trajectory), parallel sampling.
- **RadixAttention** (SGLang, Zheng et al., arXiv 2312.07104) stores cached prefixes in a **radix tree** whose edges are
  token runs: lookup is longest-prefix match, insert splits edges, eviction removes least-recently-used **leaves** not pinned by
  running requests. vLLM's automatic prefix caching achieves the same effect by hashing full blocks (hash of previous block + this
  block's tokens), chaining like a Merkle path.
- Design issues: eviction policy (LRU vs cost-aware), pinning while a request runs, block granularity (only full blocks are
  shareable in a hash design), memory competition with running sequences, and **cache-aware routing** (send a request to the
  replica that already holds its prefix; chapter 09). Also a security point: shared caches leak timing across tenants, so
  isolate by tenant/salt.
- **Cache-friendly prompt design:** put stable content first, volatile content (timestamps, user data) last.

## What you will see

Agent/RAG-style trace (20 system prompts x 1,500 tokens + unique 100 to 300 token question), prompt-token hit rate:

| cache size (tokens) | hit rate |
|---|---|
| 5,000 | 32% |
| 20,000 | 70% |
| 50,000 | 85% |
| 1,000,000 | 87.5% (the ceiling: first-time prompts always miss) |

Multi-turn chat (200 conversations interleaved, history resent): 17.6% at 50k tokens, 56% at 200k, 83.5% at 1M. Same cache,
very different working set: chat histories grow, so each user's prefix is large and rarely re-read soon. Capacity planning
must use *your* trace.

## Read

- Zheng et al., *SGLang: Efficient Execution of Structured Language Model Programs* (arXiv 2312.07104): RadixAttention.
- vLLM docs, "Automatic Prefix Caching".
- Anthropic and OpenAI docs on prompt caching (API-level view: cache breakpoints, TTL, pricing); read the current pages.
- `~/dev/sglang` (your checkout): find the radix cache implementation and compare with `pkg/radix`.

## Build it yourself

`exercise/exercise.go`: implement the radix tree (insert with edge splitting, longest-prefix match, size). The oracle checks
500 random inserts/queries against a naive longest-common-prefix scan and compares inserted-token counts with the reference.
Then extend `pkg/radix` with cost-aware eviction (prefer evicting short, cold, cheap-to-recompute prefixes) and compare hit
rate on the chat trace.

## Interview questions

1. *How does prefix caching work and what must be true for a hit?* Same tokens from position 0, same model/tokenizer/LoRA,
   KV still resident.
2. *Radix tree vs block hashing?* Tree gives token-granular sharing and cheap longest-match; hashing is block-granular
   and simpler with paged memory. Both need eviction.
3. *Why is hit rate on chat low with a small cache?* Working set = sum of live histories; reuse distance is long.
4. *How would you route requests across replicas to maximise hits without hot-spotting?* Consistent hashing on prefix key
   with load-aware fallback (chapter 09 outline).
5. *Any correctness or security risks?* Cross-tenant timing side channels, stale cache after weight/LoRA update.
