# Curriculum: inference systems for a backend engineer

Twelve chapters, ordered so each one explains the bottleneck the next one fixes. Seven are fully built, one is the capstone, four
are outlined. Each chapter: the question first, theory and papers, an experiment you run, a part you build yourself against an
oracle, and interview questions with model answers (in the chapter README).

## How a chapter works

1. **Predict.** Read the question at the top of the README and write down your answer and a number.
2. **Run.** `make lab CH=NN`. Compare to your prediction. The README lists what we measured and why.
3. **Read.** The papers listed (arXiv IDs given; verify before quoting).
4. **Build.** `make exercise CH=NN` fails until your implementation passes the oracle. `make solution CH=NN` shows the reference works.
5. **Explain.** Answer the interview questions out loud, then compare with the model answers.

## The story in one paragraph

Decode is memory-bound (01), so batch more sequences. Every sequence carries a KV cache (02), so cache memory limits batch size.
Static batching wastes slots (03); continuous batching fixes it but needs smarter memory (04). Shared prefixes should not be
recomputed (05). Long prefills stall decoders (06). Idle compute in decode can be spent on speculation (07). Models bigger than a
GPU need quantization and parallelism (08). A fleet needs routers and autoscalers that understand tokens and caches, and may split
prefill from decode (09). You cannot run any of this without SLOs, metrics, evals and failure drills (10). Agents add long-lived
durable runs on top (11). The capstone ties 03, 04, 06, 10 into one server (12).

## Chapters

### 01 GPU basics and the roofline (built)
Question: do 64 users each get 1/64 of one user's speed? Theory: FLOPs vs bandwidth, arithmetic intensity, ridge point, prefill
compute-bound vs decode memory-bound, HBM budget. Papers: Roofline (Williams et al. 2009), Pope et al. arXiv 2211.05102, FlashAttention
arXiv 2205.14135 and 2307.08691.

### 02 Token loop and KV cache (built)
Question: do we recompute past keys and values every step? Theory: prefill/decode, KV size formula, GQA/MQA, KV quantization,
sampling. Papers: Attention Is All You Need (1706.03762), MQA (1911.02150), GQA (2305.13245).

### 03 Static vs continuous batching (built)
Question: seven short requests share a batch with one long one. Papers: Orca (OSDI 2022), vLLM (2309.06180).

### 04 PagedAttention (built)
Question: how much KV to reserve when output length is unknown? Theory: internal/external fragmentation, block tables, COW, preemption.
Paper: vLLM / PagedAttention (SOSP 2023, 2309.06180).

### 05 Prefix caching and RadixAttention (built)
Question: how much prefill is wasted on shared prompts? Papers: SGLang (2312.07104); vLLM automatic prefix caching docs.

### 06 Chunked prefill (built)
Question: what do streamers see when a long prompt arrives? Papers: Sarathi (2308.16369), Sarathi-Serve (OSDI 2024, 2403.02310).

### 07 Speculative decoding (built)
Question: can idle compute buy more tokens per pass without changing the output? Papers: Leviathan et al. (2211.17192), Chen et al.
(2302.01318), Medusa (2401.10774), EAGLE (2401.15077).

### 08 Quantization and parallelism (outline)
Question: 140 GB model, 80 GB GPUs. Theory: weight-only vs weight+activation quantization, outliers, TP/PP/EP, communication cost,
pipeline bubbles. Papers: GPTQ (2210.17323), AWQ (2306.00978), SmoothQuant (2211.10438), LLM.int8() (2208.07339), Megatron-LM (1909.08053),
GPipe (1811.06965).

### 09 Disaggregation, routing, autoscaling (outline)
Question: what must a router know that an L7 LB does not? Theory: prefill/decode split, KV transfer, token-aware and prefix-aware routing,
cold start of GPU replicas, autoscaling signals. Papers: DistServe (2401.09670), Splitwise (2311.18677), Mooncake (2407.00079); current
docs of vLLM production stack, llm-d, NVIDIA Dynamo, KServe, Ray Serve (verify what is current).

### 10 Observability, evals, failure modes (outline)
Question: green dashboard, unhappy users. Theory: SLOs, goodput, KV/queue/step-time metrics, canary and eval gates, failure drills.
Reading: Google SRE book, your system-design-basics observability and testing labs.

### 11 Agent runtime (outline)
Question: a worker dies at minute 31 of a 40-minute agent run. Theory: durable execution, leases and fencing, idempotent tools, fair
scheduling, prompt-cache-friendly context. Reading: ReAct (2210.03629), Gray and Cheriton leases (1989), Temporal docs.

### 12 Capstone: miniserve (built)
A mini inference server with benchmarks and a write-up template; extension menu in its README.

## Pacing suggestion

- Week 1: chapters 01 to 04, exercises 02 and 04. Week 2: 05 to 07 and exercises. Week 3: capstone + two extensions + write-up.
- Week 4+: build 09 and 11 yourself (most relevant to your background), read vLLM and SGLang schedulers, start applying.

## Reading the code you already have

`~/dev/sglang` (RadixAttention, scheduler, chunked prefill options) and `~/dev/DeepInfer` (your own engine work): after each chapter,
find the corresponding code and write three sentences comparing it to the chapter's model.
