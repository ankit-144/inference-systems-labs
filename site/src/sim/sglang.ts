// Verified SGLang module graph data from local clone ~/dev/sglang (commit 30e076faf2, 2026-11-23).
// Every file path, line count, class/function symbol, and CLI flag here was inspected directly.

export type GpuRequirement = 'no-cuda' | 'mixed' | 'gpu'

export interface SGLangNode {
  id: string
  label: string
  subtitle: string
  col: number // 0..3
  row: number // 0..2
  gpu: GpuRequirement
  gpuLabel: string
  sizeStat: string
  files: string[]
  symbols: string[]
  flags: string[]
  chapterSlug: string
  chapterLabel: string
  week: number
  note: string
}

export interface SGLangEdge {
  from: string
  to: string
  label?: string
  kind?: 'main' | 'data' | 'control' | 'pd'
}

export interface LifecycleStep {
  title: string
  detail: string
  activeNodes: string[]
  activeEdges: [string, string][]
}

export const SGLANG_NODES: SGLangNode[] = [
  {
    id: 'router',
    label: 'sgl-router (Rust)',
    subtitle: 'KV-aware fleet LB',
    col: 0,
    row: 0,
    gpu: 'no-cuda',
    gpuLabel: 'No CUDA · Rust',
    sizeStat: 'sgl-router/src/ + sgl-kv-indexer/',
    files: [
      'sgl-router/ARCHITECTURE.md',
      'sgl-router/src/policies_reorg/cache_aware.rs',
      'sgl-router/src/policies_reorg/power_of_two.rs',
      'sgl-router/src/policies_reorg/session_aware.rs',
      'sgl-router/sgl-kv-indexer/src/service.rs',
    ],
    symbols: ['power_of_two', 'cache_aware', 'session_aware', 'kv_indexer.proto'],
    flags: ['--chat-routing reorg', '--policy', '--affinity-mode', '--max-kv-usage', '--bucket-config'],
    chapterSlug: 'disaggregation-routing',
    chapterLabel: 'Ch 09 · Routing & Disaggregation',
    week: 5,
    note: 'Stateless Rust gateway with length buckets, load-aware power-of-two choices, prefix-owner cache_aware routing, and K8s/static discovery. Optional external sgl-kv-indexer supplies prefix matches via gRPC.',
  },
  {
    id: 'entrypoints',
    label: 'HTTP & OpenAI API',
    subtitle: 'FastAPI / EngineBase',
    col: 1,
    row: 0,
    gpu: 'no-cuda',
    gpuLabel: 'No CUDA · Python',
    sizeStat: 'entrypoints/: 78 py · 33,368 L',
    files: [
      'python/sglang/srt/entrypoints/http_server.py (3,378 L)',
      'python/sglang/srt/entrypoints/openai/serving_chat.py (3,957 L)',
      'python/sglang/srt/entrypoints/engine.py (2,227 L)',
    ],
    symbols: ['OpenAIServingChat.handle_request', 'Engine.generate', 'Engine.async_generate', 'ORJSONRoute'],
    flags: ['--host', '--port', '--grpc-mode', '--tokenizer-worker-num', '--enable-response-store'],
    chapterSlug: 'capstone-miniserve',
    chapterLabel: 'Ch 12 · Capstone miniserve',
    week: 1,
    note: 'Translates OpenAI / Anthropic / native /generate HTTP & SSE requests (or Python Engine API calls) into typed internal request structs and hands them to TokenizerManager.',
  },
  {
    id: 'tokenizer',
    label: 'TokenizerManager',
    subtitle: 'Prompt tokenize & ZMQ',
    col: 2,
    row: 0,
    gpu: 'no-cuda',
    gpuLabel: 'No CUDA · Python',
    sizeStat: 'tokenizer_manager.py: 4,567 L',
    files: [
      'python/sglang/srt/managers/tokenizer_manager.py (4,567 L)',
      'python/sglang/srt/managers/io_struct.py (3,043 L)',
      'python/sglang/srt/managers/data_parallel_controller.py',
    ],
    symbols: ['TokenizerManager', 'ReqState', 'ServerStatus', 'BaseReq', 'msgpack_encode'],
    flags: ['--tokenizer-path', '--tokenizer-backend', '--skip-tokenizer-init', '--detokenizer-worker-num'],
    chapterSlug: 'batching',
    chapterLabel: 'Ch 03 · Request Intake',
    week: 1,
    note: 'Runs in the frontend HTTP process. Tokenizes prompts, tracks in-flight ReqState objects, fans requests out to Scheduler subprocess(es) over ZMQ IPC, and receives detokenized output chunks back to stream SSE.',
  },
  {
    id: 'detokenizer',
    label: 'DetokenizerManager',
    subtitle: 'Incremental IDs → text',
    col: 3,
    row: 0,
    gpu: 'no-cuda',
    gpuLabel: 'No CUDA · Python',
    sizeStat: 'detokenizer_manager.py: 510 L',
    files: [
      'python/sglang/srt/managers/detokenizer_manager.py (510 L)',
      'python/sglang/srt/managers/incremental_detokenize.py',
    ],
    symbols: ['DetokenizerManager', 'trim_matched_stop', 'event_loop', 'run_detokenizer_process'],
    flags: ['--detokenizer-worker-num', '--skip-tokenizer-init'],
    chapterSlug: 'capstone-miniserve',
    chapterLabel: 'Ch 12 · Streaming Output',
    week: 1,
    note: 'Dedicated subprocess so UTF-8 incremental detokenization and stop-string trimming never stall the GPU Scheduler loop. Sends text deltas back to TokenizerManager over ZMQ.',
  },
  {
    id: 'disagg',
    label: 'Disaggregation (P/D)',
    subtitle: 'Bootstrap & KV transfer',
    col: 0,
    row: 1,
    gpu: 'mixed',
    gpuLabel: 'CPU Ctrl / RDMA Transfer',
    sizeStat: 'disaggregation/: 45 py · 39,297 L',
    files: [
      'python/sglang/srt/disaggregation/prefill.py (2,168 L)',
      'python/sglang/srt/disaggregation/decode.py (4,597 L)',
      'python/sglang/srt/disaggregation/mode.py',
    ],
    symbols: ['PrefillBootstrapQueue', 'SchedulerDisaggregationPrefillMixin', 'DecodeReqToTokenPool', 'alloc_for_decode_prealloc'],
    flags: ['--disaggregation-mode', '--disaggregation-transfer-backend', '--disaggregation-bootstrap-port', '--disaggregation-decode-enable-radix-cache'],
    chapterSlug: 'disaggregation-routing',
    chapterLabel: 'Ch 09 · Disaggregation',
    week: 5,
    note: 'Separates compute-bound prefill engines from bandwidth-bound decode engines. PrefillBootstrapQueue negotiates remote slots and ships KV pages via Mooncake / NIXL / Mori / Ascend / fake backends.',
  },
  {
    id: 'scheduler',
    label: 'Scheduler & Policy',
    subtitle: 'Overlap loop & batching',
    col: 1,
    row: 1,
    gpu: 'no-cuda',
    gpuLabel: 'No CUDA · Python',
    sizeStat: 'managers/: 69 py · 51,295 L',
    files: [
      'python/sglang/srt/managers/scheduler.py (7,296 L)',
      'python/sglang/srt/managers/schedule_batch.py (3,695 L)',
      'python/sglang/srt/managers/schedule_policy.py (2,546 L)',
      'python/sglang/srt/managers/scheduler_components/batch_result_processor.py',
    ],
    symbols: ['Scheduler.event_loop_overlap', 'Scheduler.get_next_batch_to_run', 'SchedulePolicy.calc_priority', 'PrefillAdder', 'ScheduleBatch', 'Req'],
    flags: ['--max-running-requests', '--max-prefill-tokens', '--chunked-prefill-size', '--schedule-policy', '--shortest-prefill-aging-factor', '--disable-overlap-schedule'],
    chapterSlug: 'chunked-prefill',
    chapterLabel: 'Ch 03 / Ch 06 · Scheduling',
    week: 2,
    note: 'Heart of the engine (one process per TP/DP rank). Runs continuous batching, chunked prefill via PrefillAdder, retraction on memory pressure, and CPU/GPU overlap scheduling so step t+1 plans while step t executes.',
  },
  {
    id: 'mem_cache',
    label: 'MemCache & RadixCache',
    subtitle: 'Pools, allocators & L2/L3',
    col: 2,
    row: 1,
    gpu: 'no-cuda',
    gpuLabel: 'CPU Logic · GPU Buffers',
    sizeStat: 'mem_cache/: 222 py · 118,979 L',
    files: [
      'python/sglang/srt/mem_cache/README.md (111 L)',
      'python/sglang/srt/mem_cache/radix_cache.py (839 L)',
      'python/sglang/srt/mem_cache/base_prefix_cache.py (953 L)',
      'python/sglang/srt/mem_cache/memory_pool.py (6,701 L)',
      'python/sglang/srt/mem_cache/allocator/base.py (432 L)',
    ],
    symbols: ['RadixCache', 'RadixKey', 'TreeNode', 'ReqToTokenPool', 'BaseTokenToKVPoolAllocator'],
    flags: ['--mem-fraction-static', '--page-size', '--disable-radix-cache', '--radix-eviction-policy', '--enable-hierarchical-cache', '--enable-unified-memory'],
    chapterSlug: 'prefix-cache',
    chapterLabel: 'Ch 04 / Ch 05 · KV & Radix',
    week: 3,
    note: '6-layer stack: allocation.py → hybrid_cache/ → allocator/ → pool/ → pool_host/ (HiCache L2) → storage/ (L3), plus RadixCache (converging onto unified_cache/) and unified byte arena kv/.',
  },
  {
    id: 'observability',
    label: 'Observability & Args',
    subtitle: 'Metrics, tracing & flags',
    col: 3,
    row: 1,
    gpu: 'no-cuda',
    gpuLabel: 'No CUDA · Python',
    sizeStat: 'observability/: 17 py · 9,193 L',
    files: [
      'python/sglang/srt/observability/metrics_collector.py (3,145 L)',
      'python/sglang/srt/observability/scheduler_stage_metrics.py (197 L)',
      'python/sglang/srt/server_args.py (988 L)',
      'python/sglang/srt/arg_groups/fields/',
    ],
    symbols: ['SchedulerStats', 'DPBalanceStats', 'SchedulerStageMetricsRecorder', 'ServerArgs'],
    flags: ['--enable-metrics', '--enable-mfu-metrics', '--enable-metrics-for-all-schedulers', '--log-schedule-decisions', '--log-requests'],
    chapterSlug: 'observability-evals-failures',
    chapterLabel: 'Ch 10 · Observability',
    week: 6,
    note: 'Prometheus metrics, MFU tracking, DP balance stats, request dumps, stage timers, and modular ServerArgs flag definitions split across 12 arg_groups/fields/*.py files.',
  },
  {
    id: 'extensions',
    label: 'Spec / LoRA / EPLB',
    subtitle: 'Drafting, adapters & MoE',
    col: 0,
    row: 2,
    gpu: 'mixed',
    gpuLabel: 'Mixed · Ctrl + Kernels',
    sizeStat: 'spec: 76 py · lora: 70 · eplb: 13',
    files: [
      'python/sglang/srt/speculative/base_spec_worker.py (438 L)',
      'python/sglang/srt/lora/lora_manager.py',
      'python/sglang/srt/eplb/eplb_manager.py',
    ],
    symbols: ['BaseSpecWorker', 'EagleDraftWorkerBase', 'eplb_manager', 'lora_manager'],
    flags: ['--speculative-algorithm', '--speculative-num-steps', '--speculative-use-rejection-sampling', '--enable-lora', '--enable-eplb'],
    chapterSlug: 'speculative',
    chapterLabel: 'Ch 07 / Ch 08 · Spec & MoE',
    week: 6,
    note: 'Optional runtime extensions: speculative decoding workers (EAGLE/DFLASH/ngram), multi-LoRA adapter management with eviction, and Expert Parallelism Load Balancing (EPLB) for MoE models.',
  },
  {
    id: 'runner',
    label: 'TpWorker & ModelRunner',
    subtitle: 'ForwardBatch & CUDA Graph',
    col: 1,
    row: 2,
    gpu: 'gpu',
    gpuLabel: 'GPU Boundary',
    sizeStat: 'model_executor/: 75 py · 29,625 L',
    files: [
      'python/sglang/srt/managers/tp_worker.py (809 L)',
      'python/sglang/srt/model_executor/model_runner.py (2,682 L)',
      'python/sglang/srt/model_executor/forward_batch_info.py (2,477 L)',
      'python/sglang/srt/model_executor/forward_mode.py (132 L)',
    ],
    symbols: ['TpModelWorker', 'ModelRunner', 'ForwardBatch.init_new', 'ForwardMode'],
    flags: ['--tp-size', '--pp-size', '--ep-size', '--cuda-graph-max-bs', '--attn-dp-size'],
    chapterSlug: 'quantization-parallelism',
    chapterLabel: 'Ch 01 / Ch 08 · Execution',
    week: 4,
    note: 'Wraps the model weights and translates Scheduler’s ScheduleBatch into GPU-side ForwardBatch metadata, selecting eager vs CUDA Graph replay for decode/verify steps.',
  },
  {
    id: 'attention',
    label: 'Attention & Quant Layers',
    subtitle: 'FlashInfer / FA / FP8 / INT4',
    col: 2,
    row: 2,
    gpu: 'gpu',
    gpuLabel: 'CUDA / Triton Kernels',
    sizeStat: 'layers/: 496 py · 242,728 L',
    files: [
      'python/sglang/srt/layers/attention/base_attn_backend.py (496 L)',
      'python/sglang/srt/layers/attention/flashinfer_backend.py',
      'python/sglang/srt/layers/attention/flashattention_backend.py',
      'python/sglang/srt/layers/quantization/',
    ],
    symbols: ['AttentionBackend.init_forward_metadata', 'flashinfer_backend', 'fp8', 'awq', 'gptq'],
    flags: ['--attention-backend', '--kv-cache-dtype', '--quantization', '--page-size'],
    chapterSlug: 'gpu-roofline',
    chapterLabel: 'Ch 01 / Ch 08 · Kernels',
    week: 4,
    note: 'Where actual GPU math runs: pluggable AttentionBackend subclasses (FlashInfer, FlashAttention, FlashMLA, AITER, Intel AMX) plus quantized linear/MoE schemes (FP8, FP4, AWQ, GPTQ, GGUF).',
  },
  {
    id: 'sampling',
    label: 'Sampling & Constrained',
    subtitle: 'Logit masks & grammars',
    col: 3,
    row: 2,
    gpu: 'mixed',
    gpuLabel: 'Mostly CPU/PyTorch',
    sizeStat: 'sampling: 29 py · constrained: 10 py',
    files: [
      'python/sglang/srt/layers/sampler.py (1,063 L)',
      'python/sglang/srt/sampling/sampling_params.py (515 L)',
      'python/sglang/srt/sampling/sampling_batch_info.py (239 L)',
      'python/sglang/srt/constrained/grammar_manager.py (343 L)',
      'python/sglang/srt/constrained/base_grammar_backend.py (512 L)',
    ],
    symbols: ['Sampler.forward', 'SamplingParams', 'SamplingBatchInfo', 'GrammarManager', 'BaseGrammarBackend'],
    flags: ['--grammar-backend', '--enable-custom-logit-processor'],
    chapterSlug: 'kv-cache',
    chapterLabel: 'Ch 02 · Sampling & Logits',
    week: 4,
    note: 'Validates sampling parameters, compiles structured-output grammars asynchronously (XGrammar / llguidance / Outlines), applies vocab bitmasks onto logits, and samples next token IDs.',
  },
]

