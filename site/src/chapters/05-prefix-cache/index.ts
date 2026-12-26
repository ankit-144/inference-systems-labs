import type { Chapter } from '../../types'
export default {
  num: '05', part: 2, slug: 'prefix-cache',
  title: 'Prefix caching & radix tree',
  summary: 'RadixAttention (SGLang), block hashing (vLLM), edge splitting, LRU eviction, pinning & tenant isolation.',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
