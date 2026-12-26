import { describe, expect, it } from 'vitest'
import { expectedTokens, pipelineBubble, quantizeGroupInt4, dequantizeGroupInt4, specSpeedup, speculativeSample } from './advanced'
import { PagedKVSim, RadixSim, simulateBatching, makeBatchWorkload } from './engine'
import { DEFAULT_EFF, HARDWARE, kvBytesPerToken, kvCapacityTokens, MODELS, ridgeTokens, stepTime, toyOps } from './models'
import { PD_TRACE, SGLANG_EDGES, SGLANG_NODES, UNIFIED_TRACE } from './sglang'
import { compareAttnKV, cudaGraphComparison, loraAdapterMiB, naiveAttnMatrixGiB } from './sglangPrereqs'

describe('roofline & kv formulas match pkg/model', () => {
  it('computes Llama-8B KV per token = 128 KiB and 70B = 320 KiB', () => {
    expect(kvBytesPerToken(MODELS['8b'])).toBe(128 * 1024)
    expect(kvBytesPerToken(MODELS['70b'])).toBe(320 * 1024)
  })
  it('matches A100 8B ridge point (~96 tok) and capacity', () => {
    expect(Math.round(ridgeTokens(MODELS['8b'], HARDWARE.a100, DEFAULT_EFF))).toBe(96)
    expect(kvCapacityTokens(MODELS['8b'], HARDWARE.a100, 0.1)).toBe(427246)
    expect(stepTime(MODELS['8b'], HARDWARE.a100, DEFAULT_EFF, 1, 1024).total * 1e3).toBeCloseTo(10.39, 1)
  })
  it('toy ops show >90x savings at 256 generated tokens', () => {
    expect(toyOps(8, 256).ratio).toBeGreaterThan(90)
  })
})

describe('batching, paged KV, radix cache', () => {
  it('continuous beats static on straggler workload', () => {
    const reqs = makeBatchWorkload('straggler', 20, 6)
    const st = simulateBatching(reqs, 6, 'static')
    const co = simulateBatching(reqs, 6, 'continuous')
    expect(co.avgTTFT).toBeLessThan(st.avgTTFT)
    expect(co.slotUtil).toBeGreaterThan(st.slotUtil)
  })
  it('paged KV fork shares blocks and COW copies on write', () => {
    const kv = new PagedKVSim(16, 4)
    expect(kv.allocate(6)).toBe(true) // 2 blocks: 1 full, 1 partial
    const usedBefore = kv.stats().usedBlocks
    expect(kv.fork(1)).toBe(true)
    expect(kv.stats().usedBlocks).toBe(usedBefore)
    expect(kv.append(2)).toBe(true) // triggers COW on partial block
    expect(kv.stats().usedBlocks).toBe(usedBefore + 1)
  })
  it('radix tree splits shared edges and evicts LRU leaves', () => {
    const r = new RadixSim(10)
    r.insert(['SYS', 'A', 'B', 'C', '1'])
    r.insert(['SYS', 'A', 'B', 'C', '2'])
    expect(r.hitToks).toBe(4)
    r.insert(['X', 'Y', 'Z', 'W', 'Q', 'R'])
    expect(r.size).toBeLessThanOrEqual(10)
    expect(r.evicted).toBeGreaterThan(0)
  })
})

describe('speculative, quantization & pipeline formulas', () => {
  it('speculative closed form matches pkg/spec', () => {
    expect(expectedTokens(0.8, 4)).toBeCloseTo(3.3616, 3)
    expect(specSpeedup(0.8, 4, 0.05)).toBeCloseTo(2.801, 2)
  })
  it('speculative sampling stays inside vocab', () => {
    const r = speculativeSample([0.5, 0.3, 0.2], [0.2, 0.6, 0.2], 1, 0.99, 0.1)
    expect(r.accepted).toBe(false)
    expect(r.tok).toBe(0)
  })
  it('int4 quantize bounds values to [0,15] and pipeline bubble matches', () => {
    const xs = [-10, -2, 0, 3, 10, 12, -5, 1]
    const { q, scales, zeros } = quantizeGroupInt4(xs, 4)
    expect(q.every((v) => v >= 0 && v <= 15)).toBe(true)
    const dq = dequantizeGroupInt4(q, scales, zeros, 4)
    expect(dq.length).toBe(xs.length)
    expect(pipelineBubble(4, 16)).toBeCloseTo(3 / 19, 6)
  })
})

describe('SGLang dependency graph integrity', () => {
  it('has valid edge endpoints and lifecycle trace node/edge refs', () => {
    const ids = new Set(SGLANG_NODES.map((n) => n.id))
    const edgeSet = new Set(SGLANG_EDGES.map((e) => `${e.from}->${e.to}`))
    expect(SGLANG_NODES.length).toBe(12)
    for (const e of SGLANG_EDGES) {
      expect(ids.has(e.from)).toBe(true)
      expect(ids.has(e.to)).toBe(true)
    }
    for (const step of [...UNIFIED_TRACE, ...PD_TRACE]) {
      for (const n of step.activeNodes) expect(ids.has(n)).toBe(true)
      for (const [f, t] of step.activeEdges) expect(edgeSet.has(`${f}->${t}`)).toBe(true)
    }
  })
})

describe('SGLang prereq calculators', () => {
  it('ranks MHA > GQA > MQA > MLA in KV size per token', () => {
    const r = compareAttnKV(32, 8192, 2, 80)
    expect(r[0].kibPerToken).toBe(512)
    expect(r[1].kibPerToken).toBe(128)
    expect(r[2].kibPerToken).toBe(16)
    expect(r[3].kibPerToken).toBeLessThan(r[1].kibPerToken)
    expect(naiveAttnMatrixGiB(8192, 32, 2)).toBeCloseTo(4.0, 2)
  })
  it('computes CUDA Graph speedup > 1 and LoRA adapter size', () => {
    expect(cudaGraphComparison(1, 32, 15, '8b').speedup).toBeGreaterThan(1.2)
    expect(loraAdapterMiB('8b', 16, 4)).toBeCloseTo(32, 0)
  })
})
