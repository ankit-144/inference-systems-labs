import { MDXProvider } from '@mdx-js/react'
import { Component, lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { HashRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useParams } from 'react-router'
import chapters from 'virtual:chapters'
import { catalog, parts } from './catalog'
import { mdxComponents } from './mdx-components'
import { isRead, lastVisited, setLastVisited, useRead } from './progress'
import { SearchModal } from './search'
import type { Chapter } from './types'

const bySlug = new Map(chapters.map((c) => [c.slug, c]))
const byNum = new Map(chapters.map((c) => [c.num, c]))

const lazyCache = new Map<string, ComponentType>()
function chapterView(ch: Chapter) {
  if (!lazyCache.has(ch.slug)) lazyCache.set(ch.slug, lazy(ch.load))
  return lazyCache.get(ch.slug)!
}

export function App() {
  const [searchOpen, setSearchOpen] = useState(false)
  const [navOpen, setNavOpen] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen((v) => !v)
      } else if (e.key === '/' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault()
        setSearchOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <HashRouter>
      <ScrollToTop onNavigate={() => setNavOpen(false)} />
      <div className="min-h-screen">
        <TopBar onSearch={() => setSearchOpen(true)} onToggleNav={() => setNavOpen((v) => !v)} />
        <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/chapter/:slug" element={<ChapterPage navOpen={navOpen} onCloseNav={() => setNavOpen(false)} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </HashRouter>
  )
}

function ScrollToTop({ onNavigate }: { onNavigate: () => void }) {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
    onNavigate()
  }, [pathname])
  return null
}

function TopBar({ onSearch, onToggleNav }: { onSearch: () => void; onToggleNav: () => void }) {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const flip = () => {
    const d = !dark
    document.documentElement.classList.toggle('dark', d)
    try {
      localStorage.setItem('isl:theme', d ? 'dark' : 'light')
    } catch {}
    setDark(d)
  }
  const readCount = chapters.filter((c) => isRead(c.slug)).length
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-12 max-w-[98rem] items-center justify-between gap-3 px-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onToggleNav}
            className="rounded-md border border-line px-2 py-1 text-xs text-muted hover:border-accent hover:text-fg lg:hidden"
            aria-label="Toggle navigation"
          >
            ☰
          </button>
          <Link to="/" className="flex items-center gap-2 text-sm font-bold tracking-tight">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-accent shadow-[0_0_10px_var(--accent)]" />
            <span>
              Inference Systems <span className="text-accent">Field Guide</span>
            </span>
          </Link>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onSearch}
            className="flex items-center gap-2 rounded-md border border-line bg-sunk/80 px-2.5 py-1 text-xs text-muted hover:border-accent hover:text-fg"
          >
            <span>Search</span>
            <kbd className="hidden rounded border border-line px-1 font-mono text-[10px] sm:inline">Ctrl+K</kbd>
          </button>
          <span className="hidden font-mono text-xs text-muted sm:inline">
            {readCount}/{chapters.length} read
          </span>
          <button
            onClick={flip}
            className="rounded-md border border-line px-2 py-1 text-xs text-muted hover:border-accent hover:text-fg"
            title="Toggle light/dark theme"
          >
            {dark ? '☀' : '☾'}
          </button>
        </div>
      </div>
    </header>
  )
}

