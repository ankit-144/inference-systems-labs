// Pure TypeScript ports of pkg/model, pkg/kv, pkg/radix, pkg/spec, pkg/quant, pkg/parallel,
// pkg/fleet, pkg/observe, and pkg/agent for interactive browser widgets.

export interface ModelCfg {
  name: string
  params: number
  layers: number
  kvHeads: number
  qHeads: number
  headDim: number
  hiddenDim: number
  bytesPerParam: number
  bytesPerKV: number
}

export interface Hardware {
  name: string
  flops: number
  memBW: number
  memBytes: number
  hourlyUSD: number
}

export interface Efficiency {
  compute: number
  memory: number
  overhead: number
}

export const MODELS: Record<'8b' | '70b' | '405b', ModelCfg> = {
  '8b': {
    name: 'llama3-8b-like',
    params: 8e9,
    layers: 32,
    kvHeads: 8,
    qHeads: 32,
    headDim: 128,
    hiddenDim: 4096,
    bytesPerParam: 2,
    bytesPerKV: 2,
  },
  '70b': {
    name: 'llama3-70b-like',
    params: 70e9,
    layers: 80,
    kvHeads: 8,
    qHeads: 64,
    headDim: 128,
    hiddenDim: 8192,
    bytesPerParam: 2,
    bytesPerKV: 2,
  },
  '405b': {
    name: 'llama3-405b-like',
    params: 405e9,
    layers: 126,
    kvHeads: 8,
    qHeads: 128,
    headDim: 128,
    hiddenDim: 16384,
    bytesPerParam: 2,
    bytesPerKV: 2,
  },
}

export const HARDWARE: Record<'a100' | 'h100', Hardware> = {
  a100: { name: 'A100-80GB', flops: 312e12, memBW: 2.039e12, memBytes: 80e9, hourlyUSD: 2.0 },
  h100: { name: 'H100-SXM', flops: 989e12, memBW: 3.35e12, memBytes: 80e9, hourlyUSD: 3.5 },
}

export const DEFAULT_EFF: Efficiency = { compute: 0.5, memory: 0.8, overhead: 0.0005 }

export const weightBytes = (c: ModelCfg) => c.params * c.bytesPerParam
export const kvBytesPerToken = (c: ModelCfg) => 2 * c.layers * c.kvHeads * c.headDim * c.bytesPerKV
export const flopsPerToken = (c: ModelCfg) => 2 * c.params

export function kvCapacityTokens(c: ModelCfg, h: Hardware, reserve = 0.1): number {
  const free = h.memBytes * (1 - reserve) - weightBytes(c)
  return free <= 0 ? 0 : Math.floor(free / kvBytesPerToken(c))
}

export function stepTime(c: ModelCfg, h: Hardware, e: Efficiency, newTokens: number, ctxTokens: number) {
  const compute = (newTokens * flopsPerToken(c)) / (h.flops * e.compute)
  const bytes = weightBytes(c) + ctxTokens * kvBytesPerToken(c)
  const mem = bytes / (h.memBW * e.memory)
  return {
    compute,
    mem,
    total: Math.max(compute, mem) + e.overhead,
    bound: compute > mem ? ('compute' as const) : ('memory' as const),
    intensity: (newTokens * flopsPerToken(c)) / Math.max(1, bytes),
    achievedFlops: (newTokens * flopsPerToken(c)) / (Math.max(compute, mem) + e.overhead),
  }
}

export function ridgeTokens(c: ModelCfg, h: Hardware, e: Efficiency): number {
  return (weightBytes(c) / (h.memBW * e.memory)) * ((h.flops * e.compute) / flopsPerToken(c))
}

export function ridgeIntensity(h: Hardware, e: Efficiency): number {
  return (h.flops * e.compute) / (h.memBW * e.memory)
}

// Ch 02: toy attention multiply-add counts (1 layer, 1 head, d=16, V=50)
export function toyOps(promptLen: number, genTokens: number, dim = 16, vocab = 50) {
  const perStep = (seqLen: number) => 4 * dim * dim + 2 * seqLen * dim + dim * vocab
  let cached = 0
  for (let i = 0; i < promptLen; i++) cached += perStep(i + 1)
  for (let i = 0; i < genTokens; i++) cached += perStep(promptLen + i + 1)

  let naive = 0
  for (let i = 0; i < genTokens; i++) {
    const L = promptLen + i
    for (let j = 0; j < L; j++) naive += perStep(j + 1)
  }
  return { cached, naive, ratio: naive / Math.max(1, cached) }
}
