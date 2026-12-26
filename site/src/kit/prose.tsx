import { useState, type ReactNode } from 'react'
import { useLocalState } from './util'

const kinds = {
  why: { label: 'Why it matters', bar: 'border-accent', fg: 'text-accent' },
  real: { label: 'How real systems do it', bar: 'border-[var(--s2)]', fg: 'text-[var(--s2)]' },
  production: { label: 'In production', bar: 'border-warn', fg: 'text-warn' },
  break: { label: 'Failure mode', bar: 'border-bad', fg: 'text-bad' },
  note: { label: 'Note', bar: 'border-muted', fg: 'text-muted' },
  warn: { label: 'Careful', bar: 'border-warn', fg: 'text-warn' },
} as const

export function Callout({
  kind = 'note',
  title,
  children,
}: {
  kind?: keyof typeof kinds
  title?: ReactNode
  children: ReactNode
}) {
  const k = kinds[kind]
  return (
    <aside className={`my-6 rounded-r-lg border-l-4 ${k.bar} border-y border-r border-y-line/60 border-r-line/60 bg-card px-4 py-3 shadow-sm`}>
      <div className={`mb-1 text-xs font-bold tracking-wide uppercase ${k.fg}`}>{title ?? k.label}</div>
      <div className="text-[0.95em] [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">{children}</div>
    </aside>
  )
}

export function Predict({
  id,
  question,
  options,
  children,
}: {
  id: string
  question: ReactNode
  options?: string[]
  children: ReactNode
}) {
  const [pick, setPick] = useLocalState<string | null>(`isl:predict:${id}`, null)
  const [open, setOpen] = useState(pick !== null)
  return (
    <aside className="not-prose my-6 rounded-xl border border-dashed border-accent/60 bg-accent/5 p-4">
      <div className="mb-2 text-xs font-bold tracking-wider text-accent uppercase">Predict before you read</div>
      <div className="mb-3 text-[0.95em] leading-relaxed">{question}</div>
      {options && (
        <div className="mb-3 flex flex-wrap gap-2">
          {options.map((o) => (
            <button
              key={o}
              onClick={() => {
                setPick(o)
                setOpen(true)
              }}
              className={`rounded-md border px-3 py-1.5 text-left text-xs transition ${
                pick === o
                  ? 'border-accent bg-accent/25 font-semibold text-accent'
                  : 'border-line bg-card hover:border-accent'
              }`}
            >
              {o}
            </button>
          ))}
        </div>
      )}
      {!open ? (
        !options && (
          <button
            onClick={() => (setPick('?'), setOpen(true))}
            className="text-xs font-semibold text-accent hover:underline"
          >
            I have my guess — reveal answer →
          </button>
        )
      ) : (
        <div className="prose prose-sm max-w-none border-t border-accent/30 pt-3 dark:prose-invert">{children}</div>
      )}
    </aside>
  )
}

export function Measured({ source, children }: { source: ReactNode; children: ReactNode }) {
  return (
    <div className="my-6 rounded-lg border border-line bg-card/70 p-3">
      <div className="overflow-x-auto [&_table]:my-0">{children}</div>
      <div className="mt-2 border-t border-line pt-1.5 font-mono text-[11px] text-muted">
        Measured by Go code: <span className="text-accent">{source}</span>
      </div>
    </div>
  )
}

export function Prereq({ children }: { children: ReactNode }) {
  return (
    <aside className="my-6 rounded-lg border border-line bg-sunk/70 px-4 py-3 text-[0.95em]">
      <div className="mb-1 text-xs font-bold tracking-wide text-muted uppercase">Before this chapter</div>
      <div className="[&>*:first-child]:mt-0 [&>*:last-child]:mb-0">{children}</div>
    </aside>
  )
}
