// Browser tests for the Phase 2 tools: dimensions, byte caps, PDF page size,
// and constraint-conflict handling. Run after `npm run build`.
import { spawn } from 'node:child_process'
import { mkdir, readdir, rm, stat, readFile } from 'node:fs/promises'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const PORT = 4397
const BASE = `http://localhost:${PORT}`
const ROOT = path.resolve(import.meta.dirname, '..')
const OUT = path.join(ROOT, 'test', 'out', 'tools')
const FIX = path.join(ROOT, 'test', 'fixtures')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const record = (name, pass, detail) => {
  results.push({ name, pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

const dims = async (page, file) => {
  const buf = await readFile(file)
  return page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)]))
    const dimensions = { w: bitmap.width, h: bitmap.height }
    bitmap.close()
    return dimensions
  }, [...buf])
}

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      if ((await fetch(url)).ok) return
    } catch { /* starting */ }
    await sleep(300)
  }
  throw new Error('server did not start')
}

async function clear(dir) {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
}

async function newest(dir) {
  const files = (await readdir(dir)).filter((f) => !f.endsWith('.crdownload'))
  if (!files.length) return null
  const withStats = await Promise.all(files.map(async (f) => ({ f, s: await stat(path.join(dir, f)) })))
  withStats.sort((a, b) => b.s.mtimeMs - a.s.mtimeMs)
  return path.join(dir, withStats[0].f)
}

async function prepare(browser, route) {
  const page = await browser.newPage()
  await page.setViewport({ width: 1280, height: 1000 })
  const client = await page.createCDPSession()
  await client.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: OUT, eventsEnabled: true })
  await page.goto(BASE + route, { waitUntil: 'networkidle2' })
  return page
}