export const SGLANG_EDGES: SGLangEdge[] = [
  { from: 'router', to: 'entrypoints', label: 'HTTP', kind: 'main' },
  { from: 'entrypoints', to: 'tokenizer', label: 'GenerateReqInput', kind: 'main' },
  { from: 'tokenizer', to: 'scheduler', label: 'ZMQ IPC', kind: 'main' },
  { from: 'scheduler', to: 'mem_cache', label: 'match / alloc', kind: 'data' },
  { from: 'scheduler', to: 'runner', label: 'ScheduleBatch', kind: 'main' },
  { from: 'runner', to: 'attention', label: 'ForwardBatch', kind: 'main' },
  { from: 'attention', to: 'mem_cache', label: 'read/write KV', kind: 'data' },
  { from: 'attention', to: 'sampling', label: 'logits', kind: 'main' },
  { from: 'sampling', to: 'scheduler', label: 'next_token_ids', kind: 'main' },
  { from: 'scheduler', to: 'detokenizer', label: 'ZMQ out', kind: 'main' },
  { from: 'detokenizer', to: 'tokenizer', label: 'text delta', kind: 'main' },
  { from: 'router', to: 'disagg', label: 'P/D route', kind: 'pd' },
  { from: 'disagg', to: 'scheduler', label: 'bootstrap', kind: 'pd' },
  { from: 'scheduler', to: 'observability', label: 'metrics', kind: 'control' },
  { from: 'runner', to: 'extensions', label: 'spec/LoRA', kind: 'control' },
]

