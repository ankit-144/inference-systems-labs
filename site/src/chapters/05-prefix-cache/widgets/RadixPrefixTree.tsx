import { useState } from 'react'
import { Button, Controls, Slider, Stat, StatRow, Toggle, Widget } from '@kit'
import { RadixSim, type RadixNode } from '../../../sim/engine'

const PRESETS: Record<string, string[]> = {
  'RAG A': ['SYS', 'SAFE', 'TOOLS', 'RAG_DOC_1', 'Q1', 'A1'],
  'RAG B': ['SYS', 'SAFE', 'TOOLS', 'RAG_DOC_1', 'Q2', 'A2'],
  'Agent C': ['SYS', 'SAFE', 'TOOLS', 'SCHEMA', 'STEP1', 'STEP2'],
  'Chat 1': ['SYS', 'CHAT', 'U1', 'M1', 'U2'],
  'Chat 2': ['SYS', 'CHAT', 'U1', 'M1', 'U2', 'M2', 'U3'],
}

function makeInitial() {
  const t = new RadixSim(20)
  t.insert(PRESETS['RAG A'], true)
  t.insert(PRESETS['RAG B'])
  t.insert(PRESETS['Agent C'])
  return t
}

function layoutTree(root: RadixNode) {
  const nodes: { node: RadixNode; x: number; y: number; px?: number; py?: number }[] = []
  let leafX = 0
  const assign = (n: RadixNode, depth: number): number => {
    if (n.children.length === 0) {
      const x = leafX++
      nodes.push({ node: n, x, y: depth })
      return x
    }
    const xs = n.children.map((c) => assign(c, depth + 1))
    const x = xs.reduce((a, b) => a + b, 0) / xs.length
    nodes.push({ node: n, x, y: depth })
    return x
  }
  assign(root, 0)
  const pos = new Map(nodes.map((d) => [d.node.id, { x: d.x, y: d.y }]))
  const edges: { from: { x: number; y: number }; to: { x: number; y: number }; node: RadixNode }[] = []
  const walk = (n: RadixNode) => {
    const p = pos.get(n.id)!
    for (const c of n.children) {
      edges.push({ from: p, to: pos.get(c.id)!, node: c })
      walk(c)
    }
  }
  walk(root)
  const maxX = Math.max(1, leafX - 1)
  const maxY = Math.max(1, ...nodes.map((n) => n.y))
  return { nodes, edges, maxX, maxY }
}

export function RadixPrefixTree() {
  const [sim, setSim] = useState<RadixSim>(() => makeInitial())
  const [, bump] = useState(0)
  const [pinNew, setPinNew] = useState(false)
  const [cap, setCap] = useState(20)

  const mutate = (fn: (t: RadixSim) => void) => {
    fn(sim)
    bump((x) => x + 1)
  }

  const { nodes, edges, maxX, maxY } = layoutTree(sim.root)
  const W = 720
  const H = 260
  const px = (x: number) => 70 + (maxX === 0 ? (W - 140) / 2 : (x / maxX) * (W - 140))
  const py = (y: number) => 30 + (y / Math.max(1, maxY)) * (H - 64)
  const hitRate = sim.totalPromptToks > 0 ? (100 * sim.hitToks) / sim.totalPromptToks : 0

  return (
    <Widget
      title="RadixAttention Prefix Tree (Edge Splitting, Pinning & LRU Eviction)"
      onReset={() => {
        setCap(20)
        setSim(makeInitial())
      }}
      caption="Edges store compressed token runs. Inserting a prompt that shares half an edge splits it in place. Pinned nodes (🔒) cannot be evicted while a request is reading their KV blocks."
    >
      <Controls>
        {Object.entries(PRESETS).map(([label, toks]) => (
          <Button key={label} variant="primary" onClick={() => mutate((t) => t.insert(toks, pinNew))}>
            + {label}
          </Button>
        ))}
        <Button onClick={() => mutate((t) => t.unpinAll())}>Unpin all</Button>
        <Toggle label="Pin inserted" checked={pinNew} onChange={setPinNew} />
      </Controls>
      <Controls>
        <Slider
          label="Cache capacity (tokens)"
          value={cap}
          onChange={(v) => {
            setCap(v)
            mutate((t) => t.setCapacity(v))
          }}
          min={6}
          max={40}
          format={(v) => `${v} tok`}
        />
      </Controls>

      <StatRow>
        <Stat label="Cached / Cap" value={`${sim.size}/${cap}`} tone={sim.size > cap ? 'warn' : 'accent'} />
        <Stat label="Prefix hit rate" value={`${hitRate.toFixed(1)}%`} tone="good" />
        <Stat label="Saved prefill tok" value={`${sim.hitToks}`} tone="good" />
        <Stat label="Evicted tok" value={`${sim.evicted}`} tone="warn" />
      </StatRow>

      <div className="rounded-md border border-line bg-sunk/70 px-3 py-1.5 font-mono text-xs text-accent">
        {sim.lastMsg}
      </div>

      <div className="overflow-x-auto rounded-lg border border-line bg-sunk/50 p-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[560px] w-full">
          {edges.map((e) => {
            const x1 = px(e.from.x)
            const y1 = py(e.from.y)
            const x2 = px(e.to.x)
            const y2 = py(e.to.y)
            const mx = (x1 + x2) / 2
            const my = (y1 + y2) / 2
            const label = e.node.edge.join('→')
            return (
              <g key={e.node.id}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={e.node.pinned ? 'var(--warn)' : 'var(--accent)'}
                  strokeWidth={e.node.pinned ? 2.5 : 1.8}
                  strokeOpacity="0.8"
                />
                <rect x={mx - Math.min(72, label.length * 3.6 + 8)} y={my - 9} width={Math.min(144, label.length * 7.2 + 16)} height={16} rx={4} fill="var(--card)" stroke="var(--line)" />
                <text x={mx} y={my + 2.5} textAnchor="middle" fontSize="8.5" fontFamily="monospace" fill="var(--fg)">
                  {label.length > 22 ? label.slice(0, 20) + '…' : label}
                </text>
              </g>
            )
          })}
          {nodes.map((d) => {
            const cx = px(d.x)
            const cy = py(d.y)
            const isRoot = d.node.id === 0
            return (
              <g key={d.node.id}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={isRoot ? 13 : 10}
                  fill={isRoot ? 'var(--accent)' : d.node.pinned ? 'var(--warn)' : 'var(--card)'}
                  stroke={d.node.pinned ? 'var(--warn)' : 'var(--accent)'}
                  strokeWidth="2"
                />
                <text
                  x={cx}
                  y={cy + 3}
                  textAnchor="middle"
                  fontSize="8"
                  fontWeight="bold"
                  fill={isRoot || d.node.pinned ? '#05080f' : 'var(--fg)'}
                >
                  {isRoot ? 'ROOT' : `t${d.node.last}`}
                </text>
                {d.node.pinned && (
                  <text x={cx + 12} y={cy - 8} fontSize="10" fill="var(--warn)">
                    🔒
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      </div>
    </Widget>
  )
}
