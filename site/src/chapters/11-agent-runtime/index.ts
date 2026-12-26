import type { Chapter } from '../../types'
export default {
  num: '11', part: 4, slug: 'agent-runtime',
  title: 'Agent runtime & durable execution',
  summary: 'Event-sourced runs, leases, monotonic fencing tokens, idempotent tool keys, fair multi-tenant queues.',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
