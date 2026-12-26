import { useState } from 'react'
import { Controls, Segmented, Toggle, Widget, series } from '@kit'

const TRITON_PARTS = [
  {
    id: 'jit',
    label: '@triton.jit',
    code: '@triton.jit\ndef add_kernel(x_ptr, y_ptr, out_ptr, n_elements, BLOCK: tl.constexpr):',
    explain: 'Compiles this Python-like function into GPU PTX/cubin bytecode. BLOCK is a compile-time constant tile size (e.g. 256).',
  },
  {
    id: 'pid',
    label: 'tl.program_id(0)',
    code: '    pid = tl.program_id(axis=0)\n    offsets = pid * BLOCK + tl.arange(0, BLOCK)',
    explain: 'Like a Go worker index across the GPU grid! If n=100,000 and BLOCK=256, Triton launches ceil(100000/256)=391 parallel programs.',
  },
  {
    id: 'mask',
    label: 'mask = offsets < n',
    code: '    mask = offsets < n_elements\n    x = tl.load(x_ptr + offsets, mask=mask)\n    y = tl.load(y_ptr + offsets, mask=mask)',
    explain: 'Bounds check protecting the last partial tile from reading past the tensor end. Loads contiguous slices from HBM into fast SRAM.',
  },
  {
    id: 'store',
    label: 'tl.store(...)',
    code: '    out = x + y   # executes inside registers / SRAM\n    tl.store(out_ptr + offsets, out, mask=mask)',
    explain: 'Compute happens on-chip; result writes back to HBM once. Real SGLang kernels (e.g. kpool_fp8_index.py) fuse many ops to avoid extra HBM round-trips.',
  },
]

export function StackRuntimeVisualizer() {
  const [tab, setTab] = useState<'overlap' | 'triton'>('overlap')
  const [overlap, setOverlap] = useState<boolean>(true)
  const [syncBug, setSyncBug] = useState<boolean>(false)
  const [partId, setPartId] = useState<string>('pid')

  const activePart = TRITON_PARTS.find((p) => p.id === partId) ?? TRITON_PARTS[0]

  // Build simplified timeline segments (each step = [cpuStart, cpuDur, gpuStart, gpuDur])
  const steps = [0, 1, 2, 3].map((i) => {
    const cpuDur = syncBug ? 38 : 16
    const gpuDur = 40
    if (overlap && !syncBug) {
      return { i, cpuStart: i * gpuDur, cpuDur, gpuStart: 16 + i * gpuDur, gpuDur }
    }
    const base = i * (cpuDur + gpuDur)
    return { i, cpuStart: base, cpuDur, gpuStart: base + cpuDur, gpuDur }
  })
  const totalEnd = Math.max(...steps.map((s) => s.gpuStart + s.gpuDur))
  const gpuBusy = steps.reduce((a, s) => a + s.gpuDur, 0)
  const gpuUtil = Math.round((100 * gpuBusy) / totalEnd)

  return (
    <Widget
      title="SGLang Runtime Mechanics: Overlap vs .item() Stall & Triton Anatomy"
      onReset={() => {
        setOverlap(true)
        setSyncBug(false)
        setPartId('pid')
      }}
      caption="Top mode illustrates why Scheduler.event_loop_overlap hides Python CPU work behind GPU execution — and how a single tensor.item() sync forces a full CPU↔GPU stall!"
    >
      <Controls>
        <Segmented
          label="View"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'overlap', label: 'Overlap & .item() Stall' },
            { value: 'triton', label: 'Read-Only Triton Kernel' },
          ]}
        />
      </Controls>

      {tab === 'overlap' ? (
        <>
          <Controls>
            <Toggle label="Enable event_loop_overlap" checked={overlap} onChange={setOverlap} />
            <Toggle label="Inject tensor.item() sync bug!" checked={syncBug} onChange={setSyncBug} />
          </Controls>
          <div className="rounded-lg border border-line bg-sunk/60 p-4">
            <div className="mb-3 flex justify-between font-mono text-xs">
              <span>GPU stream busy: <b className={gpuUtil >= 85 ? 'text-good' : 'text-bad'}>{gpuUtil}%</b></span>
              <span className="text-muted">4 decode steps · total {totalEnd} ms</span>
            </div>
            <div className="flex flex-col gap-3">
              <div>
                <div className="mb-1 text-[10.5px] font-mono text-muted">CPU (Scheduler + ZMQ IPC)</div>
                <div className="relative h-7 w-full rounded bg-card">
                  {steps.map((s) => (
                    <div
                      key={s.i}
                      className="absolute top-1 bottom-1 rounded text-center font-mono text-[9px] leading-5 font-bold text-[#05080f]"
                      style={{
                        left: `${(s.cpuStart / totalEnd) * 100}%`,
                        width: `${(s.cpuDur / totalEnd) * 100}%`,
                        background: syncBug ? 'var(--bad)' : series[1],
                      }}
                    >
                      S{s.i}
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1 text-[10.5px] font-mono text-muted">GPU (CUDA stream execution)</div>
                <div className="relative h-7 w-full rounded bg-card">
                  {steps.map((s) => (
                    <div
                      key={s.i}
                      className="absolute top-1 bottom-1 rounded text-center font-mono text-[9px] leading-5 font-bold text-[#05080f]"
                      style={{
                        left: `${(s.gpuStart / totalEnd) * 100}%`,
                        width: `${(s.gpuDur / totalEnd) * 100}%`,
                        background: series[0],
                      }}
                    >
                      G{s.i}
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-3 text-xs text-muted">
              {syncBug
                ? 'Sync bug active: calling .item() or .cpu() blocks the CPU until the GPU finishes, killing overlap and dropping GPU utilization sharply!'
                : overlap
                  ? 'Healthy overlap: CPU plans step S(i+1) while GPU executes G(i), keeping the CUDA stream fed back-to-back.'
                  : 'No overlap (--disable-overlap-schedule): every step pays CPU scheduling + GPU execution serially.'}
            </div>
          </div>
        </>
      ) : (
        <>
          <Controls>
            <Segmented
              label="Inspect section"
              value={partId}
              onChange={setPartId}
              options={TRITON_PARTS.map((p) => ({ value: p.id, label: p.label }))}
            />
          </Controls>
          <div className="flex flex-col gap-1.5 rounded-lg border border-line bg-[#060911] p-3 font-mono text-xs">
            {TRITON_PARTS.map((p) => (
              <pre
                key={p.id}
                onClick={() => setPartId(p.id)}
                className={`cursor-pointer overflow-x-auto rounded px-2 py-1.5 transition ${
                  p.id === partId
                    ? 'border border-accent/60 bg-accent/15 text-accent'
                    : 'text-muted/80 hover:bg-card/50'
                }`}
              >
                {p.code}
              </pre>
            ))}
          </div>
          <div className="rounded-lg border border-accent/30 bg-accent/5 p-3 text-xs leading-relaxed">
            <b className="font-mono text-accent">{activePart.label}</b> — {activePart.explain}
          </div>
        </>
      )}
    </Widget>
  )
}
