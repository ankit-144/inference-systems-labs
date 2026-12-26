import type { Chapter } from '../../types'
export default {
  num: '19', part: 7, slug: 'sglang-prereqs-inference',
  title: 'SGLang Prereqs 1: Transformer, KV, Attention & Scheduling',
  summary: 'End-to-end transformer, prefill/decode, KV math, MHA/MQA/GQA/MLA, FlashAttention, paging, radix & chunked prefill.',
  kind: 'sglang',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
