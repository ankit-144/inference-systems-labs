import type { Chapter } from '../../types'
export default {
  num: '16', part: 7, slug: 'sglang-architecture',
  title: 'SGLang: Architecture & Dependency Graph',
  summary: 'Interactive 12-node module graph, unified & P/D request lifecycle traces, verified file counts & flags.',
  kind: 'sglang',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
