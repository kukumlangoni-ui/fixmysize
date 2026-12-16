// Capture reference screenshots of the current build.
// Run: node scripts/screenshots.mjs [baseUrl]
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const PORT = 4398
const BASE = process.argv[2] || `http://localhost:${PORT}`
const OUT = path.resolve(import.meta.dirname, '..', 'test', 'out', 'screenshots')

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  cwd: path.resolve(import.meta.dirname, '..'),
  stdio: 'ignore',
})
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
for (let i = 0; i < 40; i++) {
  try {
    if ((await fetch(BASE)).ok) break
  } catch {
    await sleep(300)
  }
}

await mkdir(OUT, { recursive: true })
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] })

const shots = [
  ['/', 'home-desktop', 1280, 900],
  ['/compress-to-20kb', 'compress-20kb-desktop', 1280, 900],
  ['/', 'home-mobile', 390, 844],
]

for (const [route, name, width, height] of shots) {
  const page = await browser.newPage()
  await page.setViewport({ width, height, deviceScaleFactor: 2 })
  await page.goto(BASE + route, { waitUntil: 'networkidle2' })
  await page.screenshot({ path: path.join(OUT, `${name}.png`) })
  console.log('saved', name)
  await page.close()
}

await browser.close()
server.kill('SIGTERM')
