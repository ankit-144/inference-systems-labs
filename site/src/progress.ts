import { useCallback, useState } from 'react'

const key = (slug: string) => `isl:read:${slug}`

export function isRead(slug: string) {
  try {
    return localStorage.getItem(key(slug)) === '1'
  } catch {
    return false
  }
}

export function useRead(slug: string): [boolean, (v: boolean) => void] {
  const [, bump] = useState(0)
  const set = useCallback(
    (v: boolean) => {
      try {
        if (v) localStorage.setItem(key(slug), '1')
        else localStorage.removeItem(key(slug))
      } catch {}
      bump((x) => x + 1)
    },
    [slug],
  )
  return [isRead(slug), set]
}

export function lastVisited(): string | null {
  try {
    return localStorage.getItem('isl:last')
  } catch {
    return null
  }
}

export function setLastVisited(path: string) {
  try {
    localStorage.setItem('isl:last', path)
  } catch {}
}