function Home() {
  const last = lastVisited()
  const first = chapters[0]
  const readCount = chapters.filter((c) => isRead(c.slug)).length
  const pct = chapters.length ? Math.round((100 * readCount) / chapters.length) : 0
  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-3 py-1 font-mono text-[11px] text-accent">
        OFFLINE · ZERO CDN · GO LABS + INTERACTIVE SIMULATORS
      </div>
      <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
        LLM inference systems, <span className="text-accent">from the silicon up</span>
      </h1>
      <p className="mt-4 max-w-3xl text-base leading-relaxed text-muted">
        Decode is memory-bound (01), so batch more sequences. Every sequence carries a KV cache (02), so cache memory
        limits batch size. Static batching wastes slots (03); continuous batching fixes it but needs smarter memory
        (04). Shared prefixes should not be recomputed (05). Long prefills stall decoders (06). Idle compute buys
        speculative tokens (07). Models larger than a GPU need quantization and parallelism (08). Fleets need
        token-aware routing, disaggregation, and cold-start-safe autoscaling (09). Production requires goodput, alerts,
        and eval gates (10). Agents add durable event logs and fencing tokens (11). The capstone ties the core loop
        together in Go (12), followed by three full system-design interview blueprints.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        {last && (
          <Link
            to={last}
            className="inline-block rounded-lg bg-accent px-4 py-2 text-sm font-bold text-[#041016] shadow-[0_0_20px_rgba(34,211,238,0.35)] hover:opacity-90"
          >
            Continue reading →
          </Link>
        )}
        {first && (
          <Link
            to={`/chapter/${first.slug}`}
            className={`inline-block rounded-lg px-4 py-2 text-sm font-semibold ${
              last
                ? 'border border-accent/60 bg-accent/10 text-accent hover:bg-accent/20'
                : 'bg-accent font-bold text-[#041016] shadow-[0_0_20px_rgba(34,211,238,0.35)]'
            }`}
          >
            Start Chapter 01 →
          </Link>
        )}
        <Link
          to="/chapter/design-serving-platform"
          className="inline-block rounded-lg border border-line bg-card px-4 py-2 text-sm font-semibold text-fg hover:border-accent hover:text-accent"
        >
          System Design Interviews →
        </Link>
        <Link
          to="/chapter/sglang-architecture"
          className="inline-block rounded-lg border border-good/50 bg-good/10 px-4 py-2 text-sm font-semibold text-good hover:bg-good/20"
        >
          SGLang Codebase Guide →
        </Link>
      </div>
      <div className="mt-6 max-w-md">
        <div className="mb-1 flex justify-between font-mono text-[11px] text-muted">
          <span>Progress</span>
          <span>
            {readCount}/{chapters.length} pages ({pct}%)
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-sunk">
          <div className="h-full bg-accent shadow-[0_0_12px_var(--accent)] transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {parts.map((part) => {
        const entries = catalog.filter((c) => c.part === part.num)
        return (
          <section key={part.num} className="mt-12">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
              <h2 className="text-xs font-bold tracking-widest text-accent uppercase">{part.title}</h2>
              {part.subtitle && <span className="text-xs text-muted">{part.subtitle}</span>}
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {entries.map((entry) => {
                const ch = byNum.get(entry.num)
                if (!ch)
                  return (
                    <div key={entry.num} className="rounded-xl border border-dashed border-line p-4 opacity-50">
                      <div className="font-mono text-xs text-muted">Ch {entry.num}</div>
                      <div className="mt-1 text-sm font-semibold">{entry.title}</div>
                      <div className="mt-2 text-xs text-muted">{entry.summary}</div>
                    </div>
                  )
                const done = isRead(ch.slug)
                const tag =
                  entry.kind === 'design'
                    ? `Interview ${entry.num}`
                    : entry.kind === 'capstone'
                      ? 'Capstone 12'
                      : entry.kind === 'sglang'
                        ? `SGLang ${entry.num}`
                        : `Chapter ${entry.num}`
                return (
                  <Link
                    key={entry.num}
                    to={`/chapter/${ch.slug}`}
                    className="neon-card group rounded-xl border border-line bg-card p-4 transition hover:-translate-y-0.5 hover:border-accent"
                  >
                    <div className="flex items-center justify-between font-mono text-xs">
                      <span
                        className={
                          entry.kind === 'design'
                            ? 'text-[var(--s2)]'
                            : entry.kind === 'sglang'
                              ? 'text-good'
                              : 'text-accent'
                        }
                      >
                        {tag}
                      </span>
                      {done && <span className="text-good">✓ Read</span>}
                    </div>
                    <div className="mt-1.5 text-sm font-bold group-hover:text-accent">{entry.title}</div>
                    <div className="mt-1 text-xs italic text-fg/80">“{entry.question}”</div>
                    <div className="mt-2 line-clamp-2 text-xs text-muted">{entry.summary}</div>
                  </Link>
                )
              })}
            </div>
          </section>
        )
      })}
    </main>
  )
}

function ChapterPage({ navOpen, onCloseNav }: { navOpen: boolean; onCloseNav: () => void }) {
  const params = useParams()
  const ch = bySlug.get(params.slug ?? '')
  const idx = chapters.findIndex((c) => c.slug === params.slug)
  const { pathname } = useLocation()
  useEffect(() => {
    if (ch) setLastVisited(pathname)
  }, [ch, pathname])
  if (!ch || idx < 0) return <Navigate to="/" replace />
  const View = chapterView(ch)
  const prev = chapters[idx - 1]
  const next = chapters[idx + 1]
  const partInfo = parts.find((p) => p.num === ch.part)
  return (
    <div className="mx-auto flex max-w-[98rem] gap-8 px-4">
      <Sidebar />
      {navOpen && (
        <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={onCloseNav}>
          <div
            className="h-full w-72 overflow-y-auto border-r border-line bg-bg p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <SidebarContent />
          </div>
        </div>
      )}
      <main className="min-w-0 flex-1 py-10">
        <article className="prose mx-auto max-w-[49rem] dark:prose-invert">
          <div className="not-prose mb-2 font-mono text-xs text-accent">
            <Link to="/">
              {ch.kind === 'design'
                ? `System Design ${ch.num}`
                : ch.kind === 'capstone'
                  ? 'Capstone 12'
                  : ch.kind === 'sglang'
                    ? `SGLang ${ch.num}`
                    : `Chapter ${ch.num}`}{' '}
              · {partInfo?.title ?? `Part ${ch.part}`}
            </Link>
          </div>
          <Boundary key={pathname}>
            <Suspense fallback={<p className="text-muted">Loading…</p>}>
              <MDXProvider components={mdxComponents}>
                <View />
              </MDXProvider>
            </Suspense>
          </Boundary>
          <ChapterFooter ch={ch} prev={prev} next={next} />
        </article>
      </main>
      <Toc key={pathname} />
    </div>
  )
}

