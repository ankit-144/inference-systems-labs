import { useMemo, useState } from 'react'
import { Button, Controls, Segmented, Slider, Stat, StatRow, Widget, rng, series } from '@kit'
import { expectedTokens, specBatchedSpeedup, specSpeedup, speculativeSample } from '../../../sim/advanced'

const TARGET_P = [0.5, 0.25, 0.15, 0.1]
const DRAFT_Q = [0.3, 0.45, 0.15, 0.1]
const VOCAB = ['the', 'a', 'one', 'some']

export function SpeculativeDecoder() {
  const [tab, setTab] = useState<'speedup' | 'exact'>('speedup')
  const [alpha, setAlpha] = useState<number>(0.8)
  const [k, setK] = useState<number>(4)
  const [c, setC] = useState<number>(0.05)
  const [batch, setBatch] = useState<number>(1)

  const [counts, setCounts] = useState<number[]>([0, 0, 0, 0])
  const [trials, setTrials] = useState<number>(0)
  const [lastSample, setLastSample] = useState<string>('Click "Run 10,000 trials" to verify output distribution matches target p(x).')

  const curve = useMemo(() => {
    const ks = [1, 2, 3, 4, 6, 8, 10, 12, 16]
    const pts = ks.map((kv) => ({ k: kv, low: specSpeedup(alpha, kv, c), batched: specBatchedSpeedup(alpha, kv, batch) }))
    const best = pts.reduce((a, b) => (b.batched > a.batched ? b : a), pts[0])
    const batchSweep = [1, 4, 16, 32, 64, 128, 256].map((b) => ({ b, s: specBatchedSpeedup(alpha, k, b) }))
    return { pts, best, batchSweep }
  }, [alpha, k, c, batch])

  const runMonteCarlo = (n: number) => {
    const r = rng(42 + trials)
    const next = [...counts]
    let lastMsg = ''
    for (let i = 0; i < n; i++) {
      const uq = r.next()
      let acc = 0
      let x = 0
      for (let j = 0; j < DRAFT_Q.length; j++) {
        acc += DRAFT_Q[j]
        if (uq <= acc) {
          x = j
          break
        }
      }
      const res = speculativeSample(TARGET_P, DRAFT_Q, x, r.next(), r.next())
      next[res.tok]++
      if (i === n - 1) {
        lastMsg = `Draft proposed "${VOCAB[x]}" (p/q=${(TARGET_P[x] / DRAFT_Q[x]).toFixed(2)}) → ${res.accepted ? 'ACCEPTED' : 'REJECTED, resampled "' + VOCAB[res.tok] + '"'}.`
      }
    }
    setCounts(next)
    setTrials(trials + n)
    setLastSample(lastMsg)
  }

  const W = 420
  const H = 200
  const pad = { l: 42, r: 16, t: 16, b: 30 }
  const maxS = Math.max(4, ...curve.batchSweep.map((p) => p.s), ...curve.pts.map((p) => p.low))
  const sy = (v: number) => H - pad.b - (v / maxS) * (H - pad.t - pad.b)

  return (
    <Widget
      title="Speculative Decoding: Speedup Crossover & Exact Rejection Sampling"
      onReset={() => {
        setAlpha(0.8)
        setK(4)
        setC(0.05)
        setBatch(1)
        setCounts([0, 0, 0, 0])
        setTrials(0)
      }}
      caption="Left/Speedup tab uses Leviathan et al.'s closed form and the 8B/A100 roofline step time. Exactness tab simulates min(1, p/q) + residual norm(max(0, p-q))."
    >
      <Controls>
        <Segmented
          label="View"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'speedup', label: 'Speedup & Batch Crossover' },
            { value: 'exact', label: 'Rejection Sampling Proof' },
          ]}
        />
      </Controls>

      {tab === 'speedup' ? (
        <>
          <Controls>
            <Slider label="Acceptance rate α" value={alpha} onChange={setAlpha} min={0.2} max={0.95} step={0.05} format={(v) => v.toFixed(2)} />
            <Slider label="Draft length k" value={k} onChange={setK} min={1} max={12} format={(v) => `${v}`} />
            <Slider label="Draft cost ratio c" value={c} onChange={setC} min={0.02} max={0.2} step={0.01} format={(v) => `${(v * 100).toFixed(0)}%`} />
            <Slider label="Batch size B" value={batch} onChange={setBatch} min={1} max={256} log format={(v) => `${Math.round(v)}`} />
          </Controls>
          <StatRow>
            <Stat label="Expected tok/pass" value={expectedTokens(alpha, k).toFixed(2)} tone="accent" />
            <Stat label="Low-batch speedup" value={`${specSpeedup(alpha, k, c).toFixed(2)}×`} tone="good" />
            <Stat
              label={`Speedup @ B=${Math.round(batch)}`}
              value={`${specBatchedSpeedup(alpha, k, Math.round(batch)).toFixed(2)}×`}
              tone={specBatchedSpeedup(alpha, k, Math.round(batch)) >= 1 ? 'good' : 'bad'}
            />
            <Stat label="Best k (at B)" value={`${curve.best.k}`} hint={`${curve.best.batched.toFixed(2)}×`} />
          </StatRow>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-line bg-sunk/50 p-2">
              <div className="mb-1 px-2 text-[11px] font-semibold text-muted">Speedup vs draft length k</div>
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
                <line x1={pad.l} x2={W - pad.r} y1={sy(1)} y2={sy(1)} stroke="var(--bad)" strokeDasharray="3 3" />
                <text x={W - pad.r} y={sy(1) - 4} textAnchor="end" fontSize="9" fill="var(--bad)">1.0× break-even</text>
                <path
                  d={curve.pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${(pad.l + (i / (curve.pts.length - 1)) * (W - pad.l - pad.r)).toFixed(1)},${sy(p.low).toFixed(1)}`).join(' ')}
                  fill="none"
                  stroke={series[0]}
                  strokeWidth="2.3"
                />
                <path
                  d={curve.pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${(pad.l + (i / (curve.pts.length - 1)) * (W - pad.l - pad.r)).toFixed(1)},${sy(p.batched).toFixed(1)}`).join(' ')}
                  fill="none"
                  stroke={series[2]}
                  strokeWidth="2.3"
                  strokeDasharray="5 3"
                />
                {curve.pts.map((p, i) => (
                  <text key={p.k} x={pad.l + (i / (curve.pts.length - 1)) * (W - pad.l - pad.r)} y={H - pad.b + 13} textAnchor="middle" fontSize="9" fill="var(--muted)">
                    {p.k}
                  </text>
                ))}
              </svg>
            </div>
            <div className="rounded-lg border border-line bg-sunk/50 p-2">
              <div className="mb-1 px-2 text-[11px] font-semibold text-muted">Batch-size crossover (8B / A100 roofline)</div>
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
                <line x1={pad.l} x2={W - pad.r} y1={sy(1)} y2={sy(1)} stroke="var(--bad)" strokeDasharray="3 3" />
                {curve.batchSweep.map((p, i) => {
                  const x = pad.l + (i / (curve.batchSweep.length - 1)) * (W - pad.l - pad.r)
                  const barH = Math.max(2, H - pad.b - sy(p.s))
                  return (
                    <g key={p.b}>
                      <rect x={x - 14} y={sy(p.s)} width="28" height={barH} rx="3" fill={p.s >= 1 ? series[2] : 'var(--bad)'} opacity="0.85" />
                      <text x={x} y={sy(p.s) - 4} textAnchor="middle" fontSize="8.5" fill="var(--fg)">{p.s.toFixed(2)}×</text>
                      <text x={x} y={H - pad.b + 13} textAnchor="middle" fontSize="9" fill="var(--muted)">B={p.b}</text>
                    </g>
                  )
                })}
              </svg>
            </div>
          </div>
        </>
      ) : (
        <>
          <Controls>
            <Button variant="primary" onClick={() => runMonteCarlo(1)}>Sample 1 round</Button>
            <Button onClick={() => runMonteCarlo(1000)}>+1,000 trials</Button>
            <Button onClick={() => runMonteCarlo(10000)}>+10,000 trials</Button>
          </Controls>
          <div className="rounded-md border border-line bg-sunk/70 px-3 py-1.5 font-mono text-xs text-accent">
            {lastSample}
          </div>
          <div className="overflow-x-auto rounded-lg border border-line bg-sunk/50 p-3">
            <div className="mb-2 text-xs text-muted">Total trials: <b className="font-mono text-fg">{trials.toLocaleString()}</b></div>
            <div className="flex flex-col gap-2">
              {VOCAB.map((tok, i) => {
                const emp = trials > 0 ? counts[i] / trials : 0
                return (
                  <div key={tok} className="grid grid-cols-[60px_1fr_70px] items-center gap-3 text-xs">
                    <span className="font-mono font-bold">“{tok}”</span>
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span className="w-10 text-[10px] text-muted">target p</span>
                        <div className="h-2 rounded bg-accent" style={{ width: `${TARGET_P[i] * 140}%` }} />
                        <span className="font-mono text-[10px]">{(TARGET_P[i] * 100).toFixed(1)}%</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-10 text-[10px] text-muted">draft q</span>
                        <div className="h-2 rounded bg-[var(--s2)]" style={{ width: `${DRAFT_Q[i] * 140}%` }} />
                        <span className="font-mono text-[10px]">{(DRAFT_Q[i] * 100).toFixed(1)}%</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-10 text-[10px] text-muted">emitted</span>
                        <div className="h-2 rounded bg-good" style={{ width: `${emp * 140}%` }} />
                        <span className="font-mono text-[10px] text-good">{(emp * 100).toFixed(1)}%</span>
                      </div>
                    </div>
                    <span className="text-right font-mono text-[10px] text-muted">
                      {trials > 0 ? `Δ ${((emp - TARGET_P[i]) * 100).toFixed(2)}pp` : '—'}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        </>
      )}
    </Widget>
  )
}
