// usage: node scripts/shot.mjs DIST ROUTE OUT.png [WIDTH] [dark|light]
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const [dist, route, out, width = '1440', theme = 'dark'] = process.argv.slice(2)
const url = /^https?:/.test(dist) ? dist + route : 'file://' + path.resolve(dist, 'index.html') + route
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true })
const prof = fs.mkdtempSync(path.resolve('.scratch/chrome-'))
const chrome = spawn(
  'google-chrome',
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--allow-file-access-from-files',
    `--user-data-dir=${prof}`,
    '--remote-debugging-port=0',
    'about:blank',
  ],
  { stdio: 'ignore', detached: true },
)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const cleanup = async () => {
  const gone = new Promise((r) => chrome.once('exit', r))
  try {
    process.kill(-chrome.pid, 'SIGKILL')
  } catch {}
  await Promise.race([gone, sleep(3000)])
  await sleep(200)
  fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

try {
  let port
  for (let i = 0; i < 100 && !port; i++) {
    await sleep(100)
    try {
      port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]
    } catch {}
  }
  if (!port) throw new Error('chrome did not start')
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)))
  let id = 0
  const pending = new Map()
  const errors = []
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data)
    if (d.id && pending.has(d.id)) (pending.get(d.id)(d), pending.delete(d.id))
    if (d.method === 'Runtime.exceptionThrown')
      errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text)
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error')
      errors.push(d.params.args.map((a) => a.value ?? a.description).join(' '))
  }
  const send = (method, params = {}) =>
    new Promise((r) => {
      pending.set(++id, r)
      ws.send(JSON.stringify({ id, method, params }))
    })
  await send('Runtime.enable')
  await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: +width, height: 1000, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url })
  const ready = `(() => { const a = document.querySelector('article, main'); return !!a && !document.body.innerText.includes('Loading…') })()`
  for (let i = 0; i < 150; i++) {
    await sleep(100)
    const r = await send('Runtime.evaluate', { expression: ready, returnByValue: true })
    if (r.result?.result?.value) break
  }
  await send('Runtime.evaluate', {
    expression: `localStorage.setItem('isl:theme', ${JSON.stringify(theme)}); document.documentElement.classList.toggle('dark', ${theme === 'dark'}); true`,
    returnByValue: true,
  })
  await sleep(600)
  if (process.env.EVAL) {
    const r = await send('Runtime.evaluate', { expression: process.env.EVAL, returnByValue: true, awaitPromise: true, timeout: 60000 })
    console.log('EVAL', JSON.stringify(r.result?.result?.value ?? r.result?.exceptionDetails?.text))
  }
  const m = await send('Page.getLayoutMetrics')
  const h = Math.min(Math.ceil(m.result.cssContentSize.height), Number(process.env.MAX_H ?? 16000))
  await send('Emulation.setDeviceMetricsOverride', { width: +width, height: h, deviceScaleFactor: 1, mobile: false })
  await sleep(300)
  const shot = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'))
  console.log(`wrote ${out} (${width}x${h})`)
  for (const e of errors) console.log('ERROR', e)
  ws.close()
} finally {
  await cleanup()
}