export const UNIFIED_TRACE: LifecycleStep[] = [
  {
    title: '1. Router selects an engine replica',
    detail: 'sgl-router (Rust) picks a compatible length bucket, checks admission limits, and applies cache_aware or power_of_two policy.',
    activeNodes: ['router'],
    activeEdges: [],
  },
  {
    title: '2. HTTP / OpenAI entrypoint parses the request',
    detail: 'OpenAIServingChat.handle_request (or Engine.async_generate) normalizes messages, chat template, and tools into internal request structs.',
    activeNodes: ['router', 'entrypoints'],
    activeEdges: [['router', 'entrypoints']],
  },
  {
    title: '3. TokenizerManager tokenizes & sends over ZMQ',
    detail: 'Tokenizes on CPU, stores ReqState for streaming correlation, and dispatches via ZMQ IPC to Scheduler subprocess(es).',
    activeNodes: ['entrypoints', 'tokenizer'],
    activeEdges: [['entrypoints', 'tokenizer']],
  },
  {
    title: '4. Scheduler checks RadixCache & plans the batch',
    detail: 'Scheduler.get_next_batch_to_run uses SchedulePolicy + PrefillAdder to match shared prefixes, allocate KV slots, and apply chunked prefill.',
    activeNodes: ['tokenizer', 'scheduler', 'mem_cache'],
    activeEdges: [['tokenizer', 'scheduler'], ['scheduler', 'mem_cache']],
  },
  {
    title: '5. TpModelWorker builds ForwardBatch',
    detail: 'ScheduleBatch crosses into ModelRunner, which constructs ForwardBatch metadata (eager or CUDA Graph replay for decode).',
    activeNodes: ['scheduler', 'runner'],
    activeEdges: [['scheduler', 'runner']],
  },
  {
    title: '6. AttentionBackend executes over paged KV pool',
    detail: 'Layer forward passes invoke FlashInfer / FlashAttention / MLA backends, reading and appending K/V inside mem_cache physical pools.',
    activeNodes: ['runner', 'attention', 'mem_cache'],
    activeEdges: [['runner', 'attention'], ['attention', 'mem_cache']],
  },
  {
    title: '7. Grammar mask & Sampler pick next tokens',
    detail: 'Optional GrammarManager bitmask constrains logits before Sampler.forward samples next_token_ids and returns them to Scheduler.',
    activeNodes: ['attention', 'sampling', 'scheduler'],
    activeEdges: [['attention', 'sampling'], ['sampling', 'scheduler']],
  },
  {
    title: '8. DetokenizerManager streams text back as SSE',
    detail: 'Scheduler forwards output IDs over ZMQ to DetokenizerManager, which decodes UTF-8 incrementally, trims stop strings, and hands deltas back to TokenizerManager → HTTP SSE.',
    activeNodes: ['scheduler', 'detokenizer', 'tokenizer', 'entrypoints'],
    activeEdges: [['scheduler', 'detokenizer'], ['detokenizer', 'tokenizer']],
  },
]

