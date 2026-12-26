import type { Chapter } from '../../types'
export default {
  num: '14', part: 6, slug: 'design-agent-runtime',
  title: 'Design: Durable Agent Runtime',
  summary: 'State machine, event log, fencing, write-ahead intents, sandboxing, context compaction & cost caps.',
  kind: 'design',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
