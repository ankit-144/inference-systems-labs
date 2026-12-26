// usage: node scripts/check.mjs DIST [CH...]
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const siteDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const [dist, ...only] = process.argv.slice(2)
const routes = []
if (!only.length) routes.push('#/')
const chaptersDir = path.join(siteDir, 'src/chapters')
if (fs.existsSync(chaptersDir)) {
  for (const dir of fs.readdirSync(chaptersDir).sort()) {
    if (only.length && !only.includes(dir.slice(0, 2))) continue
    const f = path.join(chaptersDir, dir, 'index.ts')
    if (!fs.existsSync(f)) continue
    const m = fs.readFileSync(f, 'utf8').match(/slug:\s*'([^']+)'/)
    if (m) routes.push(`#/chapter/${m[1]}`)
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const scratchDir = path.join(siteDir, '.scratch')
fs.mkdirSync(scratchDir, { recursive: true })
const prof = fs.mkdtempSync(path.join(scratchDir, 'chrome-'))
const chrome = spawn(
  'google-chrome',
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--no-first-run',
    '--allow-file-access-from-files',
    `--user-data-dir=${prof}`,
    '--remote-debugging-port=0',
    'about:blank',
  ],
  { stdio: 'ignore', detached: true },
)
let port
for (let i = 0; i < 100 && !port; i++) {
  await sleep(100)
  try {
    port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]
  } catch {}
}
if (!port) {
  try {
    process.kill(-chrome.pid, 'SIGKILL')
  } catch {}
  fs.rmSync(prof, { recursive: true, force: true })
  console.error('google-chrome did not start')
  process.exit(1)
}
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)))
let id = 0
const pending = new Map()
let errors = []
ws.onmessage = (m) => {
  const d = JSON.parse(m.data)
  if (d.id && pending.has(d.id)) (pending.get(d.id)(d), pending.delete(d.id))
  if (d.method === 'Runtime.exceptionThrown')
    errors.push(d.params.exceptionDetails.exception?.description?.split('\n')[0] ?? d.params.exceptionDetails.text)
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error')
    errors.push(d.params.args.map((a) => a.value ?? a.description).join(' ').split('\n')[0])
}
const send = (method, params = {}) =>
  new Promise((r) => {
    pending.set(++id, r)
    ws.send(JSON.stringify({ id, method, params }))
  })
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, timeout: 120000 })
  return r.result?.result?.value ?? { evalError: r.result?.exceptionDetails?.exception?.description ?? 'eval failed' }
}
await send('Runtime.enable')
await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })

const monkey = `(async () => {
  const bad = /\\bNaN\\b|\\bInfinity\\b|\\bundefined\\b|\\[object Object\\]/
  const tick = () => new Promise((r) => setTimeout(r, 35))
  const out = []
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  document.querySelectorAll('figure').forEach((f) => {
    if (f.textContent.includes('excerpt marker not found')) out.push('code excerpt marker missing: ' + f.querySelector('figcaption')?.textContent)
  })
  const figs = [...document.querySelectorAll('article figure')].filter((f) => !f.querySelector(':scope > div > pre.hljs') && !f.parentElement.closest('figure'))
  for (const [n, f] of figs.entries()) {
    const title = (f.querySelector('figcaption')?.textContent ?? 'figure ' + n).trim().slice(0, 60)
    const check = (what) => {
      const t = [...f.querySelectorAll('*')].filter((e) => !e.closest('pre')).map((e) => [...e.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join(' ')).join(' ')
      const m = t.match(bad)
      if (m) out.push(title + ': "' + m[0] + '" after ' + what + ' … ' + t.slice(Math.max(0, m.index - 40), m.index + 30).replace(/\\s+/g, ' '))
    }
    check('render')
    let k = 0
    for (const b of [...f.querySelectorAll('button')].slice(0, 60)) {
      if (!b.isConnected || b.disabled) continue
      b.click(); await tick(); check('click "' + b.textContent.trim().slice(0, 30) + '"'); k++
    }
    for (const s of [...f.querySelectorAll('input[type=range]')]) {
      for (const v of [s.min, String((+s.min + +s.max) / 2), s.max]) {
        if (!s.isConnected) break
        setter.call(s, v); s.dispatchEvent(new Event('input', { bubbles: true })); await tick(); check('slider ' + (s.closest('label')?.textContent.trim().slice(0, 30) ?? '') + '=' + v); k++
      }
    }
    if (!k) out.push(title + ': no buttons or sliders (static figure?)')
  }
  return { out, figs: figs.length }
})()`

let failures = 0
let total = 0
for (const theme of ['dark', 'light']) {
  for (const r of routes) {
    errors = []
    await send('Page.navigate', { url: 'about:blank' })
    await sleep(80)
    errors = []
    await send('Page.navigate', { url: 'file://' + path.resolve(dist, 'index.html') + r })
    await evaluate(`localStorage.setItem('isl:theme', ${JSON.stringify(theme)}); document.documentElement.classList.toggle('dark', ${theme === 'dark'}); true`)
    const isHome = r === '#/'
    let ready = false
    for (let i = 0; i < 150 && !ready; i++) {
      await sleep(100)
      ready = await evaluate(
        isHome
          ? `!!document.querySelector('main h1')`
          : `location.hash === ${JSON.stringify(r)} && !!document.querySelector('article h1') && !document.body.innerText.includes('Loading…')`,
      )
    }
    if (ready !== true) errors.push('page did not render within 15 s')
    await sleep(200)
    const res = theme === 'dark' && !isHome ? await evaluate(monkey) : { out: [], figs: '-' }
    const problems = [...(res.out ?? [res.evalError]), ...errors.map((e) => 'console: ' + e)]
    total++
    if (problems.length) failures++
    console.log(`${problems.length ? 'FAIL' : 'ok  '} ${theme.padEnd(5)} ${r} (${res.figs} figures)`)
    for (const p of [...new Set(problems)].slice(0, 12)) console.log('     ' + p)
  }
}
console.log(`${total - failures}/${total} page loads clean`)
try {
  process.kill(-chrome.pid, 'SIGKILL')
} catch {}
await sleep(400)
fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
process.exit(failures ? 1 : 0)
