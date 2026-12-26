import { useState } from 'react'
import { Button, Controls, Segmented, Stat, StatRow, Widget, series } from '@kit'
import { PagedKVSim } from '../../../sim/engine'

const TOTAL_BLOCKS = 24

function makeInitial(bs: number) {
  const s = new PagedKVSim(TOTAL_BLOCKS, bs)
  s.allocate(Math.round(bs * 2.5))
  s.allocate(Math.round(bs * 1.5))
  return s
}

export function PagedKVVisualizer() {
  const [blockSize, setBlockSize] = useState<number>(4)
  const [sim, setSim] = useState<PagedKVSim>(() => makeInitial(4))

  const update = (fn: (draft: PagedKVSim) => void) => {
    const d = sim.clone()
    fn(d)
    setSim(d)
  }

  const stats = sim.stats()
  const seqList = [...sim.seqs.values()]
  // Contiguous comparison: assume max reservation = 4 * blockSize per seq
  const contigReserve = blockSize * 4
  const contigMaxSeqs = Math.floor((TOTAL_BLOCKS * blockSize) / contigReserve)

  return (
    <Widget
      title="Paged KV Allocator, Block Tables & Copy-on-Write"
      onReset={() => setSim(makeInitial(blockSize))}
      caption="Click Fork (COW) to share physical blocks with ref++ (zero copies!). Then click +Token on a forked sequence to watch copy-on-write allocate a new block only for the shared tail."
    >
      <Controls>
        <Segmented
          label="Block size"
          value={blockSize}
          onChange={(v) => {
            setBlockSize(v)
            setSim(makeInitial(v))
          }}
          options={[2, 4, 8].map((v) => ({ value: v, label: `${v} tok` }))}
        />
        <Button variant="primary" onClick={() => update((d) => d.allocate(blockSize * 2 - 1))}>
          + Allocate seq ({blockSize * 2 - 1} tok)
        </Button>
        <Button
          onClick={() => update((d) => { const f = seqList[0]; if (f) d.append(f.id) })}
          disabled={!seqList.length}
        >
          + Token (Seq #{seqList[0]?.id ?? '-'})
        </Button>
        <Button
          onClick={() => update((d) => { const f = seqList[seqList.length - 1]; if (f) d.fork(f.id) })}
          disabled={!seqList.length}
        >
          Fork COW (Seq #{seqList[seqList.length - 1]?.id ?? '-'})
        </Button>
        <Button
          onClick={() => update((d) => { const f = seqList[0]; if (f) d.freeSeq(f.id) })}
          disabled={!seqList.length}
        >
          Free oldest
        </Button>
      </Controls>

      <StatRow>
        <Stat label="Used / Total blocks" value={`${stats.usedBlocks}/${TOTAL_BLOCKS}`} tone="accent" />
        <Stat label="Shared (ref > 1)" value={`${stats.sharedBlocks}`} tone="good" />
        <Stat label="Internal waste" value={`${(stats.internalWaste * 100).toFixed(1)}%`} tone={stats.internalWaste < 0.2 ? 'good' : 'warn'} />
        <Stat label="Contiguous cap" value={`${contigMaxSeqs} seqs`} tone="bad" hint={`reserve ${contigReserve} tok`} />
      </StatRow>

      <div className="rounded-md border border-line bg-sunk/70 px-3 py-1.5 font-mono text-xs text-accent">
        {sim.lastEvent}
      </div>

      <div>
        <div className="mb-1.5 text-[11px] font-semibold text-muted">Physical KV Block Pool ({TOTAL_BLOCKS} blocks × {blockSize} token slots)</div>
        <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
          {sim.blocks.map((b) => {
            const pct = (b.fill / blockSize) * 100
            const active = b.ref > 0
            return (
              <div
                key={b.phys}
                className={`relative overflow-hidden rounded-md border p-1.5 font-mono text-[10px] ${
                  active ? (b.ref > 1 ? 'border-accent' : 'border-line') : 'border-dashed border-line/60 opacity-45'
                }`}
                style={{ background: 'var(--sunk)' }}
              >
                <div
                  className="absolute right-0 bottom-0 left-0 opacity-35 transition-all"
                  style={{ height: `${pct}%`, background: active ? series[b.ownerColor % 6] : 'transparent' }}
                />
                <div className="relative flex justify-between">
                  <span className="font-bold">B{b.phys}</span>
                  {b.ref > 1 && <span className="rounded bg-accent/25 px-1 text-[9px] text-accent">r={b.ref}</span>}
                </div>
                <div className="relative mt-1 text-[9.5px] text-muted">
                  {active ? `${b.fill}/${blockSize}` : 'free'}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="rounded-lg border border-line bg-sunk/50 p-3">
        <div className="mb-2 text-[11px] font-semibold text-muted">Per-Sequence Logical → Physical Block Tables</div>
        <div className="flex flex-col gap-1.5">
          {seqList.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex min-w-28 items-center gap-1.5 font-mono font-semibold">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: series[s.color % 6] }} />
                Seq #{s.id} ({s.tokens}t)
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {s.blocks.map((b, li) => (
                  <span key={`${s.id}-${li}`} className="rounded border border-line bg-card px-1.5 py-0.5 font-mono text-[10px]">
                    L{li}→B{b}
                    {sim.blocks[b].ref > 1 ? '*' : ''}
                  </span>
                ))}
              </div>
              <button
                onClick={() => update((d) => d.append(s.id))}
                className="ml-auto rounded border border-line bg-card px-2 py-0.5 text-[10px] hover:border-accent"
              >
                +1 tok
              </button>
              <button
                onClick={() => update((d) => d.freeSeq(s.id))}
                className="rounded border border-line bg-card px-2 py-0.5 text-[10px] text-bad hover:border-bad"
              >
                free
              </button>
            </div>
          ))}
          {seqList.length === 0 && <div className="text-xs text-muted">No active sequences.</div>}
        </div>
      </div>
    </Widget>
  )
}
