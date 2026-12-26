import type { MDXComponents } from 'mdx/types'
import { Callout, CodeExcerpt, Measured, Predict, Prereq, Source, Stat, StatRow } from './kit'

export const mdxComponents: MDXComponents = {
  Callout,
  CodeExcerpt,
  Measured,
  Predict,
  Prereq,
  Source,
  Stat,
  StatRow,
  a: ({ href, ...p }) => (
    <a href={href} {...p} {...(href?.startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {})} />
  ),
}
