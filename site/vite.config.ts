import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import mdx from '@mdx-js/rollup'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import rehypeHighlight from 'rehype-highlight'
import rehypeKatex from 'rehype-katex'
import rehypeSlug from 'rehype-slug'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const repo = fileURLToPath(new URL('..', import.meta.url))
const chaptersDir = fileURLToPath(new URL('./src/chapters', import.meta.url))

// `virtual:chapters` imports every src/chapters/NN-*/index.ts. CHAPTERS=01,02 limits it to those chapters.
function chapters(): Plugin {
  const id = 'virtual:chapters'
  const isChapterIndex = (f: string) => /[\\/]src[\\/]chapters[\\/]\d\d-[^\\/]+[\\/]index\.ts$/.test(f)
  return {
    name: 'isl-chapters',
    resolveId: (s) => (s === id ? '\0' + id : undefined),
    load(s) {
      if (s !== '\0' + id) return
      const only = process.env.CHAPTERS?.split(',')
        .map((x) => x.trim())
        .filter(Boolean)
      const names = fs.existsSync(chaptersDir)
        ? fs
            .readdirSync(chaptersDir)
            .filter((n) => /^\d\d-/.test(n) && fs.existsSync(`${chaptersDir}/${n}/index.ts`))
            .filter((n) => !only || only.includes(n.slice(0, 2)))
            .sort()
        : []
      return (
        names.map((n, i) => `import c${i} from ${JSON.stringify(`${chaptersDir}/${n}/index.ts`)}`).join('\n') +
        `\nexport default [${names.map((_, i) => `c${i}`).join(', ')}]\n`
      )
    },
    configureServer(server) {
      server.watcher.add(chaptersDir)
      const restart = (f: string) => isChapterIndex(f) && server.restart()
      server.watcher.on('add', restart)
      server.watcher.on('unlink', restart)
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [
    chapters(),
    {
      enforce: 'pre',
      ...mdx({
        providerImportSource: '@mdx-js/react',
        remarkPlugins: [remarkGfm, remarkMath],
        rehypePlugins: [rehypeSlug, rehypeKatex, rehypeHighlight],
      }),
    },
    react({ include: /\.(mdx|tsx?)$/ }),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@kit': fileURLToPath(new URL('./src/kit', import.meta.url)),
      '@repo': repo,
    },
  },
  server: {
    port: 5176,
    fs: { allow: [repo] },
    watch: { ignored: ['**/.scratch/**'] },
  },
  build: { chunkSizeWarningLimit: 2500 },
  test: { include: ['src/**/*.test.ts'], testTimeout: 60000 },
})
