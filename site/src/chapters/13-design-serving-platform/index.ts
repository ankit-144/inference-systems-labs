import type { Chapter } from '../../types'
export default {
  num: '13', part: 6, slug: 'design-serving-platform',
  title: 'Design: Multi-Tenant LLM Serving Platform',
  summary: 'End-to-end architecture, interactive capacity calculator, fairness, LoRA, failures & trade-offs.',
  kind: 'design',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
