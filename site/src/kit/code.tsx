import hljs from 'highlight.js/lib/core'
import go from 'highlight.js/lib/languages/go'
import { useMemo } from 'react'

hljs.registerLanguage('go', go)

export function CodeExcerpt({
  code,
  path,
  from,
  to,
  lines = 32,
  title,
}: {
  code: string
  path: string
  from?: string
  to?: string
  lines?: number
  title?: string
}) {
  const { start, text, html, missing } = useMemo(() => {
    const all = code.split('\n')
    let s = from ? all.findIndex((l) => l.includes(from)) : 0
    const missing = s < 0
    if (missing) s = 0
    let e = -1
    if (to) e = all.findIndex((l, k) => k > s && l.includes(to))
    else if (/^(func|type) /.test(all[s] ?? '') && /[{(]\s*$/.test(all[s]))
      e = all.findIndex((l, k) => k > s && /^[})]\s*$/.test(l))
    if (e < 0 || e - s > 400) e = Math.min(all.length - 1, s + lines - 1)
    const text = all.slice(s, e + 1).join('\n')
    return { start: s + 1, text, html: hljs.highlight(text, { language: 'go' }).value, missing }
  }, [code, from, to, lines])
  const n = text.split('\n').length
  return (
    <figure className={`not-prose my-6 overflow-hidden rounded-lg border ${missing ? 'border-bad' : 'border-line'}`}>
      <figcaption className="flex justify-between gap-3 border-b border-line bg-sunk px-3 py-1.5 font-mono text-[11px] text-muted">
        <span>
          {path}:{start}
        </span>
        {title && <span className="font-sans text-fg/80">{title}</span>}
        {missing && <span className="text-bad">excerpt marker not found: {from}</span>}
      </figcaption>
      <div className="flex overflow-x-auto bg-[#060911] text-[12.5px] leading-[1.55]">
        <pre className="py-3 pr-3 pl-3 text-right text-[#546380] select-none">
          {Array.from({ length: n }, (_, k) => start + k).join('\n')}
        </pre>
        <pre className="hljs flex-1 !bg-transparent py-3 pr-4">
          <code dangerouslySetInnerHTML={{ __html: html }} />
        </pre>
      </div>
    </figure>
  )
}
