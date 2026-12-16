// End-to-end compression tests in real Chrome.
//
//   npm run build && npm run test:e2e
//
// Uploads real fixtures through the real file input, waits for the UI to
// settle, downloads the produced file and inspects its actual byte count on
// disk. Nothing here mocks the canvas pipeline.
import { spawn } from 'node:child_process'
import { mkdir, readdir, rm, stat, readFile } from 'node:fs/promises'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const PORT = 4399
const BASE = `http://localhost:${PORT}`
const ROOT = path.resolve(import.meta.dirname, '..')
const OUT = path.join(ROOT, 'test', 'out')
const FIX = path.join(ROOT, 'test', 'fixtures')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const CASES = [
  { name: '20KB · large landscape JPEG', route: '/compress-to-20kb', fixture: 'big-photo.jpg', limit: 20 * 1000 },
  { name: '48KB · large landscape JPEG', route: '/compress-to-48kb', fixture: 'big-photo.jpg', limit: 48 * 1000 },
  { name: '50KB · large landscape JPEG', route: '/', fixture: 'big-photo.jpg', limit: 50 * 1000 },
  { name: '100KB · portrait JPEG', route: '/compress-to-100kb', fixture: 'portrait.jpg', limit: 100 * 1000 },
  { name: '200KB · landscape JPEG', route: '/compress-to-200kb', fixture: 'landscape.jpg', limit: 200 * 1000 },
  { name: '50KB · transparent PNG', route: '/', fixture: 'transparent.png', limit: 50 * 1000 },
  { name: '20KB · large transparent PNG', route: '/compress-to-20kb', fixture: 'transparent-large.png', limit: 20 * 1000 },
  { name: '50KB · already-small JPEG', route: '/', fixture: 'small.jpg', limit: 50 * 1000 },
  { name: '20KB · 24MP high-resolution JPEG', route: '/compress-to-20kb', fixture: 'huge.jpg', limit: 20 * 1000 },
  { name: '50KB · WebP download has a WebP extension', route: '/', fixture: 'small.webp', limit: 50 * 1000, ext: '.webp' },
  { name: 'corrupted JPEG → error', route: '/', fixture: 'corrupt.jpg', expectError: true },
  { name: 'unsupported .txt → error', route: '/', fixture: 'note.txt', expectError: true },
]

const results = []
const record = (name, pass, detail) => {
  results.push({ name, pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok) return true
    } catch {
      /* not up yet */
    }
    await sleep(300)
  }
  throw new Error(`Server did not start at ${url}`)
}

async function clearDir(dir) {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
}

async function newestDownload(dir) {
  const files = (await readdir(dir)).filter((f) => !f.endsWith('.crdownload'))
  if (!files.length) return null
  const withStats = await Promise.all(
    files.map(async (f) => ({ f, s: await stat(path.join(dir, f)) })),
  )
  withStats.sort((a, b) => b.s.mtimeMs - a.s.mtimeMs)
  return path.join(dir, withStats[0].f)
}

async function decodeImage(page, file) {
  const buf = await readFile(file)
  return page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)]))
    const dimensions = [bitmap.width, bitmap.height]
    bitmap.close()
    return dimensions
  }, [...buf])
}

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  cwd: ROOT,
  stdio: 'ignore',
  detached: false,
})

let browser
try {
  await waitForServer(BASE)
  browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-device-scale-factor=1'],
  })

  for (const c of CASES) {
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 900 })
    const client = await page.createCDPSession()
    await clearDir(OUT)
    await client.send('Browser.setDownloadBehavior', {
      behavior: 'allow',
      downloadPath: OUT,
      eventsEnabled: true,
    })

    const consoleErrors = []
    page.on('pageerror', (e) => consoleErrors.push(String(e)))

    await page.goto(`${BASE}${c.route}`, { waitUntil: 'networkidle2' })

    const input = await page.$('input[type=file]')
    await input.uploadFile(path.join(FIX, c.fixture))

    await page.waitForFunction(
      () => {
        const t = document.body.innerText
        return t.includes('Download Fixed Image') || t.includes("Something didn't work")
      },
      { timeout: 90000 },
    )

    const bodyText = await page.evaluate(() => document.body.innerText)

    if (c.expectError) {
      const errored = bodyText.includes("Something didn't work")
      const reason = (bodyText.split("Something didn't work")[1] || '').trim().split('\n')[0]
      record(c.name, errored, errored ? `shown: "${reason.slice(0, 90)}"` : 'no error state rendered')
      await page.close()
      continue
    }

    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Download Fixed Image'))
      btn.click()
    })

    let file = null
    for (let i = 0; i < 60 && !file; i++) {
      await sleep(200)
      file = await newestDownload(OUT)
    }

    if (!file) {
      record(c.name, false, 'no download produced')
      await page.close()
      continue
    }

    await sleep(250)
    const { size } = await stat(file)
    const [w, h] = await decodeImage(page, file)
    const ui = await page.evaluate(() => {
      const details = [...document.querySelectorAll('main summary')].find((el) => el.textContent === 'Exact file size')
      return {
        size: document.querySelector('main').innerText.match(/within (\d+) KB limit/i)?.[1],
        hasUnits: /\d+(?:\.\d+)? (?:KB|MB)/.test(document.querySelector('main').innerText),
        closed: details?.parentElement.open === false,
        exact: Number(details?.parentElement.textContent.match(/([\d,]+) bytes/)?.[1]?.replaceAll(',', '')),
      }
    })
    const pass = size <= c.limit && file.endsWith(c.ext ?? '.jpg') && w > 0 && h > 0 && consoleErrors.length === 0
      && Number(ui.size) * 1000 === c.limit && ui.hasUnits && ui.closed && ui.exact === size
    record(
      c.name,
      pass,
      `downloaded ${size.toLocaleString('en-US')} bytes (limit ${c.limit.toLocaleString('en-US')}), decoded ${w}x${h}, UI details ${ui.exact}${consoleErrors.length ? `, pageerrors=${consoleErrors.length}` : ''}`,
    )
    await page.close()
  }

  // Reset behaviour: after compression, "Try another" must return to the dropzone.
  {
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 900 })
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle2' })
    const input = await page.$('input[type=file]')
    await input.uploadFile(path.join(FIX, 'small.jpg'))
    await page.waitForFunction(() => document.body.innerText.includes('Download Fixed Image'), { timeout: 60000 })
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Try another'))
      btn.click()
    })
    const backToDropzone = await page.evaluate(() => document.body.innerText.includes('Drop your image here'))
    record('reset returns to dropzone (object URLs cleaned)', backToDropzone)
    await page.close()
  }

  // Mobile layout: no horizontal overflow on any tool route.
  for (const route of ['/', '/compress-to-20kb', '/compress-to-48kb', '/compress-to-100kb', '/compress-to-200kb']) {
    const page = await browser.newPage()
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle2' })
    const dims = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      inner: window.innerWidth,
      h1: document.querySelector('h1')?.textContent?.trim() ?? '',
    }))
    record(`mobile 390px · ${route} no horizontal scroll`, dims.scroll <= dims.inner + 1, `scroll=${dims.scroll} inner=${dims.inner} h1="${dims.h1.slice(0, 40)}"`)
    await page.close()
  }
} catch (err) {
  record('test harness', false, err.message)
} finally {
  if (browser) await browser.close()
  server.kill('SIGTERM')
}

const failed = results.filter((r) => !r.pass)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
if (failed.length) {
  console.log('FAILED:')
  for (const f of failed) console.log(` - ${f.name}: ${f.detail}`)
  process.exit(1)
}
