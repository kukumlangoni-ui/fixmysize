// Raw-HTML SEO verification against a running server (wrangler pages dev).
// Fetches each URL without executing JavaScript and asserts what a crawler
// would actually receive. Run: node scripts/seo-check.mjs http://127.0.0.1:4400
const BASE = (process.argv[2] || 'http://127.0.0.1:4400').replace(/\/$/, '')

const get = async (p) => {
  const res = await fetch(BASE + p, { redirect: 'manual' })
  return { status: res.status, url: res.headers.get('location') || p, html: await res.text() }
}

const sitemap = await get('/sitemap.xml')
if (sitemap.status !== 200) {
  console.error('sitemap.xml unreachable:', sitemap.status)
  process.exit(1)
}
const locs = [...sitemap.html.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
const paths = locs.map((u) => new URL(u).pathname)

const rows = []
const titles = new Map()
const descs = new Map()
let failures = 0

for (const p of paths) {
  const { status, html } = await get(p)
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1]?.trim() ?? ''
  const desc = html.match(/<meta name="description" content="([^"]*)"/)?.[1]?.trim() ?? ''
  const canonical = html.match(/<link rel="canonical" href="([^"]*)"/)?.[1]?.trim() ?? ''
  const h1s = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => m[1].replace(/<[^>]*>/g, '').trim())
  const root = html.match(/<div id="root">([\s\S]*)<\/div>\s*<\/body>/)?.[1] ?? ''
  const text = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  const links = [...html.matchAll(/href="(\/[^"#]*)"/g)].map((m) => m[1])
  const noindex = /name="robots"[^>]*noindex/.test(html)
  const jsonld = (html.match(/application\/ld\+json/g) || []).length
  const expectCanonical = BASE.replace('http://127.0.0.1:4400', 'https://fixmysize.pages.dev') + (p === '/' ? '/' : p)

  const problems = []
  if (status !== 200) problems.push(`status ${status}`)
  if (!title) problems.push('no title')
  if (!desc) problems.push('no description')
  if (canonical !== expectCanonical) problems.push(`canonical ${canonical || 'missing'}`)
  if (h1s.length !== 1) problems.push(`${h1s.length} h1 tags`)
  else if (h1s[0].length < 10) problems.push('weak h1')
  if (noindex) problems.push('noindex present')
  if (text.length < 900) problems.push(`thin text (${text.length})`)
  if (links.length < 3) problems.push(`only ${links.length} internal links`)

  const isTool = p === '/' || p.startsWith('/compress-to-')
  if (isTool && root.length < 2000) problems.push(`not prerendered (${root.length} chars in #root)`)
  if (isTool && jsonld < 1) problems.push('no structured data')

  if (titles.has(title)) problems.push(`duplicate title (also ${titles.get(title)})`)
  else titles.set(title, p)
  if (descs.has(desc)) problems.push(`duplicate description (also ${descs.get(desc)})`)
  else descs.set(desc, p)

  if (problems.length) failures++
  rows.push({ p, status, h1: h1s[0]?.slice(0, 46) ?? '', text: text.length, links: links.length, jsonld, ok: !problems.length, problems })
}

// Unknown routes must 404, not soft-serve the homepage.
for (const bad of ['/definitely-not-a-page', '/compress-to-999kb']) {
  const { status } = await get(bad)
  const ok = status === 404
  if (!ok) failures++
  rows.push({ p: bad, status, h1: '(404 expected)', text: 0, links: 0, jsonld: 0, ok, problems: ok ? [] : [`status ${status}, expected 404`] })
}

for (const r of rows) {
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.status}  ${r.p.padEnd(34)} text=${String(r.text).padStart(5)} links=${String(r.links).padStart(2)} ld+json=${r.jsonld}  ${r.h1}`)
  for (const p of r.problems) console.log(`        → ${p}`)
}
console.log(`\n${rows.length - failures}/${rows.length} checks passed`)
process.exit(failures ? 1 : 0)
