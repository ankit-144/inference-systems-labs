# Chapter 01 · GPU basics and the roofline

> **Question to answer first:** one A100 can run an 8B model at roughly 100 tokens/s for a single user. If 64 users
> share it, does each get 1/64 of that?

## Run it

```bash
make lab CH=01        # tables for 8B/70B on A100/H100
make test             # pkg/model oracle tests
```

## Theory in five minutes

- A GPU is limited by two speeds: **FLOP/s** (how fast it does math) and **memory bandwidth** (how fast it can move bytes
  from HBM to the compute units). A kernel is *compute-bound* or *memory-bound* depending on its **arithmetic
  intensity** (FLOPs per byte moved). The **roofline model** (Williams, Waterman, Patterson, CACM 2009) draws that as
  one picture: performance = min(peak FLOPs, bandwidth x intensity).
- **Prefill** (processing the prompt) pushes thousands of tokens through each weight matrix at once: high intensity,
  **compute-bound**.
- **Decode** (generating one token) must read *every weight* from HBM to produce *one* token per sequence: intensity
  around 1 FLOP/byte at batch 1, far below the GPU's ridge point. **Memory-bound.** Step time ~ weight bytes / bandwidth.
- So decode time barely grows with batch size until you cross the ridge (about 96 tokens/step for this preset). Batching is
  nearly free throughput. That single fact drives chapters 03 to 07.
- HBM holds weights **and** KV cache (chapter 02). Weights are fixed; what is left is the KV budget, which caps concurrency.
- Real kernels reach only a fraction of peak (the `Efficiency` struct), plus a fixed per-step overhead (kernel launches,
  sampling, scheduling). That overhead is why tiny batches are slower than the roofline says.

Numbers in the code are rough public datasheet figures (A100 80GB: about 312 TFLOPs dense fp16, about 2.0 TB/s; H100 SXM: about
989 TFLOPs dense fp16, about 3.35 TB/s). They give the right order of magnitude, not benchmarks. Check the vendor
datasheets before quoting them in an interview.

## What you will see (measured from this repo)

8B on A100, 1k context per sequence:

| batch | step ms | total tok/s | tok/s per user |
|---|---|---|---|
| 1 | 10.4 | 96 | 96 |
| 16 | 11.6 | 1,376 | 86 |
| 64 | 15.6 | 4,109 | 64 |
| 256 | 31.4 | 8,160 | 32 |

So the answer to the question: no. 64 users each get about two thirds of the single-user speed, not 1/64. Per-user speed
decays slowly because KV reads grow with batch; aggregate throughput rises 40x.
Prefill of 2048 tokens takes about 210 ms and is compute-bound.

## Read

- Williams, Waterman, Patterson, *Roofline: an insightful visual performance model for multicore architectures* (CACM 2009).
- Pope et al., *Efficiently Scaling Transformer Inference* (arXiv 2211.05102): the analytic model for latency and cost.
- Dao et al., *FlashAttention* (arXiv 2205.14135) and *FlashAttention-2* (arXiv 2307.08691): attention is IO-bound; tile it
  so the N x N score matrix never goes to HBM. (We do not build it; know the one-sentence reason it exists.)
- Horace He, "Making Deep Learning Go Brrrr From First Principles" (blog): the compute / bandwidth / overhead framing.
- NVIDIA A100 and H100 datasheets for the exact peaks.

## Build it yourself

Extend `pkg/model`: add a `TensorParallel(n int)` variant of `StepTime` where weights and KV are split across n GPUs
(bytes/n, FLOPs/n) but each layer adds two all-reduces of `tokens x hidden x 2 bytes` over a link of given bandwidth
(NVLink around 600 GB/s class vs PCIe around 32 GB/s class: look up current figures). Find the batch size where 8-way TP on
PCIe is slower than 1 GPU. (Chapter 08 does the full version; this is a head start.)

## Interview questions

1. *Why is decode memory-bound?* Each step streams all weights (and the sequence's KV) from HBM to produce one token per
   sequence; FLOPs per byte is about batch size, far under the ridge point (peak FLOPs / bandwidth, about 100 to 300 for
   modern GPUs).
2. *Why does batching increase throughput?* The weight read is amortised over every sequence in the step; compute is idle
   anyway. It stops helping when the step becomes compute-bound (batch beyond the ridge) or KV reads dominate.
3. *Why is prefill compute-bound and what does that imply for TTFT?* Many tokens share each weight read. TTFT scales about
   linearly with prompt length; prefix caching (ch05) and chunking (ch06) act on exactly this.
4. *Where does GPU memory go?* Weights (params x bytes), KV cache, activations/workspace, CUDA context/graphs. KV is what
   is left, and it sets max concurrency.
5. *H100 vs A100 for decode?* Mostly the bandwidth ratio (about 1.6x on these figures), not the FLOPs ratio.
