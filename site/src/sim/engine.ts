// Pure TypeScript simulators for chapters 03–06 (batching, paged KV, radix cache, chunked prefill).

export interface BatchReq {
  id: number
  prompt: number
  out: number
  arrival: number
}

export interface TimelineFrame {
  tick: number
  slots: (null | { id: number; phase: 'prefill' | 'decode'; rem: number })[]
  queued: number
  completed: number
}

export interface BatchSimResult {
  frames: TimelineFrame[]
  avgTTFT: number
  makespan: number
  slotUtil: number
  throughput: number
}

export function makeBatchWorkload(preset: 'straggler' | 'poisson' | 'uniform', stragglerLen: number, slots: number): BatchReq[] {
  if (preset === 'straggler') {
    const reqs: BatchReq[] = [{ id: 0, prompt: 1, out: stragglerLen, arrival: 0 }]
    for (let i = 1; i < slots; i++) reqs.push({ id: i, prompt: 1, out: 4, arrival: 0 })
    for (let i = slots; i < slots + 8; i++) reqs.push({ id: i, prompt: 1, out: 3, arrival: 1 })
    return reqs
  }
  if (preset === 'uniform') {
    return Array.from({ length: slots * 2 }, (_, i) => ({
      id: i,
      prompt: 1,
      out: 5,
      arrival: i < slots ? 0 : 2,
    }))
  }
  // deterministic heavy-tail
  const outs = [3, 18, 4, 2, 5, 14, 3, 2, 4, 10, 3, 5, 2, 16, 4, 3]
  return outs.map((o, i) => ({ id: i, prompt: 1, out: i === 1 ? stragglerLen : o, arrival: Math.floor(i / 3) }))
}

export function simulateBatching(reqs: BatchReq[], slots: number, mode: 'static' | 'continuous'): BatchSimResult {
  type State = { req: BatchReq; rem: number; firstTick: number; doneTick: number }
  const waiting: State[] = reqs.map((r) => ({ req: r, rem: r.out, firstTick: -1, doneTick: -1 }))
  const running: (State | null)[] = Array(slots).fill(null)
  const frames: TimelineFrame[] = []
  let tick = 0
  let completed = 0
  let busySlots = 0
  let totalSlots = 0
  let ttftSum = 0
  let outSum = 0

  while (tick < 120 && (waiting.length > 0 || running.some((s) => s !== null))) {
    // Admission
    const anyRunning = running.some((s) => s !== null)
    if (mode === 'continuous' || !anyRunning) {
      for (let i = 0; i < slots; i++) {
        if (running[i] !== null) continue
        const idx = waiting.findIndex((w) => w.req.arrival <= tick)
        if (idx >= 0) {
          const s = waiting.splice(idx, 1)[0]
          running[i] = s
        }
      }
    }
    frames.push({
      tick,
      slots: running.map((s) => (s ? { id: s.req.id, phase: s.firstTick < 0 ? 'prefill' : 'decode', rem: s.rem } : null)),
      queued: waiting.filter((w) => w.req.arrival <= tick).length,
      completed,
    })
    totalSlots += slots
    for (let i = 0; i < slots; i++) {
      const s = running[i]
      if (!s) continue
      busySlots++
      if (s.firstTick < 0) {
        s.firstTick = tick + 1
        ttftSum += s.firstTick - s.req.arrival
      }
      s.rem--
      outSum++
      if (s.rem <= 0) {
        s.doneTick = tick + 1
        running[i] = null
        completed++
      }
    }
    tick++
  }

  return {
    frames,
    avgTTFT: completed > 0 ? ttftSum / completed : 0,
    makespan: tick,
    slotUtil: totalSlots > 0 ? busySlots / totalSlots : 0,
    throughput: tick > 0 ? outSum / tick : 0,
  }
}

// Ch 04: Paged KV allocator
export interface PagedBlock {
  phys: number
  ref: number
  fill: number
  ownerColor: number
}

export interface PagedSeq {
  id: number
  tokens: number
  blocks: number[]
  color: number
  parent?: number
}

export class PagedKVSim {
  blocks: PagedBlock[]
  free: number[]
  seqs: Map<number, PagedSeq>
  blockSize: number
  total: number
  nextId = 1
  lastEvent = 'Initialized empty physical pool.'

  constructor(total = 32, blockSize = 4) {
    this.total = total
    this.blockSize = blockSize
    this.blocks = Array.from({ length: total }, (_, i) => ({ phys: i, ref: 0, fill: 0, ownerColor: -1 }))
    this.free = Array.from({ length: total }, (_, i) => total - 1 - i)
    this.seqs = new Map()
  }

  clone(): PagedKVSim {
    const c = new PagedKVSim(this.total, this.blockSize)
    c.blocks = this.blocks.map((b) => ({ ...b }))
    c.free = [...this.free]
    c.seqs = new Map([...this.seqs.entries()].map(([k, v]) => [k, { ...v, blocks: [...v.blocks] }]))
    c.nextId = this.nextId
    c.lastEvent = this.lastEvent
    return c
  }

