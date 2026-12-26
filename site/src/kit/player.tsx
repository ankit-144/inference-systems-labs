import { useEffect, useRef, useState } from 'react'
import { Segmented } from './controls'

export function useTicker(cb: (dt: number) => void, running: boolean) {
  const ref = useRef(cb)
  ref.current = cb
  useEffect(() => {
    if (!running) return
    let raf = 0
    let last = performance.now()
    const loop = (t: number) => {
      ref.current(Math.min(0.1, (t - last) / 1000))
      last = t
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [running])
}

export function usePlayer(length: number, { fps = 2, loop = false, autoplay = false } = {}) {
  const [i, setI] = useState(0)
  const [playing, setPlaying] = useState(autoplay)
  const [speed, setSpeed] = useState(1)
  const acc = useRef(0)
  const last = Math.max(0, length - 1)
  useEffect(() => {
    if (i > last) setI(last)
  }, [i, last])
  useTicker(
    (dt) => {
      acc.current += dt * fps * speed
      if (acc.current < 1) return
      const n = Math.floor(acc.current)
      acc.current -= n
      setI((x) => {
        const y = x + n
        if (y <= last) return y
        if (loop) return y % length
        setPlaying(false)
        return last
      })
    },
    playing && length > 1,
  )
  return {
    i,
    length,
    playing,
    speed,
    setSpeed,
    seek: (x: number) => setI(Math.max(0, Math.min(last, x))),
    step: (d: number) => {
      setPlaying(false)
      setI((x) => Math.max(0, Math.min(last, x + d)))
    },
    toggle: () => {
      if (!playing && i >= last) setI(0)
      setPlaying(!playing)
    },
    reset: () => {
      setPlaying(false)
      setI(0)
    },
    atEnd: i >= last,
  }
}
export type Player = ReturnType<typeof usePlayer>

const btn = 'rounded-md border border-line bg-card px-2 py-1 text-xs hover:border-accent hover:bg-sunk disabled:opacity-40'

export function PlayerControls({ player: p, label }: { player: Player; label?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button className={btn} onClick={p.reset} title="Restart">
          ⏮
        </button>
        <button className={btn} onClick={() => p.step(-1)} disabled={p.i === 0} title="Step back">
          ◀
        </button>
        <button className={`${btn} min-w-16 font-semibold text-accent`} onClick={p.toggle}>
          {p.playing ? '❚❚ Pause' : p.atEnd ? '↻ Replay' : '▶ Play'}
        </button>
        <button className={btn} onClick={() => p.step(1)} disabled={p.atEnd} title="Step forward">
          ▶
        </button>
        <input
          type="range"
          className="min-w-32 flex-1"
          min={0}
          max={Math.max(0, p.length - 1)}
          value={p.i}
          onChange={(e) => p.seek(+e.target.value)}
        />
        <span className="font-mono text-xs text-muted tabular-nums">
          {p.i + 1}/{p.length}
        </span>
        <Segmented
          options={[0.5, 1, 2, 4].map((s) => ({ value: s, label: `${s}×` }))}
          value={p.speed}
          onChange={p.setSpeed}
        />
      </div>
      {label && <div className="min-h-5 text-xs text-muted">{label}</div>}
    </div>
  )
}
