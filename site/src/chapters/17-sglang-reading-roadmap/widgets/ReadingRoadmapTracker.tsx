import { useState } from 'react'
import { Controls, Segmented, Toggle, Widget, useLocalState } from '@kit'

interface WeekSpec {
  week: number
  title: string
  cudaNeeded: boolean
  chapterSlug: string
  chapterLabel: string
  items: { id: string; text: string }[]
}

const WEEKS: WeekSpec[] = [
  {
    week: 1,
    title: 'Week 1 · Request Intake & IPC Loop',
    cudaNeeded: false,
    chapterSlug: 'capstone-miniserve',
    chapterLabel: 'Ch 03 / Ch 12',
    items: [
      { id: 'w1-1', text: 'Trace OpenAIServingChat.handle_request → TokenizerManager → ZMQ → Scheduler' },
      { id: 'w1-2', text: 'Explain why DetokenizerManager runs in its own subprocess' },
      { id: 'w1-3', text: 'List how ReqState correlates streaming SSE chunks back to the caller' },
      { id: 'w1-4', text: 'Compare io_struct.py msgpack structs against miniserve’s Job channel' },
    ],
  },
  {
    week: 2,
    title: 'Week 2 · Scheduler, Policy & Chunked Prefill',
    cudaNeeded: false,
    chapterSlug: 'chunked-prefill',
    chapterLabel: 'Ch 03 / Ch 06',
    items: [
      { id: 'w2-1', text: 'Walk through Scheduler.event_loop_overlap and how it hides CPU scheduling' },
      { id: 'w2-2', text: 'Trace PrefillAdder chunk budgeting vs pkg/sim’s TokenBudget' },
      { id: 'w2-3', text: 'Run test_schedule_policy.py on CPU and verify aging prevents starvation' },
      { id: 'w2-4', text: 'Explain retract_all / preemption flow when KV slots run dry' },
    ],
  },
  {
    week: 3,
    title: 'Week 3 · MemCache, Allocators & RadixCache',
    cudaNeeded: false,
    chapterSlug: 'prefix-cache',
    chapterLabel: 'Ch 04 / Ch 05',
    items: [
      { id: 'w3-1', text: 'Map all 6 layers in mem_cache/README.md (allocation → storage)' },
      { id: 'w3-2', text: 'Compare RadixCache edge splitting + locking with pkg/radix' },
      { id: 'w3-3', text: 'Run test_radix_cache_unit.py and inspect an eviction case' },
      { id: 'w3-4', text: 'Explain --enable-unified-memory pending-free vs logical-state rules' },
    ],
  },
  {
    week: 4,
    title: 'Week 4 · ModelRunner, ForwardBatch & Attention',
    cudaNeeded: true,
    chapterSlug: 'gpu-roofline',
    chapterLabel: 'Ch 01 / Ch 02 / Ch 08',
    items: [
      { id: 'w4-1', text: 'Trace ScheduleBatch → ForwardBatch.init_new → ForwardMode' },
      { id: 'w4-2', text: 'Read AttentionBackend abstract hooks in base_attn_backend.py' },
      { id: 'w4-3', text: 'Inspect how GrammarManager masks logits before Sampler.forward' },
      { id: 'w4-4', text: 'Locate FP8/AWQ/GPTQ implementations under layers/quantization/' },
    ],
  },
  {
    week: 5,
    title: 'Week 5 · P/D Disaggregation & sgl-router (Rust)',
    cudaNeeded: false,
    chapterSlug: 'disaggregation-routing',
    chapterLabel: 'Ch 09 / Ch 15',
    items: [
      { id: 'w5-1', text: 'Read sgl-router/ARCHITECTURE.md (--chat-routing reorg flow)' },
      { id: 'w5-2', text: 'Compare cache_aware balanced mode formula vs pkg/fleet’s PrefixAffinity' },
      { id: 'w5-3', text: 'Trace PrefillBootstrapQueue → DecodeReqToTokenPool handshake' },
      { id: 'w5-4', text: 'Inspect sgl-kv-indexer/proto/kv_indexer.proto gRPC contract' },
    ],
  },
  {
    week: 6,
    title: 'Week 6 · Observability, Speculative, LoRA & EPLB',
    cudaNeeded: false,
    chapterSlug: 'observability-evals-failures',
    chapterLabel: 'Ch 07 / Ch 10',
    items: [
      { id: 'w6-1', text: 'Run test_scheduler_stage_metrics.py and trace SchedulerStageMetricsRecorder' },
      { id: 'w6-2', text: 'Inspect ServerArgs + arg_groups/fields/observability.py flags' },
      { id: 'w6-3', text: 'Read BaseSpecWorker contract & compare rejection sampling to pkg/spec' },
      { id: 'w6-4', text: 'Pick 1 concrete starter PR from Chapter 18 & verify its unit test' },
    ],
  },
]

