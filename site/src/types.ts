import type { ComponentType } from 'react'

export type Chapter = {
  num: string
  part: number
  slug: string
  title: string
  summary: string
  kind?: 'chapter' | 'capstone' | 'design' | 'sglang'
  load: () => Promise<{ default: ComponentType }>
}

export type CatalogEntry = {
  num: string
  part: number
  slug: string
  title: string
  question: string
  summary: string
  kind?: 'chapter' | 'capstone' | 'design' | 'sglang'
}

export type PartInfo = {
  num: number
  title: string
  subtitle?: string
}
