// Pure TypeScript simulators for chapters 07–12 and System Design Capacity Calculator.
import { DEFAULT_EFF, HARDWARE, kvBytesPerToken, MODELS, stepTime, weightBytes } from './models'

// Ch 07: Speculative decoding
export function expectedTokens(alpha: number, k: number): number {
  if (alpha >= 1) return k + 1
  return (1 - Math.pow(alpha, k + 1)) / (1 - alpha)
}

export function specSpeedup(alpha: number, k: number, c: number): number {
  return expectedTokens(alpha, k) / (k * c + 1)
}

export function specBatchedSpeedup(alpha: number, k: number, batch: number, ctx = 1024): number {
  const plain = stepTime(MODELS['8b'], HARDWARE.a100, DEFAULT_EFF, batch, batch * ctx).total
  const verify = stepTime(MODELS['8b'], HARDWARE.a100, DEFAULT_EFF, batch * (k + 1), batch * ctx).total
  const draft = 0.05 * plain
  return (expectedTokens(alpha, k) * plain) / (k * draft + verify)
}

export function speculativeSample(p: number[], q: number[], x: number, uAccept: number, uRes: number): { tok: number; accepted: boolean } {
  const acceptProb = q[x] > 0 ? Math.min(1, p[x] / q[x]) : 0
  if (uAccept < acceptProb) return { tok: x, accepted: true }
  const res = p.map((pv, i) => Math.max(0, pv - q[i]))
  const sum = res.reduce((a, b) => a + b, 0)
  let t = uRes * sum
  for (let i = 0; i < res.length; i++) {
    if (t < res[i]) return { tok: i, accepted: false }
    t -= res[i]
  }
  return { tok: p.length - 1, accepted: false }
}

// Ch 08: Quantization & Parallelism
export function quantizeGroupInt4(xs: number[], groupSize: number) {
  const q: number[] = new Array(xs.length)
  const scales: number[] = []
  const zeros: number[] = []
  for (let g = 0; g < Math.ceil(xs.length / groupSize); g++) {
    const start = g * groupSize
    const end = Math.min(xs.length, start + groupSize)
    let mn = xs[start]
    let mx = xs[start]
    for (let i = start + 1; i < end; i++) {
      mn = Math.min(mn, xs[i])
      mx = Math.max(mx, xs[i])
    }
    const scale = mx === mn ? 1 : (mx - mn) / 15
    scales.push(scale)
    zeros.push(mn)
    for (let i = start; i < end; i++) q[i] = Math.min(15, Math.max(0, Math.round((xs[i] - mn) / scale)))
  }
  return { q, scales, zeros }
}

export function dequantizeGroupInt4(q: number[], scales: number[], zeros: number[], groupSize: number) {
  return q.map((v, i) => {
    const g = Math.floor(i / groupSize)
    return v * scales[g] + zeros[g]
  })
}

export function tpStep(tp: number, batch: number, link: 'nvlink' | 'pcie', modelKey: '8b' | '70b' = '70b') {
  const c = MODELS[modelKey]
  const h = HARDWARE.a100
  const bw = link === 'nvlink' ? 450e9 : 32e9
  const lat = link === 'nvlink' ? 5e-6 : 15e-6
  const wPer = weightBytes(c) / tp
  const kvPer = kvBytesPerToken(c) / tp
  const comp = (batch * 2 * c.params) / tp / (h.flops * DEFAULT_EFF.compute)
  const mem = (wPer + batch * 1024 * kvPer) / (h.memBW * DEFAULT_EFF.memory)
  const comm =
    tp > 1
      ? 2 * c.layers * ((2 * (tp - 1)) / tp * (batch * c.hiddenDim * 2) / bw + lat)
      : 0
  return {
    computeMs: comp * 1e3,
    memMs: mem * 1e3,
    commMs: comm * 1e3,
    totalMs: (Math.max(comp, mem) + comm + DEFAULT_EFF.overhead) * 1e3,
    fits: wPer < h.memBytes * 0.9,
  }
}

export function pipelineBubble(stages: number, microbatches: number): number {
  if (stages <= 1 || microbatches <= 0) return 0
  return (stages - 1) / (microbatches + stages - 1)
}

