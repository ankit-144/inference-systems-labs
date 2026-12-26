import type { ReactNode } from 'react'

export function Widget({
  title,
  caption,
  onReset,
  children,
}: {
  title: ReactNode
  caption?: ReactNode
  onReset?: () => void
  children: ReactNode
}) {
  return (
    <figure className="not-prose neon-widget my-8 overflow-hidden rounded-xl border border-line bg-card xl:-mx-10 2xl:-mx-20">
      <figcaption className="flex items-center justify-between gap-4 border-b border-line bg-sunk/80 px-4 py-2.5">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <span className="inline-block h-2 w-2 rounded-full bg-accent shadow-[0_0_8px_var(--accent)]" />
          {title}
        </span>
        {onReset && (
          <button
            onClick={onReset}
            className="rounded-md border border-line bg-card px-2 py-0.5 text-xs text-muted hover:border-accent hover:text-fg"
          >
            ↺ Reset
          </button>
        )}
      </figcaption>
      <div className="flex flex-col gap-4 p-4">{children}</div>
      {caption && (
        <div className="border-t border-line bg-sunk/40 px-4 py-2.5 text-xs leading-relaxed text-muted">
          {caption}
        </div>
      )}
    </figure>
  )
}

export function Stat({
  label,
  value,
  tone,
  hint,
}: {
  label: ReactNode
  value: ReactNode
  tone?: 'good' | 'bad' | 'warn' | 'accent'
  hint?: ReactNode
}) {
  const c = tone ? { good: 'text-good', bad: 'text-bad', warn: 'text-warn', accent: 'text-accent' }[tone] : 'text-fg'
  return (
    <div className="min-w-24 flex-1 rounded-lg border border-line bg-sunk/60 px-3 py-2">
      <div className="text-[10px] font-semibold tracking-wider text-muted uppercase">{label}</div>
      <div className={`font-mono text-lg font-semibold tabular-nums ${c}`}>{value}</div>
      {hint && <div className="text-[11px] text-muted">{hint}</div>}
    </div>
  )
}

export function StatRow({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>
}
