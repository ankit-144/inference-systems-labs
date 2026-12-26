import { useMemo, useState } from 'react'
import { Controls, Segmented, Slider, Stat, StatRow, Widget, series } from '@kit'
import { simulateChunkedPrefill } from '../../../sim/engine'

export function ChunkedPrefillScheduler() {
  const [budget, setBudget] = useState<number>(512)
  const [promptLen, setPromptLen] = useState<number>(4096)
  const [decoders, setDecoders] = useState<number>(48)

  const data = useMemo(() => {
    const uncapped = simulateChunkedPrefill(decoders, promptLen, 0)
    const chunked = simulateChunkedPrefill(decoders, promptLen, budget)
    return { uncapped, chunked }
  }, [budget, promptLen, decoders])

  const W = 680
  const H = 200
  const pad = { l: 44, r: 16, t: 18, b: 30 }
  const cur = budget === 0 ? data.uncapped : data.chunked
  const maxToks = Math.max(...cur.steps.map((s) => s.decodeToks + s.prefillToks), 64)
  const maxMs = Math.max(...cur.steps.map((s) => s.itlMs), 20)
  const bw = Math.max(8, (W - pad.l - pad.r) / Math.max(1, cur.steps.length) - 4)
  const sx = (i: number) => pad.l + i * ((W - pad.l - pad.r) / Math.max(1, cur.steps.length))
  const syTok = (v: number) => H - pad.b - (v / maxToks) * (H - pad.t - pad.b)

  return (
    <Widget
      title="Chunked Prefill Scheduler (Sarathi-Serve Token Budget)"
      onReset={() => {
        setBudget(512)
        setPromptLen(4096)
        setDecoders(48)
      }}
      caption="Compare Uncapped (prefill monopolizes a full step, stalling all decoders!) against Chunked Prefill budgets where decodes always run first and prompt chunks piggyback on the leftover budget."
    >
      <Controls>
        <Segmented
          label="Token budget / step"
          value={budget}
          onChange={setBudget}
          options={[
            { value: 0, label: 'Uncapped (stall!)' },
            { value: 128, label: '128' },
            { value: 256, label: '256' },
            { value: 512, label: '512' },
            { value: 1024, label: '1024' },
            { value: 2048, label: '2048' },
          ]}
        />
        <Slider label="Arriving long prompt" value={promptLen} onChange={setPromptLen} min={1024} max={8192} step={512} format={(v) => `${v} tok`} />
        <Slider label="Active streaming decoders" value={decoders} onChange={setDecoders} min={8} max={64} format={(v) => `${v}`} />
      </Controls>

      <StatRow>
        <Stat label="Worst decoder ITL" value={`${cur.maxITL.toFixed(0)} ms`} tone={cur.maxITL > 120 ? 'bad' : cur.maxITL > 60 ? 'warn' : 'good'} hint={`uncapped: ${data.uncapped.maxITL.toFixed(0)} ms`} />
        <Stat label="Long prompt TTFT" value={`${cur.ttftMs.toFixed(0)} ms`} tone="accent" />
        <Stat label="Prefill steps" value={`${cur.totalPrefillSteps}`} />
        <Stat label="ITL reduction" value={`${(data.uncapped.maxITL / Math.max(1, cur.maxITL)).toFixed(1)}×`} tone="good" />
      </StatRow>

      <div className="rounded-lg border border-line bg-sunk/50 p-2">
        <div className="mb-1 flex justify-between px-2 text-[11px] text-muted">
          <span>Per-step token mix (stacked): <b style={{ color: series[0] }}>■ Decode</b> · <b style={{ color: series[1] }}>■ Prefill chunk</b></span>
          <span>Step ceiling: <b className="text-fg">{maxMs.toFixed(0)} ms</b></span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line x1={pad.l} x2={W - pad.r} y1={syTok(f * maxToks)} y2={syTok(f * maxToks)} stroke="var(--line)" strokeDasharray="2 3" />
              <text x={pad.l - 6} y={syTok(f * maxToks) + 3} textAnchor="end" fontSize="9" fill="var(--muted)">
                {Math.round(f * maxToks)}
              </text>
            </g>
          ))}
          {cur.steps.map((s, i) => {
            const x = sx(i) + 2
            const dH = (s.decodeToks / maxToks) * (H - pad.t - pad.b)
            const pH = (s.prefillToks / maxToks) * (H - pad.t - pad.b)
            const yD = H - pad.b - dH
            const yP = yD - pH
            return (
              <g key={s.step}>
                <rect x={x} y={yD} width={bw} height={Math.max(0, dH)} fill={series[0]} rx={2} />
                <rect x={x} y={yP} width={bw} height={Math.max(0, pH)} fill={s.decodeToks === 0 && s.prefillToks > 0 ? 'var(--bad)' : series[1]} rx={2} />
                {cur.steps.length <= 24 && (
                  <text x={x + bw / 2} y={H - pad.b + 12} textAnchor="middle" fontSize="8" fill="var(--muted)">
                    {s.step}
                  </text>
                )}
              </g>
            )
          })}
          <text x={W / 2} y={H - 4} textAnchor="middle" fontSize="10" fill="var(--muted)">Engine iteration index</text>
        </svg>
      </div>
    </Widget>
  )
}
