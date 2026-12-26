import { useMemo, useState } from 'react'
import { Controls, Segmented, Slider, Stat, StatRow, Widget, series } from '@kit'
import { pipelineBubble, tpStep } from '../../../sim/advanced'

export function QuantParallelExplorer() {
  const [mode, setMode] = useState<'tp' | 'pp'>('tp')
  const [tp, setTp] = useState<number>(8)
  const [batch, setBatch] = useState<number>(32)
  const [link, setLink] = useState<'nvlink' | 'pcie'>('nvlink')
  const [stages, setStages] = useState<number>(4)
  const [microbatches, setMicrobatches] = useState<number>(16)

  const tpData = useMemo(() => {
    const cur = tpStep(tp, batch, link, '70b')
    const nv = tpStep(tp, batch, 'nvlink', '70b')
    const pc = tpStep(tp, batch, 'pcie', '70b')
    return { cur, nv, pc }
  }, [tp, batch, link])

  const bubble = pipelineBubble(stages, microbatches)
  const totalCols = stages + microbatches - 1

  return (
    <Widget
      title="Parallelism Explorer: TP All-Reduce Cost (NVLink vs PCIe) & PP Bubbles"
      onReset={() => {
        setMode('tp')
        setTp(8)
        setBatch(32)
        setLink('nvlink')
        setStages(4)
        setMicrobatches(16)
      }}
      caption="TP models Llama-70B FP16 across A100-80GB with 2 ring all-reduces per layer (80 layers). PP plots the classic fill/drain schedule where bubble = (p-1)/(m+p-1)."
    >
      <Controls>
        <Segmented
          label="Parallelism mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'tp', label: 'Tensor Parallel (TP)' },
            { value: 'pp', label: 'Pipeline Parallel (PP)' },
          ]}
        />
      </Controls>

      {mode === 'tp' ? (
        <>
          <Controls>
            <Segmented label="TP degree" value={tp} onChange={setTp} options={[1, 2, 4, 8].map((v) => ({ value: v, label: `TP=${v}` }))} />
            <Segmented
              label="Interconnect"
              value={link}
              onChange={setLink}
              options={[
                { value: 'nvlink', label: 'NVLink-class' },
                { value: 'pcie', label: 'PCIe Gen4 x16' },
              ]}
            />
            <Slider label="Batch size" value={batch} onChange={setBatch} min={1} max={128} log format={(v) => `${Math.round(v)}`} />
          </Controls>
          <StatRow>
            <Stat label="Fits / 80GB GPU" value={tpData.cur.fits ? 'Yes' : 'OOM'} tone={tpData.cur.fits ? 'good' : 'bad'} hint={`${(140 / tp).toFixed(1)} GB weights`} />
            <Stat label="HBM + Compute" value={`${Math.max(tpData.cur.memMs, tpData.cur.computeMs).toFixed(2)} ms`} />
            <Stat label="All-Reduce Comm" value={`${tpData.cur.commMs.toFixed(2)} ms`} tone={tpData.cur.commMs > tpData.cur.memMs * 0.5 ? 'bad' : 'good'} />
            <Stat label="Total step" value={`${tpData.cur.totalMs.toFixed(2)} ms`} tone="accent" />
          </StatRow>
          <div className="flex flex-col gap-3 rounded-lg border border-line bg-sunk/50 p-4">
            {[
              { name: 'NVLink-class (450 GB/s)', r: tpData.nv },
              { name: 'PCIe Gen4 x16 (32 GB/s)', r: tpData.pc },
            ].map((row) => {
              const maxT = Math.max(tpData.pc.totalMs, tpData.nv.totalMs, 1)
              const wMem = (Math.max(row.r.memMs, row.r.computeMs) / maxT) * 100
              const wCom = (row.r.commMs / maxT) * 100
              return (
                <div key={row.name}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-semibold">{row.name}</span>
                    <span className="font-mono text-muted">{row.r.totalMs.toFixed(2)} ms ({row.r.commMs.toFixed(2)} ms comm)</span>
                  </div>
                  <div className="flex h-6 w-full overflow-hidden rounded bg-card">
                    <div style={{ width: `${wMem}%`, background: series[0] }} className="h-full" title="Compute/HBM" />
                    <div style={{ width: `${wCom}%`, background: 'var(--bad)' }} className="h-full" title="All-reduce comm" />
                  </div>
                </div>
              )
            })}
            <div className="flex gap-4 text-[11px] text-muted">
              <span><b style={{ color: series[0] }}>■</b> max(HBM read, Compute)</span>
              <span><b className="text-bad">■</b> 160 × ring all-reduce</span>
            </div>
          </div>
        </>
      ) : (
        <>
          <Controls>
            <Segmented label="Pipeline stages (p)" value={stages} onChange={setStages} options={[2, 4, 8].map((v) => ({ value: v, label: `p=${v}` }))} />
            <Slider label="Microbatches (m)" value={microbatches} onChange={setMicrobatches} min={2} max={32} format={(v) => `${v}`} />
          </Controls>
          <StatRow>
            <Stat label="Bubble fraction" value={`${(bubble * 100).toFixed(1)}%`} tone={bubble > 0.25 ? 'bad' : bubble > 0.12 ? 'warn' : 'good'} hint="(p-1)/(m+p-1)" />
            <Stat label="Utilization" value={`${((1 - bubble) * 100).toFixed(1)}%`} tone="good" />
            <Stat label="GPipe peak act." value={`${microbatches} MB`} />
            <Stat label="1F1B peak act." value={`${Math.min(stages, microbatches)} MB`} tone="accent" />
          </StatRow>
          <div className="overflow-x-auto rounded-lg border border-line bg-sunk/50 p-3">
            <div className="mb-2 text-[11px] text-muted">Schedule diagram (empty cells = idle pipeline bubble)</div>
            <div className="flex flex-col gap-1">
              {Array.from({ length: stages }, (_, s) => (
                <div key={s} className="flex items-center gap-1">
                  <span className="w-8 font-mono text-[10px] text-muted">P{s}</span>
                  <div className="flex flex-1 gap-0.5">
                    {Array.from({ length: totalCols }, (_, t) => {
                      const mb = t - s
                      const busy = mb >= 0 && mb < microbatches
                      return (
                        <div
                          key={t}
                          className="h-5 min-w-2 flex-1 rounded-[2px] text-center font-mono text-[8.5px] leading-5 font-bold text-[#05080f]"
                          style={{ background: busy ? series[mb % 6] : 'var(--line)', opacity: busy ? 0.9 : 0.25 }}
                        >
                          {busy && totalCols <= 22 ? `m${mb}` : ''}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </Widget>
  )
}
