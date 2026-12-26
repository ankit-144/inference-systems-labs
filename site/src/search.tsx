import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { searchIndex } from './search-index'

export function SearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (open) {
      setQ('')
      setIdx(0)
      setTimeout(() => inputRef.current?.focus(), 20)
    }
  }, [open])

  const hits = useMemo(() => {
    const terms = q
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .filter(Boolean)
    if (!terms.length) return searchIndex
    return searchIndex.filter((e) => {
      const hay = `${e.num} ${e.title} ${e.keywords} ${e.snippet}`.toLowerCase()
      return terms.every((t) => hay.includes(t))
    })
  }, [q])

  useEffect(() => {
    setIdx(0)
  }, [q])

  if (!open) return null

  const go = (slug: string) => {
    navigate(`/chapter/${slug}`)
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-20 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="neon-widget w-full max-w-2xl overflow-hidden rounded-xl border border-accent/40 bg-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <span className="font-mono text-xs text-accent">⌕</span>
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose()
              else if (e.key === 'ArrowDown') {
                e.preventDefault()
                setIdx((i) => Math.min(hits.length - 1, i + 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setIdx((i) => Math.max(0, i - 1))
              } else if (e.key === 'Enter' && hits[idx]) {
                go(hits[idx].slug)
              }
            }}
            placeholder="Search chapters, papers, formulas, interview topics… (e.g. fencing, GQA, 2403.02310)"
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
          />
          <kbd className="rounded border border-line bg-sunk px-1.5 py-0.5 font-mono text-[10px] text-muted">ESC</kbd>
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-2">
          {hits.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-muted">No chapters match “{q}”.</div>
          ) : (
            hits.map((h, i) => (
              <button
                key={h.slug}
                onClick={() => go(h.slug)}
                className={`flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition ${
                  i === idx ? 'bg-accent/15 text-fg' : 'hover:bg-sunk'
                }`}
              >
                <span className="mt-0.5 font-mono text-xs font-semibold text-accent">{h.num}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{h.title}</span>
                  <span className="block truncate text-xs text-muted">{h.snippet}</span>
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
