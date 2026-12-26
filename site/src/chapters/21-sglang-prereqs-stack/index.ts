import type { Chapter } from '../../types'
export default {
  num: '21', part: 7, slug: 'sglang-prereqs-stack',
  title: 'SGLang Prereqs 3: Python IPC, PyTorch, Triton & Rust',
  summary: 'Multi-process ZMQ IPC, asyncio/GIL, PyTorch devices/streams/torch.compile, read-only Triton & Rust for sgl-router.',
  kind: 'sglang',
  load: () => import('./chapter.mdx'),
} satisfies Chapter