  allocate(tokens: number): boolean {
    const need = Math.ceil(tokens / this.blockSize)
    if (need > this.free.length) {
      this.lastEvent = `OOM! Need ${need} blocks for ${tokens} tokens, only ${this.free.length} free.`
      return false
    }
    const id = this.nextId++
    const color = (id - 1) % 6
    const assigned: number[] = []
    let left = tokens
    for (let i = 0; i < need; i++) {
      const b = this.free.pop()!
      const f = Math.min(left, this.blockSize)
      this.blocks[b] = { phys: b, ref: 1, fill: f, ownerColor: color }
      assigned.push(b)
      left -= f
    }
    this.seqs.set(id, { id, tokens, blocks: assigned, color })
    this.lastEvent = `Allocated Seq #${id} (${tokens} tok → ${need} block${need > 1 ? 's' : ''}: [${assigned.join(', ')}]).`
    return true
  }

  append(id: number): boolean {
    const s = this.seqs.get(id)
    if (!s) return false
    const last = s.blocks[s.blocks.length - 1]
    if (last === undefined || this.blocks[last].fill === this.blockSize) {
      if (this.free.length === 0) {
        this.lastEvent = `OOM on Append to Seq #${id}! Trigger preemption.`
        return false
      }
      const nb = this.free.pop()!
      this.blocks[nb] = { phys: nb, ref: 1, fill: 1, ownerColor: s.color }
      s.blocks.push(nb)
      s.tokens++
      this.lastEvent = `Seq #${id} grew into new physical block #${nb}.`
      return true
    }
    if (this.blocks[last].ref > 1) {
      if (this.free.length === 0) {
        this.lastEvent = `OOM during COW for Seq #${id}! Trigger preemption.`
        return false
      }
      const nb = this.free.pop()!
      this.blocks[nb] = { phys: nb, ref: 1, fill: this.blocks[last].fill + 1, ownerColor: s.color }
      this.blocks[last].ref--
      s.blocks[s.blocks.length - 1] = nb
      s.tokens++
      this.lastEvent = `Copy-on-Write! Block #${last} was shared; copied to #${nb} for Seq #${id}.`
      return true
    }
    this.blocks[last].fill++
    s.tokens++
    this.lastEvent = `Appended 1 token to Seq #${id} (block #${last} fill ${this.blocks[last].fill}/${this.blockSize}).`
    return true
  }

  fork(parentId: number): boolean {
    const p = this.seqs.get(parentId)
    if (!p) return false
    const id = this.nextId++
    const color = (id - 1) % 6
    p.blocks.forEach((b) => this.blocks[b].ref++)
    this.seqs.set(id, { id, tokens: p.tokens, blocks: [...p.blocks], color, parent: parentId })
    this.lastEvent = `Forked Seq #${parentId} → Seq #${id}: 0 blocks copied! Shared ${p.blocks.length} blocks (ref++).`
    return true
  }

  freeSeq(id: number): boolean {
    const s = this.seqs.get(id)
    if (!s) return false
    for (const b of s.blocks) {
      this.blocks[b].ref--
      if (this.blocks[b].ref === 0) {
        this.blocks[b].fill = 0
        this.blocks[b].ownerColor = -1
        this.free.push(b)
      }
    }
    this.seqs.delete(id)
    this.lastEvent = `Freed Seq #${id} (${s.blocks.length} block refs released).`
    return true
  }

  stats() {
    let used = 0
    let stored = 0
    let shared = 0
    for (const b of this.blocks) {
      if (b.ref > 0) {
        used++
        stored += b.fill
        if (b.ref > 1) shared++
      }
    }
    const slotsTotal = this.total * this.blockSize
    const slotsUsed = used * this.blockSize
    return {
      usedBlocks: used,
      freeBlocks: this.free.length,
      sharedBlocks: shared,
      storedTokens: stored,
      slotsTotal,
      internalWaste: slotsUsed > 0 ? 1 - stored / slotsUsed : 0,
      util: slotsTotal > 0 ? stored / slotsTotal : 0,
    }
  }
}

// Ch 05: Radix tree prefix cache
export interface RadixNode {
  id: number
  edge: string[]
  children: RadixNode[]
  last: number
  pinned: boolean
}

export class RadixSim {
  root: RadixNode
  capacity: number
  size = 0
  clock = 0
  evicted = 0
  totalPromptToks = 0
  hitToks = 0
  nextId = 1
  lastMsg = 'Empty radix tree. Insert a prompt to cache its prefix.'

  constructor(capacity = 18) {
    this.capacity = capacity
    this.root = { id: 0, edge: [], children: [], last: 0, pinned: false }
  }

  private common(a: string[], b: string[]) {
    let i = 0
    const n = Math.min(a.length, b.length)
    while (i < n && a[i] === b[i]) i++
    return i
  }

