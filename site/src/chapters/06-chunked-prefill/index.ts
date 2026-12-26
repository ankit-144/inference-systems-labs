import type { Chapter } from '../../types'
export default {
  num: '06', part: 2, slug: 'chunked-prefill',
  title: 'Chunked prefill & stalls',
  summary: 'Prefill-decode interference, Sarathi-Serve token budgets, piggybacking, ITL vs TTFT tuning.',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
