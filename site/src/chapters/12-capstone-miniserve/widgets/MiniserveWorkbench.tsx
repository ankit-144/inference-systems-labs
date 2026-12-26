import { useState } from 'react'
import { Controls, Segmented, Stat, StatRow, Widget, series } from '@kit'

// Real measured sweep from bench/results.md (time-scale 10, duration 15s per point)
const BENCH = {
  static: [
    { rate: 5, ok: 756, r429: 0, tps: 595, ttft50: 5.275, ttft99: 15.567, itl99: 22.7, e2e99: 19.67 },
    { rate: 10, ok: 1422, r429: 62, tps: 738, ttft50: 52.735, ttft99: 94.131, itl99: 23.2, e2e99: 97.41 },
    { rate: 15, ok: 1423, r429: 745, tps: 725, ttft50: 71.001, ttft99: 107.301, itl99: 23.2, e2e99: 110.49 },
    { rate: 25, ok: 1426, r429: 2251, tps: 743, ttft50: 87.853, ttft99: 99.523, itl99: 23.2, e2e99: 103.76 },
  ],
  continuous: [
    { rate: 5, ok: 756, r429: 0, tps: 629, ttft50: 0.064, ttft99: 0.246, itl99: 61.7, e2e99: 10.91 },
    { rate: 10, ok: 1484, r429: 0, tps: 1193, ttft50: 0.087, ttft99: 0.385, itl99: 62.6, e2e99: 14.41 },
    { rate: 15, ok: 2168, r429: 0, tps: 1699, ttft50: 5.511, ttft99: 7.934, itl99: 63.6, e2e99: 24.38 },
    { rate: 25, ok: 2617, r429: 1060, tps: 1724, ttft50: 35.907, ttft99: 39.616, itl99: 63.7, e2e99: 53.53 },
  ],
}

export function MiniserveWorkbench() {
  const [rateIdx, setRateIdx] = useState<number>(1)
  const st = BENCH.static[rateIdx]
  const co = BENCH.continuous[rateIdx]

  const W = 420
  const H = 195
  const pad = { l: 44, r: 16, t: 16, b: 30 }
  const sx = (r: number) => pad.l + ((r - 5) / 20) * (W - pad.l - pad.r)
  const syTps = (v: number) => H - pad.b - (v / 2000) * (H - pad.t - pad.b)
  const syTtft = (v: number) => H - pad.b - (v / 110) * (H - pad.t - pad.b)

  return (
    <Widget
      title="Measured miniserve Benchmark Sweep (bench/results.md)"
      onReset={() => setRateIdx(1)}
      caption="Real numbers measured by `make bench` (time-scale 10, open-loop Poisson loadgen). Notice how continuous batching lifts saturation from ~740 to ~1,720 tok/s while bounded queues convert overload into 429s."
    >
      <Controls>
        <Segmented
          label="Simulated arrival rate"
          value={rateIdx}
          onChange={setRateIdx}
          options={[
            { value: 0, label: '5 req/s' },
            { value: 1, label: '10 req/s' },
            { value: 2, label: '15 req/s' },
            { value: 3, label: '25 req/s' },
          ]}
        />
      </Controls>
      <StatRow>
        <Stat label="Static tok/s" value={`${st.tps}`} tone="warn" hint={`429s: ${st.r429}`} />
        <Stat label="Continuous tok/s" value={`${co.tps}`} tone="good" hint={`429s: ${co.r429}`} />
        <Stat label="Static TTFT p50" value={`${st.ttft50.toFixed(2)}s`} tone="bad" />
        <Stat label="Continuous TTFT p50" value={`${co.ttft50.toFixed(2)}s`} tone="good" />
        <Stat label="Cont. ITL p99" value={`${co.itl99.toFixed(1)} ms`} hint="chunked 512" />
      </StatRow>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-line bg-sunk/50 p-2">
          <div className="mb-1 px-2 text-[11px] font-semibold text-muted">Throughput (tok/s) vs offered load</div>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
            <path d={BENCH.continuous.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.rate)},${syTps(p.tps)}`).join(' ')} fill="none" stroke={series[2]} strokeWidth="2.5" />
            <path d={BENCH.static.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.rate)},${syTps(p.tps)}`).join(' ')} fill="none" stroke="var(--bad)" strokeWidth="2.5" />
            {BENCH.continuous.map((p, i) => (
              <g key={p.rate}>
                <circle cx={sx(p.rate)} cy={syTps(p.tps)} r={i === rateIdx ? 6 : 3.5} fill={series[2]} />
                <circle cx={sx(p.rate)} cy={syTps(BENCH.static[i].tps)} r={i === rateIdx ? 6 : 3.5} fill="var(--bad)" />
                <text x={sx(p.rate)} y={H - pad.b + 14} textAnchor="middle" fontSize="9" fill="var(--muted)">{p.rate}</text>
              </g>
            ))}
          </svg>
        </div>
        <div className="rounded-lg border border-line bg-sunk/50 p-2">
          <div className="mb-1 px-2 text-[11px] font-semibold text-muted">TTFT p50 (seconds) vs offered load</div>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
            <path d={BENCH.continuous.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.rate)},${syTtft(p.ttft50)}`).join(' ')} fill="none" stroke={series[0]} strokeWidth="2.5" />
            <path d={BENCH.static.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.rate)},${syTtft(p.ttft50)}`).join(' ')} fill="none" stroke="var(--bad)" strokeWidth="2.5" />
            {BENCH.continuous.map((p, i) => (
              <g key={p.rate}>
                <circle cx={sx(p.rate)} cy={syTtft(p.ttft50)} r={i === rateIdx ? 6 : 3.5} fill={series[0]} />
                <circle cx={sx(p.rate)} cy={syTtft(BENCH.static[i].ttft50)} r={i === rateIdx ? 6 : 3.5} fill="var(--bad)" />
                <text x={sx(p.rate)} y={H - pad.b + 14} textAnchor="middle" fontSize="9" fill="var(--muted)">{p.rate}</text>
              </g>
            ))}
          </svg>
        </div>
      </div>
    </Widget>
  )
}
