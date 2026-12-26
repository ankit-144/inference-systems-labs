import type { Chapter } from '../../types'
export default {
  num: '20', part: 7, slug: 'sglang-prereqs-systems',
  title: 'SGLang Prereqs 2: CUDA Graphs, Parallel, Quant, LoRA & Disagg',
  summary: 'CUDA Graph decode buckets, TP/PP/EP/DP-attn, FP8/INT4/AWQ/GPTQ, speculative, constrained, LoRA, P/D & router.',
  kind: 'sglang',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
