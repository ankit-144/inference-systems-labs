import { useMemo, useState } from 'react'
import { Controls, PlayerControls, Segmented, Stat, StatRow, Widget, usePlayer } from '@kit'

type Mode = 'normal' | 'crash' | 'split-nofence' | 'split-fence'

interface Frame {
  title: string
  w1: string
  w2: string
  leaseOwner: string
  highToken: number
  log: string[]
  toolExecs: number
  corrupted: boolean
  blocked: number
}

function buildFrames(mode: Mode): Frame[] {
  const base: Frame[] = [
    { title: 'W1 acquires lease (token=1) & starts run-42', w1: 'RUNNING step 1', w2: 'idle', leaseOwner: 'W1 (tok=1)', highToken: 1, log: ['model_call(1)', 'tool_result(1, key=k1)'], toolExecs: 1, corrupted: false, blocked: 0 },
    { title: 'W1 completes step 2 & appends durable event', w1: 'RUNNING step 2', w2: 'idle', leaseOwner: 'W1 (tok=1)', highToken: 1, log: ['model_call(1)', 'tool_result(1, k1)', 'model_call(2)', 'tool_result(2, k2)'], toolExecs: 2, corrupted: false, blocked: 0 },
  ]
  if (mode === 'normal') {
    return [
      ...base,
      { title: 'W1 finishes step 3 & releases lease cleanly', w1: 'DONE', w2: 'idle', leaseOwner: 'none', highToken: 1, log: [...base[1].log, 'model_call(3)', 'tool_result(3, k3)', 'completed'], toolExecs: 3, corrupted: false, blocked: 0 },
    ]
  }
  if (mode === 'crash') {
    return [
      ...base,
      { title: 'CRASH! W1 dies mid-run after step 2. Lease expires.', w1: 'DEAD', w2: 'polling', leaseOwner: 'EXPIRED', highToken: 1, log: base[1].log, toolExecs: 2, corrupted: false, blocked: 0 },
      { title: 'W2 acquires lease (token=2), replays log → skips steps 1 & 2!', w1: 'DEAD', w2: 'REPLAY 1..2 (0 side effects)', leaseOwner: 'W2 (tok=2)', highToken: 2, log: base[1].log, toolExecs: 2, corrupted: false, blocked: 0 },
      { title: 'W2 executes step 3 once (idempotency key k3) & completes', w1: 'DEAD', w2: 'DONE', leaseOwner: 'none', highToken: 2, log: [...base[1].log, 'model_call(3)', 'tool_result(3, k3)', 'completed'], toolExecs: 3, corrupted: false, blocked: 0 },
    ]
  }
  const fenced = mode === 'split-fence'
  return [
    ...base,
    { title: 'GC PAUSE! W1 freezes past lease TTL; W2 takes over (tok=2).', w1: 'PAUSED (holds stale tok=1)', w2: 'ACQUIRED tok=2', leaseOwner: 'W2 (tok=2)', highToken: 2, log: base[1].log, toolExecs: 2, corrupted: false, blocked: 0 },
    { title: 'W2 executes step 3 & writes with token=2', w1: 'PAUSED (holds stale tok=1)', w2: 'RUNNING step 3 (tok=2)', leaseOwner: 'W2 (tok=2)', highToken: 2, log: [...base[1].log, 'model_call(3) [tok=2]', 'tool_result(3, k3) [tok=2]'], toolExecs: 3, corrupted: false, blocked: 0 },
    fenced
      ? { title: 'W1 wakes up & tries stale write with tok=1 → REJECTED by storage!', w1: 'STALE WRITE BLOCKED (1 < 2)', w2: 'DONE', leaseOwner: 'none', highToken: 2, log: [...base[1].log, 'model_call(3) [tok=2]', 'tool_result(3, k3) [tok=2]', 'completed'], toolExecs: 3, corrupted: false, blocked: 1 }
      : { title: 'W1 wakes up & writes with stale tok=1 → CORRUPTS STATE / DUPLICATE!', w1: 'CORRUPTED STATE (no fence!)', w2: 'DONE', leaseOwner: 'W2 (tok=2)', highToken: 2, log: [...base[1].log, 'model_call(3) [tok=2]', 'tool_result(3, k3)', 'OVERWRITE step 3 [ZOMBIE W1!]'], toolExecs: 4, corrupted: true, blocked: 0 },
  ]
}

export function AgentRuntimeStepper() {
  const [mode, setMode] = useState<Mode>('split-fence')
  const frames = useMemo(() => buildFrames(mode), [mode])
  const player = usePlayer(frames.length, { fps: 1 })
  const f = frames[Math.min(player.i, frames.length - 1)]

  return (
    <Widget
      title="Durable Agent Runtime: Crash Replay & Fencing Token Stepper"
      onReset={() => {
        setMode('split-fence')
        player.reset()
      }}
      caption="Storage enforces token >= highWaterToken on every write. Without fencing, a GC-paused worker wakes up and overwrites state or duplicates a tool call."
    >
      <Controls>
        <Segmented
          label="Fault scenario"
          value={mode}
          onChange={(v) => {
            setMode(v)
            player.reset()
          }}
          options={[
            { value: 'normal', label: 'Normal' },
            { value: 'crash', label: 'Worker crash' },
            { value: 'split-nofence', label: 'Split-brain (NO fence)' },
            { value: 'split-fence', label: 'Split-brain (FENCED)' },
          ]}
        />
      </Controls>
      <PlayerControls player={player} label={f.title} />

      <StatRow>
        <Stat label="Lease holder" value={f.leaseOwner} tone="accent" />
        <Stat label="High-water fence" value={`tok=${f.highToken}`} />
        <Stat label="Actual tool execs" value={`${f.toolExecs}`} tone={f.toolExecs > 3 ? 'bad' : 'good'} />
        <Stat label="Stale blocked" value={`${f.blocked}`} tone={f.blocked > 0 ? 'good' : 'accent'} />
        <Stat label="State integrity" value={f.corrupted ? 'CORRUPT' : 'EXACT'} tone={f.corrupted ? 'bad' : 'good'} />
      </StatRow>

      <div className="grid gap-3 md:grid-cols-3">
        <div className={`rounded-lg border p-3 text-xs ${f.corrupted ? 'border-bad bg-bad/10' : 'border-line bg-sunk/50'}`}>
          <div className="font-mono font-bold">Worker-1</div>
          <div className="mt-1 font-mono text-[11px]">{f.w1}</div>
        </div>
        <div className="rounded-lg border border-line bg-sunk/50 p-3 text-xs">
          <div className="font-mono font-bold">Worker-2</div>
          <div className="mt-1 font-mono text-[11px]">{f.w2}</div>
        </div>
        <div className="rounded-lg border border-line bg-sunk/50 p-3 text-xs">
          <div className="font-mono font-bold">Append-Only Event Log</div>
          <div className="mt-1 flex flex-col gap-0.5 font-mono text-[10px] text-accent">
            {f.log.map((e, i) => (
              <div key={i}>{i}: {e}</div>
            ))}
          </div>
        </div>
      </div>
    </Widget>
  )
}
