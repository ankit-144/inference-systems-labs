# Chapter 02 · The token loop and the KV cache

> **Question to answer first:** generating token 1,000 of a reply uses attention over the 999 before it. Do we recompute
> their keys and values every step? What does not recomputing them cost?

## Run it

```bash
make lab CH=02
make exercise CH=02     # build it yourself (fails until you implement it)
make solution CH=02     # reference passes the same oracle
```

## Theory

- A decoder-only LLM generates autoregressively: feed tokens in, sample one out, append, repeat. **Prefill** processes the
  whole prompt in one pass; **decode** processes one new token per step.
- In attention, each token produces a query, key and value. Past tokens' keys/values never change (causal mask), so we keep
  them: the **KV cache**. Without it, every step recomputes K and V for the whole sequence: O(n^2) work for n tokens. With it,
  each step computes K and V for one token and attends over the cache: O(n) projection work, plus O(n) attention reads.
- The price is memory: `2 (K,V) x layers x kv_heads x head_dim x bytes` per token. Llama-3-8B-like: 128 KiB/token, so one
  8k-token conversation is 1 GiB. 32 of them are 32 GiB. **KV cache, not weights, is what limits concurrency.**
- Shrinking it: **GQA/MQA** (fewer KV heads; Shazeer arXiv 1911.02150, Ainslie et al. arXiv 2305.13245), lower-precision KV
  (fp8/int8), sliding-window attention, evicting or compressing tokens (quality trade-offs).
- Sampling lives here too: greedy, temperature, top-k/top-p, stop conditions, logprobs. Sampling runs on logits of the last
  position only.

## What you will see

`pkg/toy` is a 1-layer, 1-head attention model with seeded weights. The cache and the no-cache versions produce identical
tokens (tested). Counting multiply-adds for 256 generated tokens: cached 1.6M vs naive 161M (about 100x), growing with length.
Real-model KV cost table: 8B = 128 KiB/token; 70B-like = 320 KiB/token; without GQA the 8B would be 4x larger.

## Read

- Vaswani et al., *Attention Is All You Need* (arXiv 1706.03762), for the mechanism.
- Kwon et al., *vLLM / PagedAttention* (arXiv 2309.06180), Section 2 on KV cache growth and the memory-bound nature of
  decoding.
- Any "LLM inference arithmetic" write-up that derives KV size per token; verify it against `pkg/model` here.

## Build it yourself

`labs/02-kv-cache/exercise/exercise.go`: write `Generate` using only the model's exported weights and your own K/V slices.
The oracle compares tokens to the reference over five seeds. Then: add a second function that *forks* a sequence after the
prompt (sampling two continuations) and count how many bytes of KV you could share (preview of chapter 04).

## Interview questions

1. *What is stored in a KV cache and why can we cache it?* K and V per layer/head per token; causal masking means they
   do not depend on later tokens.
2. *Compute KV size for model X at context N, batch B.* `2 x L x H_kv x d x bytes x N x B`. Do one live; state GQA's effect.
3. *Why does GQA help inference more than training?* It shrinks KV (memory and bandwidth in decode), which is the decode
   bottleneck; training cost is dominated elsewhere.
4. *Prefill vs decode?* Compute-bound many-token pass vs memory-bound one-token step; different best batching strategies.
5. *What happens to latency as context grows?* Attention reads grow linearly with context each step; KV bandwidth
   gradually overtakes weight bandwidth at long context.