// Ch 09: Fleet router & autoscaler
export interface FleetReplica {
  id: number
  running: number
  tokens: number
  warmPrefixes: Set<number>
}

export function autoscalerTrace(headroom: number, cooldown: number, streakReq: number) {
  const trace = [8, 9, 10, 26, 28, 12, 30, 11, 29, 14, 10, 9, 8, 35, 38, 40, 34, 15, 11, 10, 9, 25, 27, 10, 9, 8, 8, 8, 8, 8]
  const cap = 5
  const cold = 3
  let ready = 2
  let pending: number[] = []
  let lastDir = 0
  let lastChg = -99
  let lastDown = -99
  let low = 0
  let flaps = 0
  let breaches = 0
  let gpuMins = 0
  const points: { min: number; rps: number; capRps: number; ready: number; pending: number }[] = []
  trace.forEach((rps, m) => {
    const stay: number[] = []
    for (const at of pending) {
      if (at <= m) ready++
      else stay.push(at)
    }
    pending = stay
    if (rps > ready * cap) breaches++
    gpuMins += ready + pending.length
    points.push({ min: m, rps, capRps: ready * cap, ready, pending: pending.length })
    const desired = Math.min(14, Math.max(2, Math.ceil(rps / (cap * headroom))))
    const inflight = ready + pending.length
    if (desired > inflight) {
      low = 0
      for (let i = 0; i < desired - inflight; i++) pending.push(m + cold)
      if (lastDir === -1 && m - lastChg <= 5) flaps++
      lastDir = 1
      lastChg = m
    } else if (desired < ready) {
      low++
      if (low >= streakReq && m - lastDown >= cooldown) {
        ready = desired
        low = 0
        if (lastDir === 1 && m - lastChg <= 5) flaps++
        lastDir = -1
        lastChg = m
        lastDown = m
      }
    } else low = 0
  })
  return { points, flaps, breaches, gpuMins }
}

// Ch 10: Goodput & burn rate
export function burnRate(errRate: number, sloTarget: number): number {
  const b = 1 - sloTarget
  return b <= 0 ? (errRate > 0 ? 999 : 0) : errRate / b
}

export interface IncidentScenario {
  id: string
  name: string
  tokPerSec: number
  ttftP99Ms: number
  itlP99Ms: number
  kvUtilPct: number
  preemptPerMin: number
  rate429Pct: number
  evalPassPct: number
  diagnosis: string
  fix: string
}

export const INCIDENTS: IncidentScenario[] = [
  {
    id: 'healthy',
    name: 'Healthy Baseline',
    tokPerSec: 1520,
    ttftP99Ms: 380,
    itlP99Ms: 42,
    kvUtilPct: 62,
    preemptPerMin: 0.2,
    rate429Pct: 0.4,
    evalPassPct: 92.0,
    diagnosis: 'All latency, memory, admission, and quality signals are inside SLO.',
    fix: 'No action needed. Keep burning synthetic golden evals hourly.',
  },
  {
    id: 'kv-storm',
    name: 'KV Exhaustion / Preemption Storm',
    tokPerSec: 940,
    ttftP99Ms: 6200,
    itlP99Ms: 95,
    kvUtilPct: 96,
    preemptPerMin: 48,
    rate429Pct: 4.5,
    evalPassPct: 92.0,
    diagnosis: 'KV pool saturated; scheduler repeatedly evicts & recomputes running sequences (livelock).',
    fix: 'Raise KV watermark, lower max_num_seqs, enable FP8 KV cache or add replicas.',
  },
  {
    id: 'itl-stall',
    name: 'Long-Prompt ITL Stall',
    tokPerSec: 1120,
    ttftP99Ms: 4100,
    itlP99Ms: 736,
    kvUtilPct: 68,
    preemptPerMin: 0.5,
    rate429Pct: 1.0,
    evalPassPct: 92.0,
    diagnosis: 'Prefill-priority scheduling lets huge prompts monopolize full GPU steps, stalling all decoders.',
    fix: 'Enable chunked prefill (max_num_batched_tokens=512) or disaggregate P/D pools.',
  },
  {
    id: 'retry-storm',
    name: '429 Retry Storm',
    tokPerSec: 1680,
    ttftP99Ms: 9800,
    itlP99Ms: 68,
    kvUtilPct: 81,
    preemptPerMin: 3.1,
    rate429Pct: 47.2,
    evalPassPct: 91.5,
    diagnosis: 'Clients retry immediately on 429 without backoff/jitter, multiplying offered load.',
    fix: 'Enforce Retry-After, exponential backoff + full jitter, circuit breaker, and deadline shedding.',
  },
  {
    id: 'silent-drift',
    name: 'Silent Quantization Drift',
    tokPerSec: 2890,
    ttftP99Ms: 190,
    itlP99Ms: 24,
    kvUtilPct: 41,
    preemptPerMin: 0,
    rate429Pct: 0,
    evalPassPct: 61.0,
    diagnosis: 'Every infra dashboard looks GREEN (faster & cheaper!), but bad INT4/template ruined model quality.',
    fix: 'Automatic canary rollback triggered by golden eval pass-rate floor & logit KL divergence gate.',
  },
]