export const PD_TRACE: LifecycleStep[] = [
  {
    title: '1. Router chooses BOTH a Prefill (P) and Decode (D) engine',
    detail: 'Under --chat-routing reorg, P uses cache_aware / power_of_two and D uses power_of_two (or session_aware). Router dispatches to both.',
    activeNodes: ['router', 'disagg'],
    activeEdges: [['router', 'disagg']],
  },
  {
    title: '2. PrefillBootstrapQueue reserves remote KV slots on Decode',
    detail: 'DecodeReqToTokenPool preallocates slots; PrefillBootstrapQueue finishes handshake before launching prompt compute.',
    activeNodes: ['disagg', 'scheduler', 'mem_cache'],
    activeEdges: [['disagg', 'scheduler'], ['scheduler', 'mem_cache']],
  },
  {
    title: '3. Prefill engine runs prompt compute & writes KV',
    detail: 'Prefill ForwardBatch executes full compute-bound prompt forward and transfers KV pages directly to Decode via Mooncake/NIXL/Mori backend.',
    activeNodes: ['scheduler', 'runner', 'attention', 'mem_cache'],
    activeEdges: [['scheduler', 'runner'], ['runner', 'attention'], ['attention', 'mem_cache']],
  },
  {
    title: '4. Decode engine generates tokens with zero prefill stalls',
    detail: 'Decode runs pure CUDA-Graph decode steps against transferred KV, samples tokens, and streams deltas via DetokenizerManager.',
    activeNodes: ['attention', 'sampling', 'scheduler', 'detokenizer'],
    activeEdges: [['attention', 'sampling'], ['sampling', 'scheduler'], ['scheduler', 'detokenizer']],
  },
]
