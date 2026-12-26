import { useMemo, useState } from 'react'
import { Controls, PlayerControls, Segmented, Widget, usePlayer } from '@kit'
import { PD_TRACE, SGLANG_EDGES, SGLANG_NODES, UNIFIED_TRACE, type SGLangNode } from '../../../sim/sglang'

const NW = 196
const NH = 74
const COL_X = [24, 250, 476, 702]
const ROW_Y = [28, 166, 304]

const center = (n: SGLangNode) => ({ x: COL_X[n.col] + NW / 2, y: ROW_Y[n.row] + NH / 2 })

function edgePath(a: SGLangNode, b: SGLangNode): { d: string; lx: number; ly: number } {
  const ca = center(a)
  const cb = center(b)
  // Orthogonal-ish curved Bezier avoiding text centers cleanly
  if (a.row === b.row) {
    const dir = cb.x > ca.x ? 1 : -1
    const x1 = ca.x + dir * (NW / 2)
    const x2 = cb.x - dir * (NW / 2)
    const yOff = Math.abs(b.col - a.col) > 1 ? -46 : 0
    const cy = ca.y + yOff
    return {
      d: `M${x1},${ca.y} Q${(x1 + x2) / 2},${cy} ${x2},${cb.y}`,
      lx: (x1 + x2) / 2,
      ly: cy + (yOff < 0 ? 12 : -7),
    }
  }
  if (a.col === b.col) {
    const dir = cb.y > ca.y ? 1 : -1
    const y1 = ca.y + dir * (NH / 2)
    const y2 = cb.y - dir * (NH / 2)
    return {
      d: `M${ca.x},${y1} L${cb.x},${y2}`,
      lx: ca.x + 4,
      ly: (y1 + y2) / 2,
    }
  }
  // Diagonal neighbor: exit bottom/top edge near target side
  const dirY = cb.y > ca.y ? 1 : -1
  const x1 = ca.x + (cb.x > ca.x ? 26 : -26)
  const y1 = ca.y + dirY * (NH / 2)
  const x2 = cb.x + (cb.x > ca.x ? -26 : 26)
  const y2 = cb.y - dirY * (NH / 2)
  const midY = (y1 + y2) / 2
  return {
    d: `M${x1},${y1} C${x1},${midY} ${x2},${midY} ${x2},${y2}`,
    lx: (x1 + x2) / 2,
    ly: midY - 4,
  }
}

function gpuBadge(gpu: SGLangNode['gpu']) {
  if (gpu === 'no-cuda') return { bg: 'bg-good/15 text-good border-good/40', stroke: 'var(--good)' }
  if (gpu === 'mixed') return { bg: 'bg-warn/15 text-warn border-warn/40', stroke: 'var(--warn)' }
  return { bg: 'bg-bad/15 text-bad border-bad/40', stroke: 'var(--bad)' }
}

