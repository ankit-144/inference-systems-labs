import { useMemo, useState } from 'react'
import { Controls, Segmented, Slider, Stat, StatRow, Widget } from '@kit'
import { calcCapacity } from '../../../sim/advanced'

export function CapacityCalculator() {
  const [modelKey, setModelKey] = useState<'8b' | '70b' | '405b'>('70b')
  const [gpuKey, setGpuKey] = useState<'a100' | 'h100'>('h100')
  const [weightBytesPerParam, setWeightBytes] = useState<number>(1)
  const [kvBytesElem, setKvBytes] = useState<number>(1)
  const [peakRPS, setPeakRPS] = useState<number>(200)
  const [avgPrompt, setAvgPrompt] = useState<number>(2000)
  const [avgOut, setAvgOut] = useState<number>(300)
  const [prefixHitPct, setPrefixHitPct] = useState<number>(50)
  const [headroom, setHeadroom] = useState<number>(1.35)

  const res = useMemo(
    () => calcCapacity({ modelKey, gpuKey, weightBytesPerParam, kvBytesElem, peakRPS, avgPrompt, avgOut, prefixHitPct, headroom }),
    [modelKey, gpuKey, weightBytesPerParam, kvBytesElem, peakRPS, avgPrompt, avgOut, prefixHitPct, headroom],
  )

  return (
    <Widget
      title="Interview Back-of-the-Envelope GPU Capacity Calculator"
      onReset={() => {
        setModelKey('70b')
        setGpuKey('h100')
        setWeightBytes(1)
        setKvBytes(1)
        setPeakRPS(200)
        setAvgPrompt(2000)
        setAvgOut(300)
        setPrefixHitPct(50)
        setHeadroom(1.35)
      }}
      caption="Rough order-of-magnitude planning math (approximate H100/A100 peaks & on-demand hourly class: $2.00/hr A100, $3.50/hr H100; verify vendor pricing before quoting)."
    >
      <Controls>
        <Segmented label="Model" value={modelKey} onChange={setModelKey} options={[{ value: '8b', label: '8B' }, { value: '70b', label: '70B' }, { value: '405b', label: '405B' }]} />
        <Segmented label="GPU" value={gpuKey} onChange={setGpuKey} options={[{ value: 'a100', label: 'A100-80GB' }, { value: 'h100', label: 'H100-SXM' }]} />
        <Segmented label="Weights" value={weightBytesPerParam} onChange={setWeightBytes} options={[{ value: 2, label: 'FP16' }, { value: 1, label: 'FP8' }, { value: 0.5, label: 'INT4' }]} />
        <Segmented label="KV dtype" value={kvBytesElem} onChange={setKvBytes} options={[{ value: 2, label: 'FP16' }, { value: 1, label: 'FP8' }]} />
      </Controls>
      <Controls>
        <Slider label="Peak RPS" value={peakRPS} onChange={setPeakRPS} min={10} max={1000} step={10} format={(v) => `${v}/s`} />
        <Slider label="Avg prompt tok" value={avgPrompt} onChange={setAvgPrompt} min={200} max={8000} step={100} format={(v) => `${v}`} />
        <Slider label="Avg output tok" value={avgOut} onChange={setAvgOut} min={50} max={2000} step={50} format={(v) => `${v}`} />
        <Slider label="Prefix hit %" value={prefixHitPct} onChange={setPrefixHitPct} min={0} max={90} step={5} format={(v) => `${v}%`} />
        <Slider label="Headroom factor" value={headroom} onChange={setHeadroom} min={1.1} max={2.0} step={0.05} format={(v) => `${v.toFixed(2)}×`} />
      </Controls>

      <StatRow>
        <Stat label="Min TP / replica" value={`TP=${res.tpMin}`} tone="accent" hint={`${res.wGB.toFixed(0)} GB weights`} />
        <Stat label="KV / req" value={`${res.kvPerReqMB.toFixed(0)} MiB`} hint={`${res.kvPerTokKiB.toFixed(0)} KiB/tok`} />
        <Stat label="Max conc / node" value={`${res.maxConcPerNode}`} tone="good" />
        <Stat label="Prefill GPUs" value={`${res.pGPUs}`} hint={`${(res.prefillTokPerSec / 1000).toFixed(0)}k tok/s`} />
        <Stat label="Decode GPUs" value={`${res.dGPUs}`} hint={`${(res.decodeTokPerSec / 1000).toFixed(0)}k tok/s`} />
        <Stat label="Total GPUs" value={`${res.totalGPUs}`} tone="accent" />
        <Stat label="Est. $/1M out tok" value={`$${res.usdPer1M.toFixed(2)}`} tone={res.usdPer1M < 1.5 ? 'good' : 'warn'} />
      </StatRow>
    </Widget>
  )
}
