import { useMemo, useState } from 'react'
import { Controls, Segmented, Slider, Stat, StatRow, Widget, fmt, series } from '@kit'
import { DEFAULT_EFF, HARDWARE, MODELS, kvCapacityTokens, ridgeIntensity, ridgeTokens, stepTime, weightBytes } from '../../../sim/models'

export function RooflineExplorer() {
  const [gpuKey, setGpuKey] = useState<'a100' | 'h100'>('a100')
  const [modelKey, setModelKey] = useState<'8b' | '70b'>('8b')
  const [bytesPerParam, setBytesPerParam] = useState<number>(2)
  const [phase, setPhase] = useState<'decode' | 'prefill'>('decode')
  const [batch, setBatch] = useState<number>(16)
  const [ctx, setCtx] = useState<number>(1024)

  const reset = () => {
    setGpuKey('a100')
    setModelKey('8b')
    setBytesPerParam(2)
    setPhase('decode')
    setBatch(16)
    setCtx(1024)
  }

  const data = useMemo(() => {
    const h = HARDWARE[gpuKey]
    const c = { ...MODELS[modelKey], bytesPerParam, bytesPerKV: bytesPerParam === 1 ? 1 : 2 }
    const eff = DEFAULT_EFF
    const newToks = phase === 'decode' ? batch : batch // prompt tokens in prefill mode
    const ctxToks = phase === 'decode' ? batch * ctx : 0
    const cur = stepTime(c, h, eff, newToks, ctxToks)
    const ridgeI = ridgeIntensity(h, eff)
    const ridgeT = ridgeTokens(c, h, eff)
    const fits = weightBytes(c) < h.memBytes * 0.9
    const kvCap = kvCapacityTokens(c, h, 0.1)
    const sweep = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512].map((b) => {
      const s = stepTime(c, h, eff, b, b * ctx)
      return { b, ms: s.total * 1e3, totalTps: b / s.total, perUserTps: 1 / s.total, bound: s.bound }
    })
    return { h, c, eff, cur, ridgeI, ridgeT, fits, kvCap, sweep }
  }, [gpuKey, modelKey, bytesPerParam, phase, batch, ctx])

  // Log-log SVG roofline geometry
  const W = 420
  const H = 220
  const pad = { l: 48, r: 16, t: 18, b: 34 }
  const xMin = 0.5
  const xMax = 1000
  const yMin = 0.5e12
  const yMax = 1.2e15
  const sx = (v: number) => pad.l + ((Math.log10(Math.max(xMin, Math.min(xMax, v))) - Math.log10(xMin)) / (Math.log10(xMax) - Math.log10(xMin))) * (W - pad.l - pad.r)
  const sy = (v: number) => H - pad.b - ((Math.log10(Math.max(yMin, Math.min(yMax, v))) - Math.log10(yMin)) / (Math.log10(yMax) - Math.log10(yMin))) * (H - pad.t - pad.b)

  const effFlops = data.h.flops * data.eff.compute
  const effBW = data.h.memBW * data.eff.memory
  const kneeX = data.ridgeI
  const rooflinePts = [
    [xMin, Math.min(effFlops, xMin * effBW)],
    [Math.min(xMax, kneeX), effFlops],
    [xMax, effFlops],
  ]
  const pathD = rooflinePts.map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(' ')

  // Batch sweep chart
  const BW = 420
  const BH = 220
  const maxTps = Math.max(...data.sweep.map((p) => p.totalTps), 100)
  const bsx = (i: number) => pad.l + (i / (data.sweep.length - 1)) * (BW - pad.l - pad.r)
  const bsy = (v: number) => BH - pad.b - (v / maxTps) * (BH - pad.t - pad.b)
  const tpsLine = data.sweep.map((p, i) => `${i === 0 ? 'M' : 'L'}${bsx(i).toFixed(1)},${bsy(p.totalTps).toFixed(1)}`).join(' ')

  return (
    <Widget
      title="Interactive Roofline & Batch-Sweep Explorer"
      onReset={reset}
      caption="Approximate public datasheet peaks (A100: 312 TFLOP/s, 2.04 TB/s; H100: 989 TFLOP/s, 3.35 TB/s) with 50% compute / 80% bandwidth efficiency and 0.5 ms per-step launch overhead (matches pkg/model)."
    >
      <Controls>
        <Segmented
          label="GPU"
          value={gpuKey}
          onChange={setGpuKey}
          options={[
            { value: 'a100', label: 'A100-80GB' },
            { value: 'h100', label: 'H100-SXM' },
          ]}
        />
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
          label="Weight dtype"
          value={bytesPerParam}
          onChange={setBytesPerParam}
          options={[
            { value: 2, label: 'FP16' },
            { value: 1, label: 'FP8/INT8' },
            { value: 0.5, label: 'INT4' },
          ]}
        />
        <Segmented
          label="Phase"
          value={phase}
          onChange={(v) => {
            setPhase(v)
            setBatch(v === 'decode' ? 16 : 512)
          }}
          options={[
            { value: 'decode', label: 'Decode (batch)' },
            { value: 'prefill', label: 'Prefill (prompt)' },
          ]}
        />
      </Controls>
      <Controls>
        <Slider
          label={phase === 'decode' ? 'Decode batch size' : 'Prompt tokens'}
          value={batch}
          onChange={setBatch}
          min={1}
          max={phase === 'decode' ? 512 : 4096}
          log
          format={(v) => `${Math.round(v)} tok`}
        />
        <Slider
          label="Context per sequence"
          value={ctx}
          onChange={setCtx}
          min={128}
          max={16384}
          step={128}
          log
          format={(v) => `${Math.round(v)}`}
        />
      </Controls>

      <StatRow>
        <Stat label="Step time" value={fmt.ms(data.cur.total * 1e3)} tone="accent" hint={data.cur.bound + '-bound'} />
        <Stat
          label={phase === 'decode' ? 'Total tok/s' : 'Prefill tok/s'}
          value={fmt.int(batch / data.cur.total)}
          tone="good"
        />
        <Stat
          label="Intensity"
          value={`${data.cur.intensity.toFixed(1)} F/B`}
          hint={`ridge ${data.ridgeI.toFixed(0)} F/B`}
        />
        <Stat label="Ridge tokens" value={`${Math.round(data.ridgeT)}`} hint="compute = weight read" />
        <Stat
          label="Single-GPU fit"
          value={data.fits ? 'Yes' : 'OOM'}
          tone={data.fits ? 'good' : 'bad'}
          hint={data.fits ? `${fmt.int(data.kvCap)} KV tok` : `${(weightBytes(data.c) / 1e9).toFixed(0)} GB > 80 GB`}
        />
      </StatRow>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-line bg-sunk/50 p-2">
          <div className="mb-1 px-2 text-[11px] font-semibold text-muted">Roofline (log-log) · dot = current step</div>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
            {[1, 10, 100, 1000].map((v) => (
              <g key={v}>
                <line x1={sx(v)} x2={sx(v)} y1={pad.t} y2={H - pad.b} stroke="var(--line)" strokeDasharray="2 3" />
                <text x={sx(v)} y={H - pad.b + 14} textAnchor="middle" fontSize="9" fill="var(--muted)">
                  {v}
                </text>
              </g>
            ))}
            {[1e12, 10e12, 100e12, 500e12].map((v) => (
              <g key={v}>
                <line x1={pad.l} x2={W - pad.r} y1={sy(v)} y2={sy(v)} stroke="var(--line)" strokeDasharray="2 3" />
                <text x={pad.l - 6} y={sy(v) + 3} textAnchor="end" fontSize="9" fill="var(--muted)">
                  {Math.round(v / 1e12)}T
                </text>
              </g>
            ))}
            <path d={pathD} fill="none" stroke={series[0]} strokeWidth="2.5" />
            <line x1={sx(kneeX)} x2={sx(kneeX)} y1={sy(effFlops)} y2={H - pad.b} stroke="var(--warn)" strokeDasharray="3 3" strokeOpacity="0.7" />
            <text x={sx(kneeX) + 4} y={H - pad.b - 6} fontSize="9" fill="var(--warn)">
              ridge {Math.round(kneeX)}
            </text>
            <circle
              cx={sx(data.cur.intensity)}
              cy={sy(data.cur.achievedFlops)}
              r="6"
              fill={data.cur.bound === 'memory' ? 'var(--s2)' : 'var(--good)'}
              stroke="var(--card)"
              strokeWidth="2"
            />
            <text x={W / 2} y={H - 4} textAnchor="middle" fontSize="10" fill="var(--muted)">
              Arithmetic Intensity (FLOPs / byte)
            </text>
            <text x={12} y={H / 2} textAnchor="middle" fontSize="10" fill="var(--muted)" transform={`rotate(-90 12 ${H / 2})`}>
              TFLOP/s
            </text>
          </svg>
        </div>

        <div className="rounded-lg border border-line bg-sunk/50 p-2">
          <div className="mb-1 px-2 text-[11px] font-semibold text-muted">Decode aggregate tok/s vs batch size</div>
          <svg viewBox={`0 0 ${BW} ${BH}`} className="w-full">
            {[0, 0.25, 0.5, 0.75, 1].map((f) => (
              <g key={f}>
                <line x1={pad.l} x2={BW - pad.r} y1={bsy(f * maxTps)} y2={bsy(f * maxTps)} stroke="var(--line)" strokeDasharray="2 3" />
                <text x={pad.l - 6} y={bsy(f * maxTps) + 3} textAnchor="end" fontSize="9" fill="var(--muted)">
                  {fmt.int(f * maxTps)}
                </text>
              </g>
            ))}
            {data.sweep.map((p, i) => (
              <g key={p.b}>
                <text x={bsx(i)} y={BH - pad.b + 14} textAnchor="middle" fontSize="8.5" fill="var(--muted)">
                  {p.b}
                </text>
                <circle
                  cx={bsx(i)}
                  cy={bsy(p.totalTps)}
                  r={p.b === Math.round(batch) ? 5.5 : 3}
                  fill={p.bound === 'memory' ? series[0] : 'var(--good)'}
                />
              </g>
            ))}
            <path d={tpsLine} fill="none" stroke={series[2]} strokeWidth="2.2" />
            <text x={BW / 2} y={BH - 4} textAnchor="middle" fontSize="10" fill="var(--muted)">
              Batch size (sequences per step)
            </text>
          </svg>
        </div>
      </div>
    </Widget>
  )
}
