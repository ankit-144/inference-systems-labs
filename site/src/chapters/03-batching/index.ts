import type { Chapter } from '../../types'
export default {
  num: '03', part: 2, slug: 'batching',
  title: 'Static vs continuous batching',
  summary: 'Iteration-level scheduling (Orca), slot utilization, queueing collapse, TTFT/ITL/E2E trade-offs.',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