// Ch 13: Interview capacity calculator
export interface CapacityInput {
  modelKey: '8b' | '70b' | '405b'
  gpuKey: 'a100' | 'h100'
  weightBytesPerParam: number
  kvBytesElem: number
  peakRPS: number
  avgPrompt: number
  avgOut: number
  prefixHitPct: number
  headroom: number
}

export function calcCapacity(inp: CapacityInput) {
  const base = MODELS[inp.modelKey]
  const c = { ...base, bytesPerParam: inp.weightBytesPerParam, bytesPerKV: inp.kvBytesElem }
  const h = HARDWARE[inp.gpuKey]
  const wGB = weightBytes(c) / 1e9
  const tpMin = Math.max(1, Math.pow(2, Math.ceil(Math.log2(Math.max(1, wGB / (0.8 * (h.memBytes / 1e9)))))))
  const kvPerTok = kvBytesPerToken(c)
  const kvPerReqMB = ((inp.avgPrompt + inp.avgOut) * kvPerTok) / (1024 * 1024)
  const kvPerNodeBytes = Math.max(0, h.memBytes * 0.9 * tpMin - weightBytes(c))
  const kvCapPerNode = kvPerTok > 0 ? Math.floor(kvPerNodeBytes / kvPerTok) : 0
  const effPrompt = inp.avgPrompt * (1 - inp.prefixHitPct / 100)
  const prefillTokPerSec = inp.peakRPS * effPrompt
  const decodeTokPerSec = inp.peakRPS * inp.avgOut
  // Per-GPU approximate effective rates (accounting for TP efficiency)
  const prefillCapPerGPU = (h.flops * DEFAULT_EFF.compute) / (2 * c.params)
  const decodeCapPerGPU = ((h.memBW * DEFAULT_EFF.memory) / Math.max(1, weightBytes(c))) * 45 // batch ~64 amortisation heuristic
  const rawPGPUs = prefillTokPerSec / prefillCapPerGPU
  const rawDGPUs = decodeTokPerSec / decodeCapPerGPU
  const pNodes = Math.ceil((rawPGPUs * inp.headroom) / tpMin)
  const dNodes = Math.ceil((rawDGPUs * inp.headroom) / tpMin)
  const totalGPUs = Math.max(tpMin, (pNodes + dNodes) * tpMin)
  const monthlyOutToks = decodeTokPerSec * 3600 * 24 * 30 * 0.45 // 45% avg-to-peak
  const monthlyUSD = totalGPUs * h.hourlyUSD * 24 * 30
  const usdPer1M = monthlyOutToks > 0 ? (monthlyUSD / monthlyOutToks) * 1e6 : 0
  return {
    tpMin,
    wGB,
    kvPerTokKiB: kvPerTok / 1024,
    kvPerReqMB,
    maxConcPerNode: Math.max(1, Math.floor(kvCapPerNode / Math.max(1, inp.avgPrompt + inp.avgOut))),
    prefillTokPerSec,
    decodeTokPerSec,
    pGPUs: pNodes * tpMin,
    dGPUs: dNodes * tpMin,
    totalGPUs,
    usdPer1M,
  }
}
