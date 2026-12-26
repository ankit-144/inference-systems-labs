# Chapter 07 · Speculative decoding

> **Question to answer first:** decode is memory-bound, so the GPU's math units sit mostly idle. Can we spend that idle
> compute to produce more than one token per weight read, without changing the output distribution?

## Run it

```bash
make lab CH=07
go test ./pkg/spec -v
make exercise CH=07 ; make solution CH=07
```

## Theory

- A cheap **draft** (a small model, n-gram lookup, or extra heads) proposes k tokens. The big **target** model scores all k
  positions in **one** forward pass (like a short prefill) and checks them. Accepted prefix + one target-sampled token are
  emitted. Worst case you still get 1 token per target pass.
- **Exactness:** accept draft token x with probability min(1, p(x)/q(x)), else resample from norm(max(0, p-q)). The emitted
  token is distributed exactly as p (Leviathan et al., arXiv 2211.17192; Chen et al., arXiv 2302.01318). The exercise tests this
  statistically. Greedy decoding is the special case "accept iff the target's argmax matches".
- With per-token acceptance rate alpha and draft cost ratio c, expected tokens per pass = (1 - alpha^(k+1)) / (1 - alpha) and
  speedup = that / (k c + 1) (the closed form from Leviathan et al.; assumes independent acceptance, which is only
  approximately true).
- Variants: **Medusa** (extra decoding heads, arXiv 2401.10774), **EAGLE** (feature-level drafting, arXiv 2401.15077),
  prompt-lookup / n-gram drafting (great for summarisation and code editing where output copies input).
  Check each paper for its current claims before quoting them.
- **It helps most at low batch.** At high batch the target step is already compute-bound, verifying k+1 tokens per sequence is
  no longer free, and speculation can lose. Production engines therefore enable it adaptively or for latency-sensitive tiers.
- Operational costs: a second model's memory and KV cache, scheduler complexity, rejected-token KV rollback.

## What you will see

alpha = 0.8, c = 0.05: k=1 gives 1.71x, k=4 gives 2.80x, best k = 8 at 3.09x. alpha = 0.3 gives at most 1.26x and
k = 12 is a loss (0.89x). Monte Carlo agrees with the closed form to three digits. On the 8B/A100 roofline (alpha = 0.8, k = 4)
speedup is 2.8x up to batch 16, 1.44x at batch 64, 1.0x at 128 and 0.76x at 256: a clean demonstration of "spare compute".

## Read

- Leviathan, Kalman, Matias, *Fast Inference from Transformers via Speculative Decoding* (arXiv 2211.17192).
- Chen et al., *Accelerating Large Language Model Decoding with Speculative Sampling* (arXiv 2302.01318).
- Cai et al., *Medusa* (arXiv 2401.10774); Li et al., *EAGLE* (arXiv 2401.15077).
- vLLM / SGLang speculative decoding docs.

## Build it yourself

`exercise/exercise.go`: implement `Accept`. The oracle draws x from q, calls your function 300k times per case and checks the
output histogram equals p within 0.6%. Then: write `Round` that uses real distributions over a vocabulary for k sequential tokens
(draft proposes autoregressively, target verifies) and measure empirical alpha for pairs of toy models from `pkg/toy`.

## Interview questions

1. *Why does speculative decoding not change outputs?* Rejection-sampling correction gives exactly the target distribution.
2. *When does it help and when does it hurt?* Low batch, high alpha, cheap draft help; high batch (compute-bound) or low alpha hurt.
3. *Pick k.* Maximise (1 - alpha^(k+1)) / ((1 - alpha)(kc + 1)); measure alpha on your traffic.
4. *Draft model vs Medusa/EAGLE vs n-gram?* Memory and training cost versus acceptance rate; n-gram is free for copy-heavy tasks.
5. *What breaks in the scheduler?* Variable tokens per step, KV rollback of rejected tokens, mixed spec/non-spec batches.
