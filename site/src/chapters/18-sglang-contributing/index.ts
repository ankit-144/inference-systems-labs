import type { Chapter } from '../../types'
export default {
  num: '18', part: 7, slug: 'sglang-contributing',
  title: 'SGLang: Contribution Playbook (Backend Track)',
  summary: 'Dev setup, CPU-only unit tests & Rust router benchmarks, CI rules, PR progression & 8 starter PR ideas.',
  kind: 'sglang',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
