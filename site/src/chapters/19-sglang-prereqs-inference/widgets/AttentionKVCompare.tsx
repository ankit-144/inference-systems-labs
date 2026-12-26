import { useMemo, useState } from 'react'
import { Controls, Segmented, Slider, Stat, StatRow, Widget, series } from '@kit'
import { compareAttnKV, naiveAttnMatrixGiB } from '../../../sim/sglangPrereqs'

export function AttentionKVCompare() {
  const [layers, setLayers] = useState<number>(32)
  const [ctxLen, setCtxLen] = useState<number>(8192)
  const [kvBytes, setKvBytes] = useState<number>(2)
  const [hbmGB, setHbmGB] = useState<number>(80)

  const rows = useMemo(() => compareAttnKV(layers, ctxLen, kvBytes, hbmGB, layers >= 60 ? 35 : 16), [layers, ctxLen, kvBytes, hbmGB])
  const maxKib = Math.max(...rows.map((r) => r.kibPerToken), 1)
  const naiveGiB = naiveAttnMatrixGiB(ctxLen, 32, kvBytes)

  return (
    <Widget
      title="Attention Variants (MHA / GQA / MQA / MLA) & FlashAttention Memory"
      onReset={() => {
        setLayers(32)
        setCtxLen(8192)
        setKvBytes(2)
        setHbmGB(80)
      }}
      caption="MLA uses DeepSeek-style compressed latent caching (d_c + d_rope = 576 elems/layer; illustrative shape). FlashAttention tiles Q/K/V inside on-chip SRAM so the naive N×N score matrix never hits HBM."
    >
      <Controls>
        <Segmented
          label="Layers"
          value={layers}
          onChange={setLayers}
          options={[
            { value: 32, label: '32 (8B-class)' },
            { value: 60, label: '60 (V2/V3-class)' },
            { value: 80, label: '80 (70B-class)' },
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
        <Segmented
          label="HBM budget"
          value={hbmGB}
          onChange={setHbmGB}
          options={[
            { value: 80, label: '80 GB' },
            { value: 141, label: '141 GB' },
          ]}
        />
      </Controls>
      <Controls>
        <Slider label="Context length (N)" value={ctxLen} onChange={setCtxLen} min={1024} max={65536} step={1024} log format={(v) => `${Math.round(v)} tok`} />
      </Controls>

      <StatRow>
        <Stat label="GQA vs MHA savings" value="4.0×" tone="accent" hint="8 vs 32 KV heads" />
        <Stat label="MLA vs MHA savings" value={`${(rows[0].kibPerToken / Math.max(1e-6, rows[3].kibPerToken)).toFixed(1)}×`} tone="good" hint="latent cache" />
        <Stat label="Naive N×N score/layer" value={`${naiveGiB.toFixed(2)} GiB`} tone={naiveGiB > 4 ? 'bad' : 'warn'} hint="32 Q heads" />
        <Stat label="FlashAttention SRAM" value="O(1) HBM" tone="good" hint="tiled online softmax" />
      </StatRow>

      <div className="flex flex-col gap-3 rounded-lg border border-line bg-sunk/60 p-4">
        {rows.map((r, i) => {
          const pct = Math.max(2, (r.kibPerToken / maxKib) * 100)
          return (
            <div key={r.id}>
              <div className="mb-1 flex flex-wrap justify-between gap-2 text-xs">
                <span className="font-semibold text-fg">{r.label}</span>
                <span className="font-mono text-muted">
                  <b className="text-fg">{r.kibPerToken.toFixed(0)} KiB/tok</b> · {r.gibPerSeq.toFixed(2)} GiB/seq ·{' '}
                  <b className="text-good">{r.maxConcurrent.toLocaleString()} max seqs</b>
                </span>
              </div>
              <div className="h-4 w-full overflow-hidden rounded bg-card">
                <div className="h-full rounded transition-all" style={{ width: `${pct}%`, background: series[i] }} />
              </div>
            </div>
          )
        })}
      </div>
    </Widget>
  )
}