export function SGLangDepGraph() {
  const [mode, setMode] = useState<'explore' | 'unified' | 'pd'>('explore')
  const [filter, setFilter] = useState<'all' | 'no-cuda' | 'gpu'>('all')
  const [selectedId, setSelectedId] = useState<string>('scheduler')

  const trace = mode === 'pd' ? PD_TRACE : UNIFIED_TRACE
  const player = usePlayer(trace.length, { fps: 1 })
  const step = mode === 'explore' ? null : trace[Math.min(player.i, trace.length - 1)]

  const byId = useMemo(() => new Map(SGLANG_NODES.map((n) => [n.id, n])), [])
  const selected = byId.get(selectedId) ?? SGLANG_NODES[0]

  const isEdgeActive = (from: string, to: string) =>
    step ? step.activeEdges.some(([f, t]) => f === from && t === to) : false

  const isNodeVisible = (n: SGLangNode) => {
    if (filter === 'all') return true
    if (filter === 'no-cuda') return n.gpu === 'no-cuda'
    return n.gpu === 'gpu' || n.gpu === 'mixed'
  }

  return (
    <Widget
      title="Interactive SGLang Module Dependency Graph & Request Lifecycle"
      onReset={() => {
        setMode('explore')
        setFilter('all')
        setSelectedId('scheduler')
        player.reset()
      }}
      caption="Built from local clone ~/dev/sglang (commit 30e076faf2, 2026-11-23). Click any node to open its reading note, or switch to Trace Unified / Trace P/D to step through an end-to-end request."
    >
      <Controls>
        <Segmented
          label="Mode"
          value={mode}
          onChange={(v) => {
            setMode(v)
            player.reset()
            if (v === 'unified') setSelectedId('router')
            if (v === 'pd') setSelectedId('disagg')
          }}
          options={[
            { value: 'explore', label: 'Explore Graph' },
            { value: 'unified', label: 'Trace Unified Request' },
            { value: 'pd', label: 'Trace P/D Disaggregated' },
          ]}
        />
        <Segmented
          label="Filter"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All (12)' },
            { value: 'no-cuda', label: 'Backend / No CUDA' },
            { value: 'gpu', label: 'GPU / Mixed' },
          ]}
        />
      </Controls>

      {mode !== 'explore' && step && (
        <div className="rounded-lg border border-accent/40 bg-accent/5 p-3">
          <PlayerControls player={player} label={<span><b className="text-accent">{step.title}</b> — {step.detail}</span>} />
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-line bg-sunk/60 p-2">
        <svg viewBox="0 0 922 408" className="min-w-[740px] w-full">
          <defs>
            <marker id="sg-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
              <polygon points="0 0, 7 3.5, 0 7" fill="var(--muted)" />
            </marker>
            <marker id="sg-arrow-hot" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
              <polygon points="0 0, 8 4, 0 8" fill="var(--accent)" />
            </marker>
          </defs>

          {/* Row lane labels */}
          <text x="24" y="16" fontSize="9.5" fontFamily="monospace" fill="var(--muted)">
            FRONTEND &amp; IPC PROCESSES (NO CUDA)
          </text>
          <text x="24" y="154" fontSize="9.5" fontFamily="monospace" fill="var(--muted)">
            CONTROL PLANE, SCHEDULER &amp; KV MEMORY
          </text>
          <text x="24" y="292" fontSize="9.5" fontFamily="monospace" fill="var(--muted)">
            EXECUTION, KERNELS, SAMPLING &amp; EXTENSIONS
          </text>

          {/* Edges */}
          {SGLANG_EDGES.map((e) => {
            const a = byId.get(e.from)
            const b = byId.get(e.to)
            if (!a || !b) return null
            const { d } = edgePath(a, b)
            const active = isEdgeActive(e.from, e.to)
            const touchedSelected = mode === 'explore' && (e.from === selectedId || e.to === selectedId)
            const highlight = active || touchedSelected
            const dim = (step && !active) || (filter !== 'all' && (!isNodeVisible(a) || !isNodeVisible(b)))
            return (
              <path
                key={`${e.from}-${e.to}`}
                d={d}
                fill="none"
                opacity={dim ? 0.16 : highlight ? 1 : 0.55}
                stroke={highlight ? 'var(--accent)' : e.kind === 'pd' ? 'var(--warn)' : e.kind === 'data' ? 'var(--good)' : 'var(--muted)'}
                strokeWidth={highlight ? 2.6 : 1.4}
                strokeDasharray={e.kind === 'pd' || e.kind === 'control' ? '5 4' : undefined}
                markerEnd={highlight ? 'url(#sg-arrow-hot)' : 'url(#sg-arrow)'}
              />
            )
          })}

          {/* Nodes */}
          {SGLANG_NODES.map((n) => {
            const x = COL_X[n.col]
            const y = ROW_Y[n.row]
            const active = step ? step.activeNodes.includes(n.id) : false
            const isSel = n.id === selectedId
            const vis = isNodeVisible(n)
            const badge = gpuBadge(n.gpu)
            const opacity = !vis ? 0.2 : step && !active ? 0.35 : 1
            return (
              <g
                key={n.id}
                role="button"
                aria-label={n.label}
                transform={`translate(${x},${y})`}
                onClick={() => setSelectedId(n.id)}
                style={{ cursor: 'pointer', opacity }}
              >
                <rect
                  width={NW}
                  height={NH}
                  rx="10"
                  fill="var(--card)"
                  stroke={isSel || active ? 'var(--accent)' : badge.stroke}
                  strokeWidth={isSel || active ? 2.4 : 1.2}
                />
                <circle cx="13" cy="18" r="4" fill={badge.stroke} />
                <text x="23" y="21" fontSize="11.5" fontWeight="700" fill="var(--fg)">
                  {n.label}
                </text>
                <text x="12" y="39" fontSize="9.5" fill="var(--muted)">
                  {n.subtitle}
                </text>
                <text x="12" y="58" fontSize="8.8" fontFamily="monospace" fill="var(--accent)">
                  {n.gpuLabel}
                </text>
              </g>
            )
          })}

          {/* Top-layer edge label pills so labels never tuck behind node boxes */}
          {SGLANG_EDGES.map((e) => {
            if (!e.label) return null
            const a = byId.get(e.from)
            const b = byId.get(e.to)
            if (!a || !b) return null
            const active = isEdgeActive(e.from, e.to)
            const touchedSelected = mode === 'explore' && (e.from === selectedId || e.to === selectedId)
            const highlight = active || touchedSelected
            if (!highlight) return null
            const { lx, ly } = edgePath(a, b)
            const pw = e.label.length * 5.6 + 10
            return (
              <g key={`lbl-${e.from}-${e.to}`} style={{ pointerEvents: 'none' }}>
                <rect
                  x={lx - pw / 2}
                  y={ly - 9}
                  width={pw}
                  height={14}
                  rx="4"
                  fill="var(--sunk)"
                  stroke="var(--accent)"
                  strokeWidth="0.9"
                />
                <text
                  x={lx}
                  y={ly + 1}
                  textAnchor="middle"
                  fontSize="8.2"
                  fontFamily="monospace"
                  fill="var(--accent)"
                >
                  {e.label}
                </text>
              </g>
            )
          })}
        </svg>
      </div>

      {/* Selected node reading note */}
      <div className="rounded-xl border border-line bg-sunk/60 p-4 text-xs leading-relaxed">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-fg">{selected.label}</span>
            <span className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${gpuBadge(selected.gpu).bg}`}>
              {selected.gpuLabel}
            </span>
            <span className="font-mono text-[10.5px] text-muted">{selected.sizeStat}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={`#/chapter/${selected.chapterSlug}`}
              className="rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-accent hover:bg-accent/20"
            >
              {selected.chapterLabel} →
            </a>
            <a
              href={`#/chapter/sglang-reading-roadmap`}
              className="rounded-md border border-line bg-card px-2.5 py-1 font-mono text-[11px] text-muted hover:border-accent hover:text-fg"
            >
              Week {selected.week} in roadmap →
            </a>
          </div>
        </div>
        <p className="mt-2 text-fg/90">{selected.note}</p>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <div>
            <div className="mb-1 font-mono text-[10px] font-bold tracking-wider text-muted uppercase">Verified files</div>
            <ul className="space-y-0.5 font-mono text-[10.5px] text-accent">
              {selected.files.map((f) => (
                <li key={f} className="break-all">{f}</li>
              ))}
            </ul>
          </div>
          <div>
            <div className="mb-1 font-mono text-[10px] font-bold tracking-wider text-muted uppercase">Key classes / funcs</div>
            <div className="flex flex-wrap gap-1">
              {selected.symbols.map((s) => (
                <span key={s} className="rounded border border-line bg-card px-1.5 py-0.5 font-mono text-[10px]">
                  {s}
                </span>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1 font-mono text-[10px] font-bold tracking-wider text-muted uppercase">Key CLI flags</div>
            <div className="flex flex-wrap gap-1">
              {selected.flags.map((fl) => (
                <span key={fl} className="rounded border border-good/30 bg-good/10 px-1.5 py-0.5 font-mono text-[10px] text-good">
                  {fl}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Widget>
  )
}
