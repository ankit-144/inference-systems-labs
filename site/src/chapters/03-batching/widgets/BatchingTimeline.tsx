import { useMemo, useState } from 'react'
import { Controls, PlayerControls, Segmented, Slider, Stat, StatRow, Widget, series, usePlayer } from '@kit'
import { makeBatchWorkload, simulateBatching } from '../../../sim/engine'

export function BatchingTimeline() {
  const [preset, setPreset] = useState<'straggler' | 'poisson' | 'uniform'>('straggler')
  const [slots, setSlots] = useState<number>(6)
  const [straggler, setStraggler] = useState<number>(18)

  const sim = useMemo(() => {
    const reqs = makeBatchWorkload(preset, straggler, slots)
    const st = simulateBatching(reqs, slots, 'static')
    const co = simulateBatching(reqs, slots, 'continuous')
    return { st, co, maxLen: Math.max(st.frames.length, co.frames.length) }
  }, [preset, slots, straggler])

  const player = usePlayer(sim.maxLen, { fps: 3 })
  const sf = sim.st.frames[Math.min(player.i, sim.st.frames.length - 1)]
  const cf = sim.co.frames[Math.min(player.i, sim.co.frames.length - 1)]

  const renderGrid = (label: string, frames: typeof sim.st.frames, accentColor: string) => {
    const cur = frames.slice(0, Math.min(player.i + 1, frames.length))
    return (
      <div className="rounded-lg border border-line bg-sunk/50 p-3">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-semibold" style={{ color: accentColor }}>{label}</span>
          <span className="font-mono text-[11px] text-muted">
            q={frames[Math.min(player.i, frames.length - 1)]?.queued ?? 0} · done=
            {frames[Math.min(player.i, frames.length - 1)]?.completed ?? 0}
          </span>
        </div>
        <div className="flex flex-col gap-1">
          {Array.from({ length: slots }, (_, slotIdx) => (
            <div key={slotIdx} className="flex items-center gap-1">
              <span className="w-7 font-mono text-[10px] text-muted">S{slotIdx}</span>
              <div className="flex flex-1 gap-0.5 overflow-hidden">
                {Array.from({ length: sim.maxLen }, (_, t) => {
                  const cell = t < cur.length ? cur[t].slots[slotIdx] : undefined
                  const bg = cell === undefined ? 'transparent' : cell === null ? 'var(--line)' : series[cell.id % 6]
                  const op = cell === undefined ? 0.15 : cell === null ? 0.35 : 0.92
                  return (
                    <div
                      key={t}
                      className="h-5 min-w-2 flex-1 rounded-[2px] text-center font-mono text-[9px] leading-5 font-bold text-[#05080f]"
                      style={{ background: bg, opacity: op }}
                      title={cell ? `tick ${t}: req #${cell.id} (rem ${cell.rem})` : `tick ${t}: idle`}
                    >
                      {cell && sim.maxLen <= 28 ? cell.id : ''}
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <Widget
      title="Static vs Continuous Batching Slot Timeline"
      onReset={() => {
        setPreset('straggler')
        setSlots(6)
        setStraggler(18)
        player.reset()
      }}
      caption="Grey cells are wasted idle/padded slots waiting for the longest sequence in a static batch. Colored cells are active tokens grouped by request ID."
    >
      <Controls>
        <Segmented
          label="Workload"
          value={preset}
          onChange={(v) => {
            setPreset(v)
            player.reset()
          }}
          options={[
            { value: 'straggler', label: '1 long + short' },
            { value: 'poisson', label: 'Heavy tail' },
            { value: 'uniform', label: 'Uniform' },
          ]}
        />
        <Slider label="Batch slots" value={slots} onChange={(v) => { setSlots(v); player.reset() }} min={4} max={8} />
        <Slider label="Straggler length" value={straggler} onChange={(v) => { setStraggler(v); player.reset() }} min={6} max={24} format={(v) => `${v} tok`} />
      </Controls>

      <StatRow>
        <Stat label="Static util" value={`${(sim.st.slotUtil * 100).toFixed(0)}%`} tone="bad" hint={`makespan ${sim.st.makespan}`} />
        <Stat label="Continuous util" value={`${(sim.co.slotUtil * 100).toFixed(0)}%`} tone="good" hint={`makespan ${sim.co.makespan}`} />
        <Stat label="Static avg TTFT" value={`${sim.st.avgTTFT.toFixed(1)} steps`} tone="warn" />
        <Stat label="Continuous avg TTFT" value={`${sim.co.avgTTFT.toFixed(1)} steps`} tone="good" />
      </StatRow>

      <PlayerControls
        player={player}
        label={`Tick ${player.i + 1} · Static done ${sf?.completed ?? 0} vs Continuous done ${cf?.completed ?? 0}`}
      />

      <div className="flex flex-col gap-3">
        {renderGrid('Static batching (request-level)', sim.st.frames, 'var(--bad)')}
        {renderGrid('Continuous batching (iteration-level)', sim.co.frames, 'var(--good)')}
      </div>
    </Widget>
  )
}
