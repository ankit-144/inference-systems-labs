import type { Chapter } from '../../types'
export default {
  num: '08', part: 3, slug: 'quantization-parallelism',
  title: 'Quantization & parallelism',
  summary: 'FP8/INT8/INT4, activation outliers, SmoothQuant/AWQ/GPTQ, TP vs PP vs MoE EP, NVLink vs PCIe.',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
