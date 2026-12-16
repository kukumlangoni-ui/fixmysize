// Build-time prerender: renders the real App markup into each HTML entry so
// crawlers and social unfurlers see content without executing JavaScript.
// No server is involved — this runs once during `npm run build`.
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const distFile = (name) => fileURLToPath(new URL(`../dist/${name}`, import.meta.url))
const { render } = await import(new URL('../dist-ssr/entry-server.js', import.meta.url).href)

const routes = [
  ['index.html', '/'],
  ['photo-and-signature-checker.html', '/photo-and-signature-checker'],
  ['compress-to-20kb.html', '/compress-to-20kb'],
  ['compress-to-48kb.html', '/compress-to-48kb'],
  ['compress-to-100kb.html', '/compress-to-100kb'],
  ['compress-to-200kb.html', '/compress-to-200kb'],
  ['signature-under-20kb.html', '/signature-under-20kb'],
  ['resize-image.html', '/resize-image'],
  ['resize-to-600x600.html', '/resize-to-600x600'],
  ['resize-to-200x230.html', '/resize-to-200x230'],
  ['resize-to-1080x1350.html', '/resize-to-1080x1350'],
  ['passport-photo-35x45mm.html', '/passport-photo-35x45mm'],
  ['passport-photo-print-sheet.html', '/passport-photo-print-sheet'],
]

for (const [file, pathname] of routes) {
  const filePath = distFile(file)
  let html
  try {
    html = await readFile(filePath, 'utf8')
  } catch {
    continue // entry not part of this build (e.g. Phase 2 pages before they exist)
  }
  const markup = render(pathname)
  const next = html.replace('<div id="root"></div>', `<div id="root">${markup}</div>`)
  if (next === html) {
    console.warn(`⚠ no root placeholder in ${file} — skipped`)
    continue
  }
  await writeFile(filePath, next)
  console.log(`✓ prerendered ${pathname} → dist/${file} (${markup.length} chars)`)
}
