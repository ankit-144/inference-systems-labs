import { useMemo, useState } from 'react'
import { Controls, Segmented, Slider, Stat, StatRow, Widget, series } from '@kit'
import { cudaGraphComparison, loraAdapterMiB } from '../../../sim/sglangPrereqs'

export function CudaGraphLoRAExplorer() {
  const [tab, setTab] = useState<'graph' | 'lora'>('graph')
  const [batch, setBatch] = useState<number>(8)
  const [layers, setLayers] = useState<number>(32)
  const [launchUs, setLaunchUs] = useState<number>(15)

  const [modelKey, setModelKey] = useState<'8b' | '70b'>('8b')
  const [rank, setRank] = useState<number>(16)
  const [mods, setMods] = useState<number>(4)
  const [adapters, setAdapters] = useState<number>(16)

  const g = useMemo(() => cudaGraphComparison(batch, layers, launchUs, layers >= 64 ? '70b' : '8b'), [batch, layers, launchUs])
  const perAdapterMiB = useMemo(() => loraAdapterMiB(modelKey, rank, mods), [modelKey, rank, mods])
  const totalAdapterGiB = (perAdapterMiB * adapters) / 1024
  const baseGiB = modelKey === '8b' ? 16 : 140
  const maxBar = Math.max(g.eagerTotalMs, g.graphTotalMs, 1)

  return (
    <Widget
      title="CUDA Graph Replay vs Eager Launch & Multi-LoRA Memory"
      onReset={() => {
        setBatch(8)
        setLayers(32)
        setLaunchUs(15)
        setModelKey('8b')
        setRank(16)
        setMods(4)
        setAdapters(16)
      }}
      caption="Illustrative estimates showing why SGLang’s DecodeCudaGraphRunner captures static batch buckets (eliminating hundreds of Python kernel launches per step) and why dozens of LoRA adapters fit in < 1 GiB."
    >
      <Controls>
        <Segmented
          label="Topic"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'graph', label: 'CUDA Graph vs Eager' },
            { value: 'lora', label: 'Multi-LoRA Sizing' },
          ]}
        />
      </Controls>

      {tab === 'graph' ? (
        <>
          <Controls>
            <Slider label="Decode batch size" value={batch} onChange={setBatch} min={1} max={128} log format={(v) => `${Math.round(v)}`} />
            <Segmented label="Layers" value={layers} onChange={setLayers} options={[{ value: 32, label: '32 (8B)' }, { value: 80, label: '80 (70B slice)' }]} />
            <Slider label="CPU launch / kernel" value={launchUs} onChange={setLaunchUs} min={5} max={25} format={(v) => `${v} µs`} />
          </Controls>
          <StatRow>
            <Stat label="Kernels / step" value={`${g.totalKernels}`} tone="accent" />
            <Stat label="Eager launch tax" value={`${g.eagerLaunchMs.toFixed(2)} ms`} tone="bad" />
            <Stat label="Graph replay launch" value="0.025 ms" tone="good" hint="1 launch" />
            <Stat label="Step speedup" value={`${g.speedup.toFixed(2)}×`} tone="good" />
          </StatRow>
          <div className="flex flex-col gap-3 rounded-lg border border-line bg-sunk/60 p-4">
            {[
              { name: 'Eager Python launch', gpu: g.gpuMs, launch: g.eagerLaunchMs, total: g.eagerTotalMs },
              { name: 'CUDA Graph replay', gpu: g.gpuMs, launch: g.graphLaunchMs, total: g.graphTotalMs },
            ].map((row) => (
              <div key={row.name}>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="font-semibold">{row.name}</span>
                  <span className="font-mono text-muted">{row.total.toFixed(2)} ms ({row.launch.toFixed(2)} ms CPU launch)</span>
                </div>
                <div className="flex h-6 w-full overflow-hidden rounded bg-card">
                  <div style={{ width: `${(row.gpu / maxBar) * 100}%`, background: series[0] }} className="h-full" />
                  <div style={{ width: `${(row.launch / maxBar) * 100}%`, background: 'var(--bad)' }} className="h-full" />
                </div>
              </div>
            ))}
            <div className="flex gap-4 text-[11px] text-muted">
              <span><b style={{ color: series[0] }}>■</b> GPU HBM/Compute</span>
              <span><b className="text-bad">■</b> CPU kernel-launch overhead</span>
            </div>
          </div>
        </>
      ) : (
        <>
          <Controls>
            <Segmented label="Base model" value={modelKey} onChange={setModelKey} options={[{ value: '8b', label: '8B (16 GB FP16)' }, { value: '70b', label: '70B (140 GB FP16)' }]} />
            <Segmented label="Rank r" value={rank} onChange={setRank} options={[8, 16, 32, 64].map((v) => ({ value: v, label: `r=${v}` }))} />
            <Segmented label="Target modules" value={mods} onChange={setMods} options={[{ value: 4, label: '4 (QKV+O)' }, { value: 7, label: '7 (+MLP)' }]} />
            <Slider label="Loaded adapters" value={adapters} onChange={setAdapters} min={1} max={64} format={(v) => `${v}`} />
          </Controls>
          <StatRow>
            <Stat label="Per adapter (FP16)" value={`${perAdapterMiB.toFixed(1)} MiB`} tone="accent" />
            <Stat label={`All ${adapters} adapters`} value={`${totalAdapterGiB.toFixed(2)} GiB`} tone="good" />
            <Stat label="Base model weights" value={`${baseGiB} GiB`} />
            <Stat label="Adapter % of base" value={`${((100 * totalAdapterGiB) / baseGiB).toFixed(2)}%`} tone="good" />
          </StatRow>
          <div className="rounded-lg border border-line bg-sunk/60 p-3 text-xs text-muted">
            Formula: <code className="text-accent">2 (A+B) × rank × hiddenDim × modules × layers × 2 bytes</code>. Notice why serving{' '}
            <b className="text-fg">{adapters}</b> separate full fine-tunes would take <b className="text-bad">{(adapters * baseGiB).toLocaleString()} GiB</b>, whereas {adapters} LoRAs on one pinned base take only{' '}
            <b className="text-good">{totalAdapterGiB.toFixed(2)} GiB</b> extra!
          </div>
        </>
      )}
    </Widget>
  )
}
