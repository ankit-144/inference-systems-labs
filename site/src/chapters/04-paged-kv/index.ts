import type { Chapter } from '../../types'
export default {
  num: '04', part: 2, slug: 'paged-kv',
  title: 'PagedAttention & virtual KV',
  summary: 'Internal vs external fragmentation, block tables, ref-counts, copy-on-write, OOM preemption.',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
