import { useState } from 'react'
import { Button, Controls, Segmented, Slider, Stat, StatRow, Widget } from '@kit'
import { INCIDENTS, burnRate } from '../../../sim/advanced'

export function ServingObservabilityLab() {
  const [scenarioId, setScenarioId] = useState<string>('silent-drift')
  const [ttftSLO, setTtftSLO] = useState<number>(500)
  const [itlSLO, setItlSLO] = useState<number>(60)
  const [revealed, setRevealed] = useState<boolean>(false)

  const sc = INCIDENTS.find((x) => x.id === scenarioId) ?? INCIDENTS[0]
  const ttftOK = sc.ttftP99Ms <= ttftSLO
  const itlOK = sc.itlP99Ms <= itlSLO
  const infraGreen = ttftOK && itlOK && sc.rate429Pct < 5 && sc.preemptPerMin < 10
  const errFrac = Math.min(0.9, sc.rate429Pct / 100 + (ttftOK ? 0 : 0.04) + (itlOK ? 0 : 0.03))
  const br = burnRate(errFrac, 0.999)

  return (
    <Widget
      title="Incident Triage & Goodput Dashboard (Diagnose From Metrics)"
      onReset={() => {
        setScenarioId('silent-drift')
        setTtftSLO(500)
        setItlSLO(60)
        setRevealed(false)
      }}
      caption="Pick a failure-injection scenario, inspect the metrics, and guess what broke before revealing the diagnosis. Notice how 'Silent Quantization Drift' is GREEN on every infra panel."
    >
      <Controls>
        <Segmented
          label="Scenario"
          value={scenarioId}
          onChange={(v) => {
            setScenarioId(v)
            setRevealed(false)
          }}
          options={INCIDENTS.map((x) => ({ value: x.id, label: x.name.split(' ')[0] }))}
        />
        <Slider label="TTFT p99 SLO" value={ttftSLO} onChange={setTtftSLO} min={200} max={2000} step={50} format={(v) => `${v} ms`} />
        <Slider label="ITL p99 SLO" value={itlSLO} onChange={setItlSLO} min={20} max={150} step={5} format={(v) => `${v} ms`} />
      </Controls>

      <StatRow>
        <Stat label="Infra dashboard" value={infraGreen ? 'GREEN' : 'RED'} tone={infraGreen ? 'good' : 'bad'} />
        <Stat label="Raw tok/s" value={`${sc.tokPerSec}`} tone="accent" />
        <Stat label="TTFT p99" value={`${sc.ttftP99Ms} ms`} tone={ttftOK ? 'good' : 'bad'} />
        <Stat label="ITL p99" value={`${sc.itlP99Ms} ms`} tone={itlOK ? 'good' : 'bad'} />
        <Stat label="KV util" value={`${sc.kvUtilPct}%`} tone={sc.kvUtilPct > 85 ? 'bad' : 'good'} />
        <Stat label="Preempt/min" value={`${sc.preemptPerMin}`} tone={sc.preemptPerMin > 10 ? 'bad' : 'good'} />
        <Stat label="429 rate" value={`${sc.rate429Pct}%`} tone={sc.rate429Pct > 10 ? 'bad' : 'good'} />
        <Stat label="Eval pass %" value={`${sc.evalPassPct}%`} tone={sc.evalPassPct < 80 ? 'bad' : 'good'} />
      </StatRow>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-sunk/60 p-3 text-xs">
        <span>
          99.9% SLO burn rate: <b className={`font-mono ${br >= 14.4 ? 'text-bad' : br >= 3 ? 'text-warn' : 'text-good'}`}>{br.toFixed(1)}×</b>
          {' '}({br >= 14.4 ? 'PAGE on-call immediately' : br >= 3 ? 'ticket / investigate' : 'within error budget'})
        </span>
        <Button variant="primary" onClick={() => setRevealed(!revealed)}>
          {revealed ? 'Hide diagnosis' : 'Reveal root cause →'}
        </Button>
      </div>

      {revealed && (
        <div className="rounded-lg border border-accent/40 bg-accent/10 p-3 text-xs leading-relaxed">
          <div className="font-bold text-accent">{sc.name}</div>
          <p className="mt-1"><b>Root cause:</b> {sc.diagnosis}</p>
          <p className="mt-1"><b>Mitigation:</b> {sc.fix}</p>
        </div>
      )}
    </Widget>
  )
}