export function ReadingRoadmapTracker() {
  const [checked, setChecked] = useLocalState<Record<string, boolean>>('isl:sglang:checklist', {})
  const [weekFilter, setWeekFilter] = useState<number>(0)
  const [backendOnly, setBackendOnly] = useState<boolean>(false)

  const totalItems = WEEKS.reduce((s, w) => s + w.items.length, 0)
  const doneCount = WEEKS.reduce((s, w) => s + w.items.filter((it) => checked[it.id]).length, 0)
  const pct = Math.round((100 * doneCount) / totalItems)

  const shown = WEEKS.filter((w) => (weekFilter === 0 || w.week === weekFilter) && (!backendOnly || !w.cudaNeeded))

  return (
    <Widget
      title="6-Week SGLang Reading Progress Tracker"
      onReset={() => {
        setChecked({})
        setWeekFilter(0)
        setBackendOnly(false)
      }}
      caption="Progress is saved locally in your browser (localStorage). Filter to Backend-only to skip Week 4’s GPU/kernel-heavy reading until you want it."
    >
      <Controls>
        <Segmented
          label="Week"
          value={weekFilter}
          onChange={setWeekFilter}
          options={[
            { value: 0, label: 'All' },
            ...WEEKS.map((w) => ({ value: w.week, label: `W${w.week}` })),
          ]}
        />
        <Toggle label="Backend-only (No CUDA)" checked={backendOnly} onChange={setBackendOnly} />
      </Controls>

      <div>
        <div className="mb-1 flex justify-between font-mono text-[11px] text-muted">
          <span>Mastery progress</span>
          <span className="text-good">{doneCount}/{totalItems} checkpoints ({pct}%)</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-sunk">
          <div className="h-full bg-good transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {shown.map((w) => {
          const wDone = w.items.filter((it) => checked[it.id]).length
          return (
            <div key={w.week} className="rounded-lg border border-line bg-sunk/50 p-3">
              <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-fg">{w.title}</span>
                <span className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] ${w.cudaNeeded ? 'border-bad/40 bg-bad/10 text-bad' : 'border-good/40 bg-good/10 text-good'}`}>
                  {w.cudaNeeded ? 'GPU/CUDA' : 'No CUDA'}
                </span>
              </div>
              <div className="mb-2 flex justify-between font-mono text-[10px] text-muted">
                <span>{wDone}/{w.items.length} done</span>
                <a href={`#/chapter/${w.chapterSlug}`} className="text-accent hover:underline">
                  {w.chapterLabel} →
                </a>
              </div>
              <div className="flex flex-col gap-1.5">
                {w.items.map((it) => (
                  <label key={it.id} className="flex cursor-pointer items-start gap-2 text-xs text-fg/90">
                    <input
                      type="checkbox"
                      checked={!!checked[it.id]}
                      onChange={(e) => setChecked({ ...checked, [it.id]: e.target.checked })}
                      className="mt-0.5 accent-[var(--good)]"
                    />
                    <span className={checked[it.id] ? 'text-muted line-through' : ''}>{it.text}</span>
                  </label>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </Widget>
  )
}
