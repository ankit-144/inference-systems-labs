import type { Chapter } from '../../types'
export default {
  num: '17', part: 7, slug: 'sglang-reading-roadmap',
  title: 'SGLang: 6-Week Staged Reading Roadmap',
  summary: 'Week-by-week files, questions, course chapter links, papers, hands-on CPU exercises & checklists.',
  kind: 'sglang',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
