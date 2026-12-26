/// <reference types="vite/client" />

declare module 'virtual:chapters' {
  const chapters: import('./types').Chapter[]
  export default chapters
}

declare module '*.mdx' {
  const Chapter: import('react').ComponentType
  export default Chapter
}
