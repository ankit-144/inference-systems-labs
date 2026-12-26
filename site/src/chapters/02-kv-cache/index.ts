import type { Chapter } from '../../types'
export default {
  num: '02', part: 1, slug: 'kv-cache',
  title: 'Token loop and KV cache',
  summary: 'Causal attention state, O(n²) vs O(n) work, KV sizing formula, MQA/GQA, FP8 KV, sampling.',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
