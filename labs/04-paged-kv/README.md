# Chapter 04 · PagedAttention: KV memory as virtual memory

> **Question to answer first:** the output length is unknown when a request arrives. How much KV memory do you reserve?

## Run it

```bash
make lab CH=04
make test                       # pkg/kv oracle tests
make exercise CH=04 ; make solution CH=04
```

## Theory

- Before vLLM, servers allocated each request one contiguous KV region sized for the maximum length. Three kinds of waste:
  **internal** (reserved but never used because the reply was short), **reservation** (slots held for tokens not yet
  generated), and **external fragmentation** (free memory in holes too small for the next request). The vLLM paper reports that
  in existing systems only a minority of KV memory (roughly 20 to 40%) held useful token state; check its Figure 2 for exact numbers.
- **PagedAttention** (Kwon et al., SOSP 2023): split KV into fixed-size **blocks** (e.g. 16 tokens), keep a per-sequence
  **block table** (logical to physical), allocate blocks on demand. Waste is bounded to under one block per sequence; no
  external fragmentation because every block is the same size. The attention kernel gathers through the block table.
- **Sharing** falls out for free: parallel sampling, beam search, and shared prompts point several block tables at the same
  physical blocks, with **ref counts** and **copy-on-write** when someone writes into a shared partial block.
- **Out of memory is now a scheduling event:** when no block is free, **preempt** a sequence (swap its blocks to CPU or free
  them and recompute later) instead of crashing. Preemption by recompute turns memory pressure into extra prefill work.
- Trade-offs: block size (small = less waste, more table overhead and worse kernel efficiency), the gather indirection cost in
  the kernel, watermark reserve to avoid thrashing.

## What you will see (64k-slot KV, requests currently 50 to ~400 tokens, reserve = 4096)

| allocator | sequences that fit | real tokens / memory |
|---|---|---|
| contiguous, reserve max | 16 | 8.7% |
| paged, block 16 | 175 | 97.4% |
| paged, block 128 | 148 | 85% |

External fragmentation (contiguous, kept at 85 to 95% full, reservations 256 to 4096): when a request was refused the allocator still
held about 6.8k free slots (about 10% of memory) in total, but its largest contiguous hole was only 490 slots. Paged allocation
cannot hit this, because any free block serves any request. Copy-on-write: 8 parallel samples of a 1,000-token prompt use 1,008 slots after
the fork instead of 8,064. End to end with 40k tokens of KV: reserve mode averages batch 8.9 at 713 tok/s; paged averages
batch 50 at 1,817 tok/s, with 34 preemptions and p99 latency falling from 136 s to 37 s.

## Read

- Kwon et al., *Efficient Memory Management for Large Language Model Serving with PagedAttention* (SOSP 2023, arXiv 2309.06180).
- vLLM docs on preemption mode (recompute vs swap) and `block_size`.
- Classic OS virtual memory chapters (paging, copy-on-write fork): same ideas, same vocabulary.

## Build it yourself

`exercise/exercise.go`: implement your own paged allocator. The oracle runs 20 random seeds of 3,000 operations against the
reference and compares free-block counts and block-table lengths after every step, plus a leak check. Then: add swap-to-CPU as an
alternative to recompute and decide when each wins (long context = recompute is expensive, swap is PCIe-bound).

## Interview questions

1. *How does PagedAttention save memory? What does it cost?* Bounded waste, no external fragmentation, sharing; costs a
   gather in the kernel and block-table bookkeeping.
2. *What happens when the cache fills up?* Preempt (recompute or swap), or queue admission; never allocate-and-crash.
3. *How does prefix sharing / beam search work with it?* Ref-counted blocks + copy-on-write.
4. *Choose a block size.* Waste about block/2 per sequence vs kernel efficiency; 16 is a common default; justify with the numbers above.
5. *Why can an engine have free memory but reject a request?* Contiguous holes, or watermark/reservation policy.