  insert(tokens: string[], pin = false) {
    this.clock++
    this.totalPromptToks += tokens.length
    let n = this.root
    let i = 0
    let matched = 0
    let added = 0
    while (i < tokens.length) {
      const child = n.children.find((c) => c.edge[0] === tokens[i])
      if (!child) {
        const leaf: RadixNode = {
          id: this.nextId++,
          edge: tokens.slice(i),
          children: [],
          last: this.clock,
          pinned: pin,
        }
        n.children.push(leaf)
        added += leaf.edge.length
        break
      }
      const k = this.common(child.edge, tokens.slice(i))
      if (k < child.edge.length) {
        const rest: RadixNode = {
          id: this.nextId++,
          edge: child.edge.slice(k),
          children: child.children,
          last: child.last,
          pinned: child.pinned,
        }
        child.edge = child.edge.slice(0, k)
        child.children = [rest]
      }
      child.last = this.clock
      if (pin) child.pinned = true
      matched += k
      i += k
      n = child
    }
    this.hitToks += matched
    this.size += added
    const ev = this.evict()
    this.lastMsg = `Inserted ${tokens.length} tok · hit ${matched} · added ${added}${ev > 0 ? ` · evicted ${ev}` : ''}.`
  }

  setCapacity(cap: number) {
    this.capacity = cap
    const ev = this.evict()
    if (ev > 0) this.lastMsg = `Capacity lowered to ${cap} → evicted ${ev} LRU leaf tokens.`
  }

  unpinAll() {
    const walk = (n: RadixNode) => {
      n.pinned = false
      n.children.forEach(walk)
    }
    walk(this.root)
    const ev = this.evict()
    this.lastMsg = ev > 0 ? `Unpinned all nodes → evicted ${ev} LRU tokens.` : 'Unpinned all nodes.'
  }

  private evict(): number {
    let freed = 0
    while (this.size > this.capacity) {
      let victim: RadixNode | null = null
      let parent: RadixNode | null = null
      const scan = (n: RadixNode) => {
        for (const c of n.children) {
          if (c.children.length === 0 && !c.pinned) {
            if (!victim || c.last < victim.last) {
              victim = c
              parent = n
            }
          }
          scan(c)
        }
      }
      scan(this.root)
      if (!victim || !parent) break
      const p = parent as RadixNode
      const v = victim as RadixNode
      p.children = p.children.filter((x) => x.id !== v.id)
      this.size -= v.edge.length
      this.evicted += v.edge.length
      freed += v.edge.length
    }
    return freed
  }
}

// Ch 06: Chunked prefill scheduler
export interface ChunkStep {
  step: number
  decodeToks: number
  prefillToks: number
  stepMs: number
  itlMs: number
  remPrefill: number
}

export function simulateChunkedPrefill(
  decoders: number,
  promptLen: number,
  budget: number, // 0 = uncapped prefill-priority
): { steps: ChunkStep[]; maxITL: number; ttftMs: number; totalPrefillSteps: number } {
  // Approximate Llama-8B A100 step time (ms) from pkg/model
  const calcMs = (newToks: number, ctxToks: number) => {
    const comp = (newToks * 16e9) / (312e12 * 0.5) * 1e3
    const mem = (16e9 + ctxToks * 131072) / (2.039e12 * 0.8) * 1e3
    return Math.max(comp, mem) + 0.5
  }
  const steps: ChunkStep[] = []
  let rem = promptLen
  let prefilled = 0
  let tMs = 0
  let ttftMs = 0
  let maxITL = 0
  let stallAccum = 0

  for (let s = 0; s < 40; s++) {
    if (s === 0) {
      const dt = calcMs(decoders, decoders * 1024)
      tMs += dt
      maxITL = Math.max(maxITL, dt)
      steps.push({ step: s, decodeToks: decoders, prefillToks: 0, stepMs: dt, itlMs: dt, remPrefill: rem })
      continue
    }
    if (rem > 0) {
      if (budget === 0) {
        // Pre-Sarathi prefill-only stall step!
        const dt = calcMs(rem, prefilled)
        tMs += dt
        stallAccum += dt
        prefilled += rem
        rem = 0
        ttftMs = tMs
        maxITL = Math.max(maxITL, stallAccum)
        steps.push({ step: s, decodeToks: 0, prefillToks: prefilled, stepMs: dt, itlMs: stallAccum, remPrefill: 0 })
        continue
      }
      const dToks = Math.min(decoders, budget)
      const pToks = Math.min(rem, Math.max(0, budget - dToks))
      const dt = calcMs(dToks + pToks, decoders * 1024 + prefilled)
      tMs += dt
      prefilled += pToks
      rem -= pToks
      if (rem === 0) ttftMs = tMs
      maxITL = Math.max(maxITL, dt)
      steps.push({ step: s, decodeToks: dToks, prefillToks: pToks, stepMs: dt, itlMs: dt, remPrefill: rem })
    } else {
      const dt = calcMs(decoders + 1, (decoders + 1) * 1024)
      tMs += dt
      maxITL = Math.max(maxITL, dt)
      steps.push({ step: s, decodeToks: decoders + 1, prefillToks: 0, stepMs: dt, itlMs: dt, remPrefill: 0 })
      if (steps.filter((x) => x.remPrefill === 0 && x.prefillToks === 0).length >= 3) break
    }
  }
  return {
    steps,
    maxITL,
    ttftMs,
    totalPrefillSteps: steps.filter((x) => x.prefillToks > 0).length,
  }
}
