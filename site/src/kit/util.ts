import { useCallback, useEffect, useRef, useState } from 'react'

export const series = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)']
export const tone = {
  fg: 'var(--fg)',
  muted: 'var(--muted)',
  line: 'var(--line)',
  card: 'var(--card)',
  sunk: 'var(--sunk)',
  accent: 'var(--accent)',
  good: 'var(--good)',
  bad: 'var(--bad)',
  warn: 'var(--warn)',
}

export function rng(seed = 1) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    int: (n: number) => Math.floor(next() * n),
    exp: (mean: number) => -mean * Math.log(1 - Math.max(1e-12, next())),
    normal: (mu = 0, sigma = 1) =>
      mu + sigma * Math.sqrt(-2 * Math.log(1 - Math.max(1e-12, next()))) * Math.cos(2 * Math.PI * next()),
    pick: <T>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)],
  }
}
export type Rng = ReturnType<typeof rng>

export function useLocalState<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const s = localStorage.getItem(key)
      return s === null ? init : (JSON.parse(s) as T)
    } catch {
      return init
    }
  })
  const set = useCallback(
    (x: T) => {
      setV(x)
      try {
        localStorage.setItem(key, JSON.stringify(x))
      } catch {}
    },
    [key],
  )
  return [v, set]
}

export function useWidth<E extends HTMLElement>(fallback = 640): [React.RefObject<E | null>, number] {
  const ref = useRef<E>(null)
  const [w, setW] = useState(fallback)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, Math.floor(e.contentRect.width))))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

export const fmt = {
  int: (x: number) => Math.round(x).toLocaleString('en-US'),
  fixed: (d: number) => (x: number) => x.toFixed(d),
  pct: (x: number, d = 1) => `${(x * 100).toFixed(d)}%`,
  ms: (x: number) =>
    x < 1 ? `${(x * 1000).toFixed(0)} µs` : x < 1000 ? `${x.toFixed(x < 10 ? 2 : 0)} ms` : `${(x / 1000).toFixed(2)} s`,
  bytes: (x: number) =>
    x < 1024
      ? `${Math.round(x)} B`
      : x < 1 << 20
        ? `${(x / 1024).toFixed(1)} KiB`
        : x < 1 << 30
          ? `${(x / (1 << 20)).toFixed(1)} MiB`
          : `${(x / (1 << 30)).toFixed(2)} GiB`,
}
