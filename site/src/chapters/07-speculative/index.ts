import type { Chapter } from '../../types'
export default {
  num: '07', part: 2, slug: 'speculative',
  title: 'Speculative decoding',
  summary: 'Draft-verify loop, exact rejection sampling, closed-form speedup, Medusa/EAGLE, batch crossover.',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
