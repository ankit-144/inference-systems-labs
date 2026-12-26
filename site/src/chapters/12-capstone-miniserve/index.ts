import type { Chapter } from '../../types'
export default {
  num: '12', part: 5, slug: 'capstone-miniserve',
  title: 'Capstone: miniserve in Go',
  summary: 'Architecture walkthrough, race-tested Go engine, open-loop loadgen, benchmark sweep & extensions.',
  kind: 'capstone',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
