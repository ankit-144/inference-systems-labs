import type { Chapter } from '../../types'
export default {
  num: '15', part: 6, slug: 'design-router-autoscaler',
  title: 'Design: Fleet Router & GPU Autoscaler',
  summary: 'Signals, power-of-two + prefix affinity, P/D pooling, cold-start buffering, plus 15-question rapid drill.',
  kind: 'design',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
