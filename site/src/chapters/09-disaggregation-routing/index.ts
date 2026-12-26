import type { Chapter } from '../../types'
export default {
  num: '09', part: 3, slug: 'disaggregation-routing',
  title: 'Disaggregation, routing & autoscaling',
  summary: 'Least-tokens & prefix-affinity routing, P/D disaggregation + KV transfer, cold starts & hysteresis.',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