function SidebarContent() {
  useLocation()
  return (
    <>
      <Link to="/" className="mb-4 block px-2 text-xs font-bold tracking-widest text-muted uppercase hover:text-accent">
        ← All chapters
      </Link>
      {parts.map((part) => {
        const entries = catalog.filter((e) => e.part === part.num)
        return (
          <div key={part.num} className="mb-5">
            <div className="mb-1 px-2 text-[10px] font-bold tracking-wider text-muted uppercase">{part.title}</div>
            {entries.map((entry) => {
              const ch = byNum.get(entry.num)
              if (!ch) return null
              return (
                <NavLink
                  key={ch.slug}
                  to={`/chapter/${ch.slug}`}
                  className={({ isActive }) =>
                    `mb-0.5 flex items-start gap-2 rounded-md px-2 py-1.5 text-[13px] transition ${
                      isActive
                        ? 'bg-accent/15 font-semibold text-accent shadow-[inset_2px_0_0_var(--accent)]'
                        : 'text-muted hover:bg-sunk hover:text-fg'
                    }`
                  }
                >
                  <span className="font-mono text-[11px] opacity-75">{ch.num}</span>
                  <span className="flex-1 leading-snug">{ch.title}</span>
                  {isRead(ch.slug) && <span className="text-xs text-good">✓</span>}
                </NavLink>
              )
            })}
          </div>
        )
      })}
    </>
  )
}

function Sidebar() {
  return (
    <nav className="sticky top-12 hidden h-[calc(100vh-3rem)] w-68 shrink-0 overflow-y-auto border-r border-line py-8 pr-4 lg:block">
      <SidebarContent />
    </nav>
  )
}

function ChapterFooter({ ch, prev, next }: { ch: Chapter; prev?: Chapter; next?: Chapter }) {
  const [read, setRead] = useRead(ch.slug)
  return (
    <div className="not-prose mt-16 border-t border-line pt-6">
      <button
        onClick={() => setRead(!read)}
        className={`rounded-lg border px-4 py-2 text-sm font-semibold transition ${
          read ? 'border-good bg-good/15 text-good' : 'border-line bg-card hover:border-good hover:text-good'
        }`}
      >
        {read ? '✓ Marked as read' : 'Mark chapter as read'}
      </button>
      <div className="mt-6 flex justify-between gap-4 text-sm">
        {prev ? (
          <Link to={`/chapter/${prev.slug}`} onClick={() => setRead(true)} className="text-muted hover:text-accent">
            ← {prev.num}. {prev.title}
          </Link>
        ) : (
          <span />
        )}
        {next && (
          <Link
            to={`/chapter/${next.slug}`}
            onClick={() => setRead(true)}
            className="text-right font-semibold text-accent hover:underline"
          >
            {next.num}. {next.title} →
          </Link>
        )}
      </div>
    </div>
  )
}

function Toc() {
  const [items, setItems] = useState<{ id: string; text: string; level: number }[]>([])
  const [active, setActive] = useState('')
  useEffect(() => {
    let obs: IntersectionObserver | undefined
    const t = setTimeout(() => {
      const hs = [...document.querySelectorAll<HTMLElement>('article h2[id], article h3[id]')]
      setItems(hs.map((h) => ({ id: h.id, text: h.textContent ?? '', level: h.tagName === 'H2' ? 2 : 3 })))
      obs = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setActive(e.target.id)), {
        rootMargin: '0px 0px -75% 0px',
      })
      hs.forEach((h) => obs!.observe(h))
    }, 300)
    return () => {
      clearTimeout(t)
      obs?.disconnect()
    }
  }, [])
  if (!items.length) return <div className="hidden w-52 shrink-0 xl:block" />
  return (
    <nav className="sticky top-12 hidden h-[calc(100vh-3rem)] w-52 shrink-0 overflow-y-auto py-10 text-xs xl:block">
      <div className="mb-2 font-bold tracking-widest text-muted uppercase">On this page</div>
      {items.map((it) => (
        <a
          key={it.id}
          href={`#${it.id}`}
          onClick={(e) => {
            e.preventDefault()
            document.getElementById(it.id)?.scrollIntoView({ behavior: 'smooth' })
          }}
          className={`block py-1 leading-snug ${it.level === 3 ? 'pl-3' : ''} ${
            active === it.id ? 'font-semibold text-accent' : 'text-muted hover:text-fg'
          }`}
        >
          {it.text}
        </a>
      ))}
    </nav>
  )
}

class Boundary extends Component<{ children: ReactNode }, { err?: Error }> {
  state: { err?: Error } = {}
  static getDerivedStateFromError(err: Error) {
    return { err }
  }
  render() {
    if (this.state.err)
      return (
        <div className="not-prose rounded-lg border border-bad bg-bad/10 p-4 text-sm text-bad">
          This chapter failed to render: {this.state.err.message}
        </div>
      )
    return this.props.children
  }
}
