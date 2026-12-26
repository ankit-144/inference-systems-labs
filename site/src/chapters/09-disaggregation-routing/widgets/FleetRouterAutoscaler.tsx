import { useMemo, useState } from 'react'
import { Button, Controls, Segmented, Slider, Stat, StatRow, Widget, series } from '@kit'
import { autoscalerTrace } from '../../../sim/advanced'

export function FleetRouterAutoscaler() {
  const [tab, setTab] = useState<'router' | 'autoscale'>('router')
  const [policy, setPolicy] = useState<'rr' | 'least-req' | 'least-tok' | 'prefix'>('prefix')
  const [reps, setReps] = useState([
    { id: 0, reqs: 6, tokens: 9400, prefixes: ['SYS-A', 'SYS-B'] },
    { id: 1, reqs: 2, tokens: 1800, prefixes: ['SYS-C'] },
    { id: 2, reqs: 3, tokens: 2400, prefixes: ['SYS-A'] },
    { id: 3, reqs: 4, tokens: 3200, prefixes: ['SYS-D'] },
  ])
  const [rrIdx, setRrIdx] = useState(0)
  const [lastRoute, setLastRoute] = useState('Send a request to compare how each policy picks a replica.')

  const [headroom, setHeadroom] = useState(0.7)
  const [cooldown, setCooldown] = useState(6)
  const [streak, setStreak] = useState(3)

  const sendReq = (prefix: string, promptToks: number) => {
    let pick = 0
    if (policy === 'rr') pick = rrIdx % reps.length
    else if (policy === 'least-req') pick = reps.reduce((b, r, i) => (r.reqs < reps[b].reqs ? i : b), 0)
    else if (policy === 'least-tok') pick = reps.reduce((b, r, i) => (r.tokens < reps[b].tokens ? i : b), 0)
    else {
      const minTok = Math.min(...reps.map((r) => r.tokens))
      const warm = reps
        .map((r, i) => ({ r, i }))
        .filter((x) => x.r.prefixes.includes(prefix) && x.r.tokens <= 1.5 * Math.max(500, minTok))
        .sort((a, b) => a.r.tokens - b.r.tokens)
      pick = warm.length ? warm[0].i : reps.reduce((b, r, i) => (r.tokens < reps[b].tokens ? i : b), 0)
    }
    const hit = reps[pick].prefixes.includes(prefix)
    setReps((prev) =>
      prev.map((r, i) =>
        i === pick
          ? {
              ...r,
              reqs: r.reqs + 1,
              tokens: r.tokens + (hit ? Math.round(promptToks * 0.25) : promptToks),
              prefixes: hit ? r.prefixes : [...r.prefixes, prefix],
            }
          : r,
      ),
    )
    setRrIdx(rrIdx + 1)
    setLastRoute(`Policy "${policy}" routed (${prefix}, ${promptToks} tok) → Replica #${pick} (${hit ? 'PREFIX HIT! 75% prefill skipped' : 'cold miss'}).`)
  }

  const auto = useMemo(() => autoscalerTrace(headroom, cooldown, streak), [headroom, cooldown, streak])
  const W = 680
  const H = 195
  const pad = { l: 38, r: 16, t: 16, b: 28 }
  const maxY = Math.max(45, ...auto.points.map((p) => Math.max(p.rps, p.capRps)))
  const sx = (m: number) => pad.l + (m / (auto.points.length - 1)) * (W - pad.l - pad.r)
  const sy = (v: number) => H - pad.b - (v / maxY) * (H - pad.t - pad.b)

  return (
    <Widget
      title="Fleet Router (Tokens + Prefix Affinity) & Cold-Start Autoscaler"
      onReset={() => {
        setReps([
          { id: 0, reqs: 6, tokens: 9400, prefixes: ['SYS-A', 'SYS-B'] },
          { id: 1, reqs: 2, tokens: 1800, prefixes: ['SYS-C'] },
          { id: 2, reqs: 3, tokens: 2400, prefixes: ['SYS-A'] },
          { id: 3, reqs: 4, tokens: 3200, prefixes: ['SYS-D'] },
        ])
        setHeadroom(0.7)
        setCooldown(6)
        setStreak(3)
      }}
      caption="Router tab: notice Replica #0 has SYS-A warm, yet 9,400 outstanding tokens — PrefixAffinity overflows to Replica #2 (also warm, much lighter). Autoscaler tab: 3-minute cold start for weight loading."
    >
      <Controls>
        <Segmented
          label="View"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'router', label: '4-Replica Router' },
            { value: 'autoscale', label: 'Autoscaler & Cold Start' },
          ]}
        />
      </Controls>

      {tab === 'router' ? (
        <>
          <Controls>
            <Segmented
              label="Routing policy"
              value={policy}
              onChange={setPolicy}
              options={[
                { value: 'rr', label: 'Round-Robin' },
                { value: 'least-req', label: 'Least-Requests' },
                { value: 'least-tok', label: 'Least-Tokens' },
                { value: 'prefix', label: 'Prefix-Affinity' },
              ]}
            />
            <Button variant="primary" onClick={() => sendReq('SYS-A', 1600)}>+ SYS-A (1.6k)</Button>
            <Button onClick={() => sendReq('SYS-C', 2000)}>+ SYS-C (2.0k)</Button>
            <Button onClick={() => sendReq('SYS-E', 4000)}>+ Heavy (4.0k)</Button>
          </Controls>
          <div className="rounded-md border border-line bg-sunk/70 px-3 py-1.5 font-mono text-xs text-accent">
            {lastRoute}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {reps.map((r) => {
              const pct = Math.min(100, (r.tokens / 12000) * 100)
              return (
                <div key={r.id} className="rounded-lg border border-line bg-sunk/50 p-3">
                  <div className="flex justify-between font-mono text-xs font-bold">
                    <span>Replica #{r.id}</span>
                    <span className="text-muted">{r.reqs} reqs</span>
                  </div>
                  <div className="mt-2 h-3 overflow-hidden rounded bg-card">
                    <div
                      className="h-full transition-all"
                      style={{ width: `${pct}%`, background: pct > 75 ? 'var(--bad)' : pct > 45 ? 'var(--warn)' : series[0] }}
                    />
                  </div>
                  <div className="mt-1 font-mono text-[11px]">{r.tokens.toLocaleString()} out tok</div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {r.prefixes.map((p) => (
                      <span key={p} className="rounded bg-accent/15 px-1.5 py-0.5 font-mono text-[9.5px] text-accent">
                        {p}
                      </span>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </>
      ) : (
        <>
          <Controls>
            <Slider label="Target util (headroom)" value={headroom} onChange={setHeadroom} min={0.5} max={1.0} step={0.05} format={(v) => `${Math.round(v * 100)}%`} />
            <Slider label="Scale-down cooldown" value={cooldown} onChange={setCooldown} min={0} max={10} format={(v) => `${v} min`} />
            <Slider label="Low-load streak" value={streak} onChange={setStreak} min={1} max={6} format={(v) => `${v} min`} />
          </Controls>
          <StatRow>
            <Stat label="Flaps" value={`${auto.flaps}`} tone={auto.flaps > 5 ? 'bad' : 'good'} />
            <Stat label="Breach mins" value={`${auto.breaches}`} tone={auto.breaches > 7 ? 'bad' : 'warn'} />
            <Stat label="GPU-minutes" value={`${auto.gpuMins}`} tone="accent" />
          </StatRow>
          <div className="rounded-lg border border-line bg-sunk/50 p-2">
            <div className="mb-1 px-2 text-[11px] text-muted">
              <b style={{ color: series[1] }}>— Demand (req/s)</b> · <b style={{ color: series[2] }}>— Ready capacity (3-min cold start)</b>
            </div>
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
              <path
                d={auto.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.min).toFixed(1)},${sy(p.capRps).toFixed(1)}`).join(' ')}
                fill="none"
                stroke={series[2]}
                strokeWidth="2.4"
              />
              <path
                d={auto.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.min).toFixed(1)},${sy(p.rps).toFixed(1)}`).join(' ')}
                fill="none"
                stroke={series[1]}
                strokeWidth="2.2"
              />
              {[0, 5, 10, 15, 20, 25, 29].map((m) => (
                <text key={m} x={sx(m)} y={H - pad.b + 14} textAnchor="middle" fontSize="9" fill="var(--muted)">
                  {m}m
                </text>
              ))}
              {[0, 20, 40].map((v) => (
                <text key={v} x={pad.l - 6} y={sy(v) + 3} textAnchor="end" fontSize="9" fill="var(--muted)">
                  {v}
                </text>
              ))}
            </svg>
          </div>
        </>
      )}
    </Widget>
  )
}
