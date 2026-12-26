import { useMemo, useState } from 'react'
import { Controls, Segmented, Slider, Stat, StatRow, Widget, fmt, series } from '@kit'
import { HARDWARE, MODELS, kvBytesPerToken, toyOps, weightBytes } from '../../../sim/models'

export function KVCacheExplorer() {
  const [modelKey, setModelKey] = useState<'8b' | '70b'>('8b')
  const [attnMode, setAttnMode] = useState<'mha' | 'gqa' | 'mqa'>('gqa')
  const [kvBytes, setKvBytes] = useState<number>(2)
  const [ctx, setCtx] = useState<number>(8192)
  const [users, setUsers] = useState<number>(32)

  const reset = () => {
    setModelKey('8b')
    setAttnMode('gqa')
    setKvBytes(2)
    setCtx(8192)
    setUsers(32)
  }

  const info = useMemo(() => {
    const base = MODELS[modelKey]
    const kvHeads = attnMode === 'mqa' ? 1 : attnMode === 'gqa' ? base.kvHeads : base.qHeads
    const c = { ...base, kvHeads, bytesPerKV: kvBytes }
    const perTok = kvBytesPerToken(c)
    const perSeq = perTok * ctx
    const totalKV = perSeq * users
    const wBytes = weightBytes(c)
    const hbm = HARDWARE.a100.memBytes
    const reserve = hbm * 0.1
    const availKV = Math.max(0, hbm - wBytes - reserve)
    const maxUsers = perSeq > 0 ? Math.floor(availKV / perSeq) : 0
    const curve = [8, 32, 64, 128, 192, 256, 384, 512].map((g) => ({ g, ...toyOps(8, g) }))
    return { c, perTok, perSeq, totalKV, wBytes, hbm, reserve, maxUsers, curve, fits: wBytes + totalKV + reserve <= hbm }
  }, [modelKey, attnMode, kvBytes, ctx, users])

  const W = 420
  const H = 195
  const pad = { l: 48, r: 16, t: 16, b: 30 }
  const maxOps = Math.max(...info.curve.map((p) => p.naive))
  const sx = (i: number) => pad.l + (i / (info.curve.length - 1)) * (W - pad.l - pad.r)
  const sy = (v: number) => H - pad.b - (v / maxOps) * (H - pad.t - pad.b)
  const naivePath = info.curve.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(i).toFixed(1)},${sy(p.naive).toFixed(1)}`).join(' ')
  const cachedPath = info.curve.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(i).toFixed(1)},${sy(p.cached).toFixed(1)}`).join(' ')

  const barTotal = Math.max(info.hbm, info.wBytes + info.totalKV + info.reserve)
  const pctW = (info.wBytes / barTotal) * 100
  const pctR = (info.reserve / barTotal) * 100
  const pctK = (info.totalKV / barTotal) * 100

  return (
    <Widget
      title="KV Cache Memory & Compute Growth Explorer"
      onReset={reset}
      caption="Left: multiply-add counts in the toy 1-layer model (cached O(n) vs naive O(n²)). Right: A100-80GB HBM budget split between fixed weights, 10% workspace reserve, and KV cache."
    >
      <Controls>
        <Segmented
          label="Model"
          value={modelKey}
          onChange={setModelKey}
          options={[
            { value: '8b', label: 'Llama-8B' },
            { value: '70b', label: 'Llama-70B' },
          ]}
        />
        <Segmented
          label="Attention heads"
          value={attnMode}
          onChange={setAttnMode}
          options={[
            { value: 'mha', label: 'MHA (full)' },
            { value: 'gqa', label: 'GQA (8 KV)' },
            { value: 'mqa', label: 'MQA (1 KV)' },
          ]}
        />
        <Segmented
          label="KV dtype"
          value={kvBytes}
          onChange={setKvBytes}
          options={[
            { value: 2, label: 'FP16 (2 B)' },
            { value: 1, label: 'FP8 (1 B)' },
          ]}
        />
      </Controls>
      <Controls>
        <Slider label="Context length" value={ctx} onChange={setCtx} min={512} max={32768} step={512} log format={(v) => `${Math.round(v)} tok`} />
        <Slider label="Concurrent users" value={users} onChange={setUsers} min={1} max={128} format={(v) => `${Math.round(v)}`} />
      </Controls>

      <StatRow>
        <Stat label="KV / token" value={fmt.bytes(info.perTok)} tone="accent" />
        <Stat label="KV / user" value={fmt.bytes(info.perSeq)} />
        <Stat label="Total KV" value={fmt.bytes(info.totalKV)} tone={info.fits ? 'good' : 'bad'} />
        <Stat label="Max users (80GB)" value={fmt.int(info.maxUsers)} tone={info.maxUsers > 0 ? 'good' : 'bad'} />
        <Stat label="Ops saved @256" value={`${info.curve[5].ratio.toFixed(0)}×`} tone="accent" hint="vs naive recompute" />
      </StatRow>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-line bg-sunk/50 p-2">
          <div className="mb-1 px-2 text-[11px] font-semibold text-muted">Toy model ops: Naive O(n²) vs Cached O(n)</div>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
            <path d={naivePath} fill="none" stroke="var(--bad)" strokeWidth="2.4" />
            <path d={cachedPath} fill="none" stroke={series[2]} strokeWidth="2.4" />
            {info.curve.map((p, i) => (
              <text key={p.g} x={sx(i)} y={H - pad.b + 14} textAnchor="middle" fontSize="9" fill="var(--muted)">
                {p.g}
              </text>
            ))}
            {[0, 0.5, 1].map((f) => (
              <text key={f} x={pad.l - 6} y={sy(f * maxOps) + 3} textAnchor="end" fontSize="9" fill="var(--muted)">
                {(f * maxOps / 1e6).toFixed(0)}M
              </text>
            ))}
            <text x={W - 22} y={pad.t + 12} textAnchor="end" fontSize="9.5" fill="var(--bad)">Naive O(n²)</text>
            <text x={W - 22} y={H - pad.b - 10} textAnchor="end" fontSize="9.5" fill="var(--good)">Cached O(n)</text>
          </svg>
        </div>

        <div className="flex flex-col justify-center gap-3 rounded-lg border border-line bg-sunk/50 p-4">
          <div className="text-[11px] font-semibold text-muted">
            HBM Budget vs 80 GB A100 ({info.fits ? 'fits' : 'exceeds 80 GB — need TP/quant'})
          </div>
          <div className="relative h-10 w-full overflow-hidden rounded-lg border border-line bg-card">
            <div className="flex h-full w-full">
              <div style={{ width: `${pctW}%`, background: series[1] }} className="h-full" title="Weights" />
              <div style={{ width: `${pctR}%`, background: 'var(--muted)' }} className="h-full opacity-40" title="Workspace" />
              <div style={{ width: `${pctK}%`, background: info.fits ? series[0] : 'var(--bad)' }} className="h-full" title="KV Cache" />
            </div>
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-warn"
              style={{ left: `${(info.hbm / barTotal) * 100}%` }}
              title="80 GB GPU Limit"
            />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
            <span><b style={{ color: series[1] }}>■</b> Weights: {fmt.bytes(info.wBytes)}</span>
            <span><b className="text-muted">■</b> Reserve: {fmt.bytes(info.reserve)}</span>
            <span><b style={{ color: info.fits ? series[0] : 'var(--bad)' }}>■</b> KV: {fmt.bytes(info.totalKV)}</span>
            <span><b className="text-warn">|</b> 80 GB limit</span>
          </div>
        </div>
      </div>
    </Widget>
  )
}
