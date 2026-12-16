import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import puppeteer from 'puppeteer-core'
import { preview } from 'vite'

const dir = await mkdtemp(join(tmpdir(), 'fixmysize-checker-'))
const server = await preview({ preview: { port: 4288, host: '127.0.0.1' } })
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] })
const origin = server.resolvedUrls.local[0].replace(/\/$/, '')
try {
  const page = await browser.newPage()
  await page.setRequestInterception(true)
  const afterFiles = []
  let active = false
  page.on('request', req => {
    const url = new URL(req.url())
    if (active) afterFiles.push([req.method(), url.pathname, req.hasPostData()])
    if (url.origin !== origin || req.method() !== 'GET') return req.abort()
    return req.continue()
  })
  const response = await page.goto(origin + '/photo-and-signature-checker')
  assert.equal(response.status(), 200)
  assert.match(await response.text(), /<h1[^>]*>Photo and signature checker<\/h1>/)
  assert.equal(await page.$eval('meta[name=robots]', el => el.content), 'noindex, follow')
  const bytes = await page.evaluate(() => ['image/png', 'image/jpeg'].map(type => {
    const c = document.createElement('canvas')
    c.width = 80
    c.height = 40
    c.getContext('2d').fillRect(10, 10, 40, 20)
    return c.toDataURL(type).split(',')[1]
  }))
  const photo = join(dir, 'private-photo.jpg')
  const signature = join(dir, 'private-signature.jpg')
  const bad = join(dir, 'invalid.jpg')
  await writeFile(photo, Buffer.from(bytes[0], 'base64'))
  await writeFile(signature, Buffer.from(bytes[1], 'base64'))
  await writeFile(bad, Buffer.from([255, 216, 255, 0, 1]))
  const inputs = await page.$$('input[type=file]')
  active = true
  await inputs[0].uploadFile(photo)
  await inputs[1].uploadFile(signature)
  await page.waitForFunction(() => document.body.innerText.includes('PNG · 80') && document.body.innerText.includes('JPEG · 80'))
  assert.doesNotMatch(await page.$eval('main', el => el.innerText), /private-photo|private-signature/)
  const fields = await page.$$('input[type=number]')
  for (const field of [fields[1], fields[5]]) await field.type('10')
  await page.waitForFunction(() => document.body.innerText.includes('Both files match'))
  // Let the browser use its actual decoder, but hold one decode until a
  // regular user edit changes an otherwise valid rule in the same panel.
  await page.evaluate(() => {
    const decode = window.createImageBitmap.bind(window)
    window.createImageBitmap = async (...args) => {
      await new Promise(resolve => {
        document.body.addEventListener('fixture-release-image-decode', resolve, { once: true })
        document.body.dataset.decodePending = 'true'
      })
      return decode(...args)
    }
    document.body.addEventListener('fixture-release-image-decode', () => { window.createImageBitmap = decode }, { once: true })
  })
  await inputs[0].uploadFile(photo)
  await page.waitForFunction(() => document.body.dataset.decodePending === 'true')
  await fields[2].type('81')
  await page.evaluate(() => document.body.dispatchEvent(new Event('fixture-release-image-decode')))
  await page.waitForFunction(() => document.body.innerText.includes('Width does not match') && document.body.innerText.includes('One or more files do not pass.'))
  assert.doesNotMatch(await page.$eval('main', el => el.innerText), /Both files match/)
  await fields[0].type('11')
  await page.waitForFunction(() => document.body.innerText.includes('Invalid rules'))
  await inputs[1].uploadFile(bad)
  await page.waitForFunction(() => document.body.innerText.includes('could not be decoded'))
  assert.deepEqual(afterFiles, [], 'No network request after file selection and rule changes')
  await page.setViewport({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  assert.equal((await page.goto(origin + '/signature-under-20kb')).status(), 200)
  console.log('Prerender/noindex, actual MIME/dimensions, KB, invalid rules/files, mobile, and zero file network requests passed.')
} finally {
  await browser.close()
  server.httpServer.close()
  await rm(dir, { recursive: true, force: true })
}