const setNumber = (page, index, value) =>
  page.evaluate((i, v) => {
    const el = document.querySelectorAll('input[type=number]')[i]
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(el, String(v))
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, index, value)

const clickByText = (page, text) =>
  page.evaluate((t) => {
    const el = [...document.querySelectorAll('button')].find((b) => b.textContent.includes(t))
    el?.click()
    return !!el
  }, text)

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore' })
let browser

try {
  await waitForServer(BASE)
  browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] })

  // 1. Signature: default 140x60 under 20 KB
  {
    await clear(OUT)
    const page = await prepare(browser, '/signature-under-20kb')
    const input = await page.$('input[type=file]')
    await input.uploadFile(path.join(FIX, 'signature.png'))
    await page.waitForFunction(() => document.body.innerText.includes('Download validated file'), { timeout: 60000 })
    await clickByText(page, 'Download validated file')
    let file = null
    for (let i = 0; i < 40 && !file; i++) { await sleep(200); file = await newest(OUT) }
    await sleep(200)
    const { size } = await stat(file)
    const d = await dims(page, file)
    record('signature · 140x60 under 20KB', size <= 20 * 1000 && d?.w === 140 && d?.h === 60, `${size} B, ${d?.w}x${d?.h}`)
    await page.close()
  }

  // 2. Signature: impossible constraint → explanatory error, no download
  {
    await clear(OUT)
    const page = await prepare(browser, '/signature-under-20kb')
    const input = await page.$('input[type=file]')
    await input.uploadFile(path.join(FIX, 'signature.png'))
    await page.waitForFunction(() => document.body.innerText.includes('Download validated file'), { timeout: 60000 })
    await setNumber(page, 0, 4000)
    await setNumber(page, 1, 4000)
    await setNumber(page, 2, 2)
    await page.waitForFunction(() => document.body.innerText.includes('Could not meet those constraints'), { timeout: 60000 })
    const stillDownloadable = await page.evaluate(() => document.body.innerText.includes('Download validated file'))
    const msg = await page.evaluate(() => (document.body.innerText.match(/Could not meet those constraints\.([\s\S]{0,140})/) || [])[1]?.trim() ?? '')
    record('signature · 4000x4000 under 2KB fails with explanation', !stillDownloadable, msg.slice(0, 110))
    await page.close()
  }

  // 3-5. Exact dimension presets
  for (const [route, w, h] of [
    ['/resize-to-600x600', 600, 600],
    ['/resize-to-200x230', 200, 230],
    ['/passport-photo-35x45mm', 413, 531],
  ]) {
    await clear(OUT)
    const page = await prepare(browser, route)
    const input = await page.$('input[type=file]')
    await input.uploadFile(path.join(FIX, 'landscape.jpg'))
    await page.waitForFunction(() => document.body.innerText.includes('Download'), { timeout: 90000 })
    await clickByText(page, 'Download')
    let file = null
    for (let i = 0; i < 40 && !file; i++) { await sleep(200); file = await newest(OUT) }
    await sleep(200)
    const d = await dims(page, file)
    const { size } = await stat(file)
    record(`${route} → ${w}x${h}`, d?.w === w && d?.h === h, `got ${d?.w}x${d?.h}, ${size} B`)
    await page.close()
  }

  // 6. Resize with a byte cap
  {
    await clear(OUT)
    const page = await prepare(browser, '/resize-image')
    const input = await page.$('input[type=file]')
    await input.uploadFile(path.join(FIX, 'big-photo.jpg'))
    await page.waitForFunction(() => document.body.innerText.includes('Download'), { timeout: 90000 })
    const previousUrl = await page.$eval('img[alt="Resized output"]', (img) => img.src)
    await setNumber(page, 2, 30)
    await page.waitForFunction(() => [...document.querySelectorAll('main button')]
      .some((button) => button.textContent.includes('Download verified image') && button.disabled))
    await page.waitForFunction((oldUrl) => {
      const result = document.querySelector('img[alt="Resized output"]')
      const download = [...document.querySelectorAll('main button')]
        .find((button) => button.textContent.includes('Download verified image'))
      return result?.src !== oldUrl && download && !download.disabled
    }, { timeout: 60000 }, previousUrl)
    const shown = await page.evaluate(() => (document.body.innerText.match(/Size: ([\d.]+ KB)/) || [])[1] ?? '')
    await clickByText(page, 'Download')
    let file = null
    for (let i = 0; i < 40 && !file; i++) { await sleep(200); file = await newest(OUT) }
    const { size } = await stat(file)
    const d = await dims(page, file)
    record('resize · 600x600 capped at 30KB', d.w === 600 && d.h === 600 && size <= 30_000 && Boolean(shown), `${size} bytes, shown as ${shown}`)
    await page.close()
  }

  // 7. Print sheet → real PDF with A4 MediaBox
  {
    await clear(OUT)
    const page = await prepare(browser, '/passport-photo-print-sheet')
    const input = await page.$('input[type=file]')
    await input.uploadFile(path.join(FIX, 'portrait.jpg'))
    await page.waitForFunction(() => document.body.innerText.includes('Download PDF sheet'), { timeout: 90000 })
    await clickByText(page, 'Download PDF sheet')
    let file = null
    for (let i = 0; i < 40 && !file; i++) { await sleep(200); file = await newest(OUT) }
    await sleep(200)
    const buf = await readFile(file)
    const text = buf.toString('latin1')
    const isPdf = text.startsWith('%PDF-1.4') && text.trimEnd().endsWith('%%EOF')
    const mediaBox = text.match(/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/)
    const a4 = mediaBox && Math.abs(Number(mediaBox[1]) - 595.28) < 0.5 && Math.abs(Number(mediaBox[2]) - 841.89) < 0.5
    record('print sheet · valid PDF with A4 page box', isPdf && a4, `bytes=${buf.length}, MediaBox=${mediaBox ? `${mediaBox[1]}x${mediaBox[2]}` : 'missing'}`)
    await page.close()
  }

  // 8. Mobile layout for every new route
  for (const route of ['/signature-under-20kb', '/resize-image', '/resize-to-600x600', '/passport-photo-35x45mm', '/passport-photo-print-sheet']) {
    const page = await browser.newPage()
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    await page.goto(BASE + route, { waitUntil: 'networkidle2' })
    const m = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, i: window.innerWidth }))
    record(`mobile 390px · ${route}`, m.s <= m.i + 1, `scroll=${m.s} inner=${m.i}`)
    await page.close()
  }
} catch (e) {
  record('tool test harness', false, e.message)
} finally {
  if (browser) await browser.close()
  server.kill('SIGTERM')
}

const failed = results.filter((r) => !r.pass)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
