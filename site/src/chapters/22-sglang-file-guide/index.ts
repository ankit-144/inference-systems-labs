import type { Chapter } from '../../types'
export default {
  num: '22', part: 7, slug: 'sglang-file-guide',
  title: 'SGLang: File-by-File Reading Guide & Walkthrough',
  summary: 'Ordered 12-stop tour, module notes with common confusions, 14-hop request call chain & trace-it-yourself labs.',
  kind: 'sglang',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
