import type { ReactNode } from 'react'

export function Controls({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-end gap-x-5 gap-y-3">{children}</div>
}

export function Slider({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  log = false,
  format = String,
}: {
  label: ReactNode
  value: number
  onChange: (v: number) => void
  min: number
  max: number
  step?: number
  log?: boolean
  format?: (v: number) => ReactNode
}) {
  const snap = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step))
  const pos = log ? Math.round((1000 * Math.log(value / min)) / Math.log(max / min)) : value
  const from = (p: number) => (log ? snap(min * Math.pow(max / min, p / 1000)) : p)
  return (
    <label className="flex min-w-44 flex-1 flex-col gap-1 text-xs">
      <span className="flex justify-between gap-3 text-muted">
        <span>{label}</span>
        <span className="font-mono text-fg tabular-nums">{format(value)}</span>
      </span>
      <input
        type="range"
        min={log ? 0 : min}
        max={log ? 1000 : max}
        step={log ? 1 : step}
        value={pos}
        onChange={(e) => onChange(from(+e.target.value))}
      />
    </label>
  )
}

export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label?: ReactNode
  options: readonly (T | { value: T; label: ReactNode })[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <div className="flex flex-col gap-1 text-xs">
      {label && <span className="text-muted">{label}</span>}
      <div className="inline-flex flex-wrap rounded-lg border border-line bg-sunk p-0.5">
        {options.map((o) => {
          const v = typeof o === 'object' ? o.value : o
          const l = typeof o === 'object' ? o.label : String(o)
          return (
            <button
              key={String(v)}
              onClick={() => onChange(v)}
              className={`rounded-md px-2.5 py-1 transition-colors ${
                v === value
                  ? 'bg-accent/20 font-semibold text-accent shadow-[inset_0_0_0_1px_rgba(34,211,238,0.45)]'
                  : 'text-muted hover:text-fg'
              }`}
            >
              {l}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function Toggle({
  label,
  checked,
  onChange,
}: {
  label: ReactNode
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-xs select-none">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-line'}`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
            checked ? 'left-4.5' : 'left-0.5'
          }`}
        />
      </button>
      <span onClick={() => onChange(!checked)}>{label}</span>
    </label>
  )
}

export function Button({
  children,
  onClick,
  variant = 'default',
  disabled,
  title,
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'default' | 'primary' | 'ghost'
  disabled?: boolean
  title?: string
}) {
  const v = {
    default: 'border border-line bg-card hover:border-accent hover:bg-sunk',
    primary: 'border border-accent/60 bg-accent/20 text-accent hover:bg-accent/30',
    ghost: 'text-muted hover:text-fg hover:bg-sunk',
  }[variant]
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`rounded-md px-3 py-1.5 text-xs font-medium transition disabled:opacity-40 ${v}`}
    >
      {children}
    </button>
  )
}
