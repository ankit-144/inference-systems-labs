export type SearchEntry = {
  slug: string
  num: string
  title: string
  section?: string
  keywords: string
  snippet: string
}

export const searchIndex: SearchEntry[] = [
  {
    slug: 'gpu-roofline',
    num: '01',
    title: 'GPU basics and the roofline',
    keywords: 'roofline hbm bandwidth flops arithmetic intensity ridge point prefill decode memory-bound compute-bound mfu a100 h100 flashattention pope 2211.05102 2205.14135 2307.08691 batching',
    snippet: 'Why 64 users cost barely more than 1: decode streams weights per step (memory-bound), prefill shares weights (compute-bound).',
  },
  {
    slug: 'kv-cache',
    num: '02',
    title: 'Token loop and KV cache',
    keywords: 'kv cache causal attention autoregressive gqa mqa fp8 sampling temperature top-p top-k 1706.03762 1911.02150 2305.13245 128 kib 320 kib',
    snippet: 'KV size formula 2×L×H_kv×d×bytes, O(n²) vs O(n) ops, GQA/MQA savings, sampling and logprobs.',
  },
  {
    slug: 'batching',
    num: '03',
    title: 'Static vs continuous batching',
    keywords: 'static continuous batching iteration-level orca in-flight scheduling ttft itl tpot e2e starvation head-of-line blocking max_num_seqs',
    snippet: 'Orca-style iteration scheduling eliminates dead slots behind stragglers and collapses queue time.',
  },
  {
    slug: 'paged-kv',
    num: '04',
    title: 'PagedAttention & virtual KV',
    keywords: 'pagedattention vllm block table internal external fragmentation copy-on-write cow ref count preemption recompute swap watermark 2309.06180',
    snippet: 'Fixed-size KV blocks, logical-to-physical block tables, COW fork sharing, and OOM preemption.',
  },
  {
    slug: 'prefix-cache',
    num: '05',
    title: 'Prefix caching & radix tree',
    keywords: 'radixattention sglang prefix caching automatic prefix caching apc merkle block hash lru eviction pinning edge splitting timing side channel 2312.07104',
    snippet: 'Reuse computed prefill KV across shared system prompts, RAG templates, and multi-turn chat.',
  },
  {
    slug: 'chunked-prefill',
    num: '06',
    title: 'Chunked prefill & stalls',
    keywords: 'chunked prefill sarathi sarathi-serve token budget piggybacking stall-free prefill-decode interference itl p99 2308.16369 2403.02310 max_num_batched_tokens',
    snippet: 'Token budgets put decodes first and slice long prompts into chunks so streaming ITL never stalls.',
  },
  {
    slug: 'speculative',
    num: '07',
    title: 'Speculative decoding',
    keywords: 'speculative decoding rejection sampling draft target exactness leviathan medusa eagle ngram prompt lookup batch crossover 2211.17192 2302.01318 2401.10774 2401.15077',
    snippet: 'Spend idle decode compute to verify k draft tokens in one pass while keeping output distribution exact.',
  },
  {
    slug: 'quantization-parallelism',
    num: '08',
    title: 'Quantization & parallelism',
    keywords: 'quantization fp8 int8 int4 w4a16 gptq awq smoothquant llm.int8 outliers tensor parallel tp pipeline parallel pp expert parallel ep moe all-reduce nvlink pcie gpipe 1f1b bubble megatron 2210.17323 2306.00978 2211.10438 2208.07339 1909.08053 1811.06965',
    snippet: 'Fitting 70B on 80 GB GPUs: weight-only quantization, SmoothQuant/AWQ, TP all-reduce cost, PP bubbles, and MoE EP.',
  },
  {
    slug: 'disaggregation-routing',
    num: '09',
    title: 'Disaggregation, routing & autoscaling',
    keywords: 'disaggregation distserve splitwise mooncake prefill decode pool kv transfer rdma routing least tokens prefix affinity consistent hash autoscaling cold start hysteresis flapping 2401.09670 2311.18677 2407.00079 llm-d dynamo',
    snippet: 'Token-aware and prefix-affinity routing, P/D disaggregation with KV transfer, and autoscaling with 3-min cold starts.',
  },
  {
    slug: 'observability-evals-failures',
    num: '10',
    title: 'Observability, evals & failures',
    keywords: 'observability prometheus grafana goodput slo error budget burn rate multi-window alert retry storm preemption storm silent drift canary eval gate kl divergence lm-evaluation-harness',
    snippet: 'Goodput vs raw tokens/s, SRE burn-rate alerting, 5 failure-injection drills, and canary eval gates.',
  },
  {
    slug: 'agent-runtime',
    num: '11',
    title: 'Agent runtime & durable execution',
    keywords: 'agent runtime durable execution event sourcing event log lease heartbeat fencing token split-brain gc pause kleppmann gray cheriton idempotency key write-ahead intent fair queue dlq react 2210.03629 temporal',
    snippet: 'Resuming 40-minute runs after worker death using event logs, fencing tokens, idempotent tools, and fair queues.',
  },
  {
    slug: 'capstone-miniserve',
    num: '12',
    title: 'Capstone: miniserve in Go',
    keywords: 'miniserve loadgen sse streaming backpressure 429 retry-after graceful drain shutdown prometheus metrics benchmark coordinated omission open-loop',
    snippet: 'Full Go inference server tying together continuous batching, paged KV, chunked prefill, backpressure, and SSE.',
  },
  {
    slug: 'design-serving-platform',
    num: '13',
    title: 'Design: Multi-Tenant LLM Serving Platform',
    keywords: 'system design interview multi-tenant serving platform capacity math calculator 500 rps llama-70b lora multiplexing billing rate limit fairness',
    snippet: 'Full interview architecture for multi-tenant, multi-model serving with live capacity math and cost per 1M tokens.',
  },
  {
    slug: 'design-agent-runtime',
    num: '14',
    title: 'Design: Durable Agent Runtime',
    keywords: 'system design interview agent runtime workflow engine state machine sandbox human-in-the-loop compaction cost metering cancel',
    snippet: 'Full interview architecture for 100k concurrent multi-step agents with durable logs, fencing, and tool safety.',
  },
  {
    slug: 'design-router-autoscaler',
    num: '15',
    title: 'Design: Fleet Router & GPU Autoscaler',
    keywords: 'system design interview router autoscaler power of two choices bounded load consistent hash multi-region failover rapid fire cheat sheet',
    snippet: 'Full interview architecture for GPU fleet routing and autoscaling plus a 15-question rapid-fire interview drill.',
  },
  {
    slug: 'sglang-architecture',
    num: '16',
    title: 'SGLang: Architecture & Dependency Graph',
    keywords: 'sglang architecture dependency graph TokenizerManager Scheduler ScheduleBatch PrefillAdder RadixCache ReqToTokenPool ForwardBatch ModelRunner AttentionBackend GrammarManager sgl-router sgl-kv-indexer PrefillBootstrapQueue DecodeReqToTokenPool DetokenizerManager EPLB LoRA server_args event_loop_overlap',
    snippet: 'Interactive 12-node module graph, unified and P/D request lifecycle traces, verified file counts, classes, and CLI flags from ~/dev/sglang.',
  },
  {
    slug: 'sglang-reading-roadmap',
    num: '17',
    title: 'SGLang: 6-Week Staged Reading Roadmap',
    keywords: 'sglang reading roadmap weeks schedule_policy radix_cache memory_pool forward_batch_info prefill decode disaggregation sgl-router log-schedule-decisions checklist papers',
    snippet: 'Six-week reading order through SGLang source with target classes, course chapter links, papers, CPU exercises, and mastery checklists.',
  },
  {
    slug: 'sglang-contributing',
    num: '18',
    title: 'SGLang: Contribution Playbook (Backend Track)',
    keywords: 'sglang contribute pr first issue pre-commit maybe_stub_sgl_kernel CustomTestCase register_cpu_ci run_suite.py server_arguments_undocumented.txt diff-cover cargo bench policies_reorg cuda triton',
    snippet: 'Dev setup, CPU-only unit testing, Rust router workflow, PR etiquette, CI commands, CUDA vs pure-systems map, and 8 starter PR ideas.',
  },
  {
    slug: 'sglang-prereqs-inference',
    num: '19',
    title: 'SGLang Prereqs 1: Transformer, KV, Attention & Scheduling',
    keywords: 'sglang prerequisites transformer embedding rmsnorm rope swiglu logits sampling prefill decode kv cache mha mqa gqa mla deepseek flashattention flashinfer continuous batching paged kv radix cache chunked prefill schedule policy LlamaForCausalLM DeepseekV2AttentionMLA RadixAttention PrefillAdder',
    snippet: 'Every core inference concept with intuition, formulas, worked numbers, interactive attention/KV comparator, and SGLang file links.',
  },
  {
    slug: 'sglang-prereqs-systems',
    num: '20',
    title: 'SGLang Prereqs 2: CUDA Graphs, Parallel, Quant, LoRA & Disagg',
    keywords: 'sglang prerequisites cuda graph DecodeCudaGraphRunner PrefillCudaGraphRunner EagerRunner tp pp ep dp attention nccl tensor_model_parallel_all_reduce fp8 int4 awq gptq speculative decoding constrained decoding grammar bitmask lora disaggregation router cache_aware',
    snippet: 'CUDA graph capture/replay, collectives, quantization, speculative, structured output, LoRA math, P/D disaggregation, and sgl-router.',
  },
  {
    slug: 'sglang-prereqs-stack',
    num: '21',
    title: 'SGLang Prereqs 3: Python IPC, PyTorch, Triton & Rust',
    keywords: 'sglang prerequisites python asyncio multiprocessing gil zmq pull push noblock ipc_channels request_receiver pytorch tensor stream record_stream item cpu sync torch.compile triton jit program_id rust arc rwlock oncecell axum tonic policy trait',
    snippet: 'Go/Java mental translations for Python IPC/ZMQ, PyTorch streams & .item() stalls, read-only Triton kernels, and Rust for sgl-router.',
  },
  {
    slug: 'sglang-file-guide',
    num: '22',
    title: 'SGLang: File-by-File Reading Guide & Walkthrough',
    keywords: 'sglang file guide reading order walkthrough openai_v1_chat_completions SchedulerRequestReceiver PrefillAdder.add_one_req LlamaForCausalLM common confusions trace it yourself log-schedule-decisions',
    snippet: 'Directory-by-directory field notes with common confusions, verified 14-hop request call chain, and 4 trace-it-yourself exercises.',
  },
]
