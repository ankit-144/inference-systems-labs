import type { Chapter } from '../../types'
export default {
  num: '01', part: 1, slug: 'gpu-roofline',
  title: 'GPU basics and the roofline',
  summary: 'FLOP/s vs HBM bandwidth, arithmetic intensity, ridge point, prefill compute-bound vs decode memory-bound.',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
