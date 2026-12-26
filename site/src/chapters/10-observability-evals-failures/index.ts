import type { Chapter } from '../../types'
export default {
  num: '10', part: 4, slug: 'observability-evals-failures',
  title: 'Observability, evals & failures',
  summary: 'Goodput vs raw tok/s, multi-window burn rates, failure-injection triage, canary eval gates.',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
