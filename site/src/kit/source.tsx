import type { ReactNode } from 'react'

export function Source({ path, line, children }: { path: string; line?: number; children?: ReactNode }) {
  const clean = path.replace(/^\/+/, '')
  const loc = line ? `${clean}:${line}` : clean
  return (
    <code
      className="rounded border border-line/80 bg-sunk px-1.5 py-0.5 font-mono text-[0.88em] text-accent"
      title={`Local file: ~/dev/inference-systems-labs/${loc}`}
    >
      {children ?? loc}
    </code>
  )
}
