// Pure math helpers for the SGLang prerequisite interactive widgets (Pages 19–21).

export interface AttnVariantResult {
  id: 'mha' | 'gqa' | 'mqa' | 'mla'
  label: string
  bytesPerToken: number
  kibPerToken: number
  gibPerSeq: number
  maxConcurrent: number
}

/**
 * Compares KV cache footprint across MHA, GQA, MQA, and DeepSeek-style MLA.
 * Standard attention stores 2 (K,V) * layers * kvHeads * headDim * kvBytes.
 * MLA caches a compressed latent vector (d_c + d_rope = 512 + 64 = 576) per layer instead of full K/V heads.
 */
export function compareAttnKV(
  layers: number,
  ctxLen: number,
  kvBytes: number,
  hbmGB: number,
  weightGB = 16,
  headDim = 128,
): AttnVariantResult[] {
  const usableBytes = Math.max(0, (hbmGB * 0.9 - weightGB) * 1e9)
  const calc = (id: AttnVariantResult['id'], label: string, elemsPerLayer: number): AttnVariantResult => {
    const bpt = layers * elemsPerLayer * kvBytes
    const gibPerSeq = (bpt * ctxLen) / (1024 * 1024 * 1024)
    const maxConcurrent = bpt * ctxLen > 0 ? Math.floor(usableBytes / (bpt * ctxLen)) : 0
    return { id, label, bytesPerToken: bpt, kibPerToken: bpt / 1024, gibPerSeq, maxConcurrent }
  }
  return [
    calc('mha', 'MHA (32 KV heads)', 2 * 32 * headDim),
    calc('gqa', 'GQA (8 KV heads)', 2 * 8 * headDim),
    calc('mqa', 'MQA (1 KV head)', 2 * 1 * headDim),
    calc('mla', 'MLA (512+64 latent)', 576),
  ]
}

/**
 * Computes naive O(N^2) attention score matrix bytes for one layer vs FlashAttention SRAM tile size.
 */
export function naiveAttnMatrixGiB(seqLen: number, qHeads: number, bytesElem = 2): number {
  return (seqLen * seqLen * qHeads * bytesElem) / (1024 * 1024 * 1024)
}

/**
 * Estimates Eager vs CUDA Graph decode step latency (ms) separating GPU time from CPU launch overhead.
 */
export function cudaGraphComparison(batch: number, layers: number, launchUs: number, gpuModel: '8b' | '70b' = '8b') {
  const wBytes = gpuModel === '8b' ? 16e9 : 35e9 // 70B assumes W4A16 or TP=4 slice for single-GPU decode illustration
  const kvTok = gpuModel === '8b' ? 131072 : 81920
  const gpuMemMs = ((wBytes + batch * 1024 * kvTok) / (2.039e12 * 0.8)) * 1e3
  const kernelsPerLayer = 8
  const totalKernels = layers * kernelsPerLayer + 6
  const eagerLaunchMs = (totalKernels * launchUs) / 1e3
  const graphLaunchMs = 0.025 // single CUDA Graph replay launch (~25 us class)
  return {
    totalKernels,
    gpuMs: gpuMemMs,
    eagerLaunchMs,
    graphLaunchMs,
    eagerTotalMs: gpuMemMs + eagerLaunchMs,
    graphTotalMs: gpuMemMs + graphLaunchMs,
    speedup: (gpuMemMs + eagerLaunchMs) / Math.max(0.01, gpuMemMs + graphLaunchMs),
  }
}

/**
 * Computes LoRA adapter memory in MiB for fp16 weights:
 * 2 (A + B) * rank * hiddenDim * modulesPerLayer * layers * 2 bytes.
 */
export function loraAdapterMiB(model: '8b' | '70b', rank: number, modulesPerLayer: number): number {
  const d = model === '8b' ? 4096 : 8192
  const layers = model === '8b' ? 32 : 80
  return (2 * rank * d * modulesPerLayer * layers * 2) / (1024 * 1024)
}
