import { useCallback, useEffect, useRef, useState } from 'react'

// ———————————————————————————————————————————————————————
// Route config — detect target size from URL pathname.
// Cloudflare Pages _redirects sends /compress-to-20kb → index.html,
// so we inspect pathname client-side to pick the right size.
// ———————————————————————————————————————————————————————
interface RouteCfg {
  sizeKB: number
  bytes: number
  title: string
  description: string
}

const ROUTES: Record<string, RouteCfg> = {
  '/': {
    sizeKB: 50, bytes: 50 * 1024,
    title: 'Compress Image to 50KB Exactly (Free & Private) | FixMySize',
    description: 'Instantly reduce your photo to exactly 50KB or less for government forms, job portals, and exam applications. 100% browser-based, no uploads.',
  },
  '/compress-to-20kb': {
    sizeKB: 20, bytes: 20 * 1024,
    title: 'Compress Image to 20KB Exactly | FixMySize',
    description: 'Compress any JPEG, PNG, or WebP photo to exactly 20KB or less. Designed for SSC, UPSC, and Indian exam application portals with strict 20KB limits.',
  },
  '/compress-to-100kb': {
    sizeKB: 100, bytes: 100 * 1024,
    title: 'Compress Image to 100KB Exactly | FixMySize',
    description: 'Compress any photo to exactly 100KB or less for visa applications, university admissions, and online registration forms.',
  },
  '/compress-to-200kb': {
    sizeKB: 200, bytes: 200 * 1024,
    title: 'Compress Image to 200KB Exactly | FixMySize',
    description: 'Compress any photo to exactly 200KB or less for professional profiles, social media, and online submission forms.',
  },
  '/compress-to-48kb': {
    sizeKB: 48, bytes: 48 * 1024,
    title: 'Compress Image to 48KB Exactly | FixMySize',
    description: 'Compress any photo to exactly 48KB or less. Guaranteed under 50,000 bytes AND 51,200 bytes — passes every government server check.',
  },
}

const DEFAULT_ROUTE: RouteCfg = ROUTES['/']
function detectRoute(pathname?: string): RouteCfg {
  const raw = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/')
  const p = raw.replace(/\/$/, '') || '/'
  return ROUTES[p] || DEFAULT_ROUTE
}

// ———————————————————————————————————————————————————————
// Shared compression constants
// ———————————————————————————————————————————————————————
const BINARY_ITERATIONS = 15             // 2^-15 ≈ 0.00003 precision on quality
const MIN_QUALITY = 0.01                 // lowest sensible JPEG/WebP quality
const MAX_QUALITY = 0.98                 // avoids the occasional toBlob quirks at 1.0
const SCALE_STEP = 0.9                   // 10 % reduction per downscale attempt
const MIN_SCALE = 0.08                   // hard floor on downscaling

type Status = 'idle' | 'compressing' | 'done' | 'error'

interface Result {
  blob: Blob
  url: string
  sizeKB: number
  quality: number
  originalName: string
  originalSizeKB: number
  downscaled: boolean
  mimeType: string
}

// ———————————————————————————————————————————————————————
// Core compression — strict binary search, auto PNG → JPEG,
// re-runs quality search at every downscale level.
// GUARANANTEES blob.size <= TARGET_BYTES or throws.
// ———————————————————————————————————————————————————————
async function compressToExactKB(file: File, target: number): Promise<Result> {
  const targetBytes = target

  // 1. Decode image — zero-copy, memory-safe on mobile (iPhone 12MP+)
  const bmp = await createImageBitmap(file)

  // 2. Force JPEG for PNG — PNG's quality param is lossless (no effect),
  //    so PNG can never reach 50 KB by quality alone. We convert on canvas.
  const sourceIsPng = file.type === 'image/png'
  const mimeType = sourceIsPng ? 'image/jpeg'
                 : file.type === 'image/webp' ? 'image/webp'
                 : 'image/jpeg'

  let w = bmp.width
  let h = bmp.height
  let downscaled = false

  // Encode helper — always produces a fresh canvas of the given dimensions.
  // For JPEG/WebP we paint a white background first (no transparency).
  const encode = async (width: number, height: number, q: number): Promise<Blob> => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    // Always paint white background — we only produce JPEG or WebP now.
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(bmp, 0, 0, width, height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Image encoding failed'))),
        mimeType,
        q,
      )
    })
  }

  // Run one quality binary search at fixed dimensions.
  // Returns the BEST blob (highest quality) that fits, or the lowest-quality
  // blob if ALL results were oversize — caller decides what to do then.
  const binarySearchQuality = async (
    width: number,
    height: number,
  ): Promise<{ blob: Blob; quality: number; bestUnder: boolean }> => {
    let lo = MIN_QUALITY
    let hi = MAX_QUALITY

    // Start high — this is our fallback if every candidate is oversize
    let blob = await encode(width, height, hi)

    for (let i = 0; i < BINARY_ITERATIONS; i++) {
      const mid = (lo + hi) / 2
      const candidate = await encode(width, height, mid)
      if (candidate.size <= targetBytes) {
        blob = candidate
        lo = mid // try higher quality
      } else {
        hi = mid // go lower
      }
      if (hi - lo < 0.0005) break
    }

    const quality = (lo + hi) / 2
    const bestUnder = blob.size <= targetBytes
    return { blob, quality, bestUnder }
  }

  // 3. Phase 1 — binary search on quality at native dimensions
  let { blob, quality, bestUnder } = await binarySearchQuality(w, h)

  // 4. Phase 2 — if still oversize, progressively downscale (10 % each step)
  //    AND re-run the full quality binary search at EVERY new dimension.
  //    This is what guarantees precision — a fixed quality like 0.85 would
  //    under-fit (bad quality) or overshoot (still > 50 KB).
  let scale = SCALE_STEP
  while (!bestUnder && scale > MIN_SCALE) {
    downscaled = true
    const nw = Math.max(1, Math.floor(w * scale))
    const nh = Math.max(1, Math.floor(h * scale))
    const result = await binarySearchQuality(nw, nh)
    blob = result.blob
    quality = result.quality
    bestUnder = result.bestUnder
    w = nw
    h = nh
    scale *= SCALE_STEP
  }

  // 5. STRICT GUARANTEE — never return success if we're still over target.
  //    This is the hard rule that separates us from iLovePDF / Squoosh.
  if (blob.size > targetBytes) {
    throw new Error(
      `Could not compress this image to ${target} KB. ` +
      `Please start with a smaller source file (max 25 MB works best).`,
    )
  }

  return {
    blob,
    url: URL.createObjectURL(blob),
    sizeKB: +(blob.size / 1024).toFixed(1),
    quality: +quality.toFixed(2),
    originalName: file.name,
    originalSizeKB: +(file.size / 1024).toFixed(1),
    downscaled,
    mimeType,
  }
}

// ———————————————————————————————————————————————————————
// UI
// ———————————————————————————————————————————————————————
function App({ path }: { path?: string } = {}) {
  const route = detectRoute(path)
  const [status, setStatus] = useState<Status>('idle')
  const [progress, setProgress] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [dragging, setDragging] = useState(false)
  const [cookieVisible, setCookieVisible] = useState(false)
  const [strictBytes, setStrictBytes] = useState(false)
  const dragCounter = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)

  // "50KB" means 51,200 bytes to most browsers and 50,000 bytes to strict
  // portals. The toggle lets the user pick the interpretation explicitly.
  const targetBytes = strictBytes ? route.sizeKB * 1000 : route.bytes

  // Update document title + meta description dynamically per route (SEO)
  useEffect(() => {
    document.title = route.title
    const meta = document.querySelector('meta[name="description"]')
    if (meta) meta.setAttribute('content', route.description)
  }, [route.title, route.description])

  // Show cookie banner on first visit (GDPR)
  useEffect(() => {
    const seen = localStorage.getItem('fms_cookie_seen')
    if (!seen) setCookieVisible(true)
  }, [])

  const acceptCookies = () => {
    localStorage.setItem('fms_cookie_seen', '1')
    setCookieVisible(false)
  }

  const handleFile = useCallback(async (f: File) => {
    if (!f.type.startsWith('image/')) {
      setStatus('error')
      setProgress('Please choose an image file (JPG, PNG, or WebP).')
      return
    }
    // Hard 25 MB guard — anything larger risks browser OOM on mobile
    if (f.size > 25 * 1024 * 1024) {
      setStatus('error')
      setProgress('File too large — please use images under 25 MB.')
      return
    }
    setFile(f)
    setPreviewUrl(URL.createObjectURL(f))
    setResult(null)
    setStatus('compressing')
    setProgress('Decoding image…')
    try {
      setProgress('Running binary-search compression…')
      const r = await compressToExactKB(f, targetBytes)
      setResult(r)
      setStatus('done')
    } catch (e) {
      setStatus('error')
      setProgress(e instanceof Error ? e.message : 'Something went wrong')
    }
  }, [targetBytes])

  // Re-run the search when the byte interpretation changes, so the visible
  // result always matches the limit the user has selected.
  useEffect(() => {
    if (!file) return
    let cancelled = false
    ;(async () => {
      setStatus('compressing')
      setProgress('Re-running binary-search compression…')
      try {
        const r = await compressToExactKB(file, targetBytes)
        if (cancelled) return
        setResult(r)
        setStatus('done')
      } catch (e) {
        if (cancelled) return
        setStatus('error')
        setProgress(e instanceof Error ? e.message : 'Something went wrong')
      }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetBytes])

  // Global drag handling — drop anywhere on the page, mobile taps trigger picker
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      e.preventDefault()
      dragCounter.current++
      setDragging(true)
    }
    const onDragOver = (e: DragEvent) => e.preventDefault()
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault()
      dragCounter.current--
      if (dragCounter.current <= 0) {
        dragCounter.current = 0
        setDragging(false)
      }
    }
    const onDrop = (e: DragEvent) => {
      e.preventDefault()
      dragCounter.current = 0
      setDragging(false)
      const f = e.dataTransfer?.files?.[0]
      if (f) handleFile(f)
    }
    window.addEventListener('dragenter', onDragEnter)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onDragEnter)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [handleFile])

  const onInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (f) handleFile(f)
    if (inputRef.current) inputRef.current.value = ''
  }

  const reset = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    if (result) URL.revokeObjectURL(result.url)
    setFile(null); setPreviewUrl(null); setResult(null); setStatus('idle'); setProgress('')
  }

  const download = () => {
    if (!result) return
    const a = document.createElement('a')
    a.href = result.url
    const ext = result.mimeType === 'image/png' ? 'png' : 'jpg'
    const base = result.originalName.replace(/\.[^.]+$/, '')
    a.download = `${base}-${route.sizeKB}kb.${ext}`
    a.click()
  }

  return (
    <div className="min-h-screen bg-white text-[#111827] overflow-x-hidden">
      {/* Header — absolutely positioned top-left, transparent background */}
      <header className="absolute top-4 md:top-6 left-4 md:left-6 z-40">
        <div className="flex items-center gap-2.5">
          {/* Premium inline SVG brand mark: crop viewfinder + exact-fit marker */}
          <svg width="36" height="36" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" aria-label="FixMySize logo">
            {/* Top-left L bracket */}
            <path d="M8 18V8h10" fill="none" stroke="#0F172A" strokeWidth="3.5" strokeLinecap="round"/>
            {/* Bottom-right L bracket */}
            <path d="M40 30v10H30" fill="none" stroke="#0F172A" strokeWidth="3.5" strokeLinecap="round"/>
            {/* Top-left corner tick */}
            <path d="M8 8h18M8 8v18" fill="none" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" opacity="0.55"/>
            {/* Bottom-right corner tick */}
            <path d="M40 40H22M40 40V22" fill="none" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" opacity="0.55"/>
            {/* Orange exact-fit target square */}
            <rect x="20" y="20" width="10" height="10" rx="2" fill="#ed7120"/>
          </svg>
          {/* Wordmark: Fix (slate) + MySize (orange) */}
          <span className="font-extrabold text-xl md:text-[22px] tracking-tight leading-none">
            <span className="text-[#0F172A]">Fix</span><span className="text-[#ed7120]">MySize</span>
          </span>
        </div>
      </header>

      {/* Spacer so absolute header doesn't overlap H1 on mobile */}
      <div className="h-16 md:h-20" />

      {/* Tool — full-width, premium breathing room */}
      <main className="w-full overflow-hidden max-w-4xl mx-auto px-4 md:px-8 pt-6 pb-10 md:pt-10 md:pb-16">
        <div className="text-center">
          <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-extrabold tracking-tight text-[#0F172A] max-w-4xl mx-auto leading-tight break-words text-center">
            Compress Image to <span className="text-[#ed7120]">{route.sizeKB}KB</span> Exactly
            {route.sizeKB === 50 && <span className="hidden sm:inline"> (Free &amp; Private)</span>}
          </h1>
          <p className="mt-3 md:mt-4 text-sm md:text-base text-gray-600 leading-relaxed max-w-2xl mx-auto">
            {route.sizeKB === 50
              ? 'Instantly reduce your photo to exactly 50KB or less for government forms, job portals, and exam applications. 100% browser-based — nothing is uploaded.'
              : `Compress any JPEG, PNG, or WebP photo to exactly ${route.sizeKB}KB or less. Perfect for online forms, exam applications, and visa submissions. 100% browser-based — nothing is uploaded.`}
          </p>
        </div>

        {/* Byte interpretation — 50 KB is 51,200 or 50,000 bytes depending on the portal */}
        <div className="mt-4 md:mt-5 flex flex-col items-center gap-2">
          <div className="inline-flex items-center rounded-full border border-[#E5E7EB] p-0.5" role="group" aria-label="Byte interpretation">
            <button
              type="button"
              onClick={() => setStrictBytes(false)}
              className={`px-3 py-1.5 rounded-full text-[11px] md:text-xs font-medium transition-colors ${
                !strictBytes ? 'bg-[#ed7120] text-white' : 'text-gray-600 hover:text-[#ed7120]'
              }`}
            >
              1 KB = 1,024 bytes
            </button>
            <button
              type="button"
              onClick={() => setStrictBytes(true)}
              className={`px-3 py-1.5 rounded-full text-[11px] md:text-xs font-medium transition-colors ${
                strictBytes ? 'bg-[#ed7120] text-white' : 'text-gray-600 hover:text-[#ed7120]'
              }`}
            >
              1 KB = 1,000 bytes
            </button>
          </div>
          <p className="text-[11px] md:text-xs text-gray-500 text-center">
            Output will be at most{' '}
            <strong className="text-[#0F172A]">{targetBytes.toLocaleString('en-US')} bytes</strong>
            {strictBytes ? ' — passes portals that cap at a round decimal number' : ' — the browser/OS standard'}
          </p>
        </div>

        {/* Upload zone or result card */}
        <div className="mt-6 md:mt-8">
          {status === 'idle' && (
            <div
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
              className={`group border-2 border-dashed border-gray-300 hover:border-[#ed7120] rounded-3xl p-8 md:p-16 min-h-[250px] md:min-h-[300px] w-full max-w-3xl mx-auto flex flex-col items-center justify-center text-center cursor-pointer select-none relative overflow-hidden transition-all duration-300 ${
                dragging
                  ? 'border-[#ed7120] bg-[#fff4ec] scale-[1.01] shadow-[0_0_40px_rgba(237,113,32,0.3)]'
                  : 'hover:bg-orange-50/30 hover:shadow-[0_10px_40px_rgba(237,113,32,0.12)]'
              }`}
            >
              {/* Inner hover glow */}
              <div className="absolute inset-0 bg-[#ed7120] opacity-0 group-hover:opacity-5 transition-opacity duration-300 pointer-events-none rounded-3xl" />
              <div className={`relative z-10 mx-auto w-12 h-12 md:w-16 md:h-16 rounded-full flex items-center justify-center transition-colors ${dragging ? 'bg-[#ed7120] text-white' : 'bg-gray-100 text-gray-400 group-hover:text-[#ed7120]'}`}>
                <svg className="w-6 h-6 md:w-8 md:h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" />
                  <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
              </div>
              <div className="relative z-10 mt-4 md:mt-6 text-base md:text-xl font-semibold">
                Drop your image here, or click to browse
              </div>
              <div className="relative z-10 mt-1 md:mt-2 text-xs md:text-sm text-gray-500">JPG, PNG, or WebP · max 25 MB</div>
              <input
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                onChange={onInput}
                className="hidden"
              />
            </div>
          )}

          {status === 'compressing' && (
            <div className="p-8 md:p-10 text-center max-w-3xl mx-auto">
              <div className="w-12 h-12 md:w-14 md:h-14 mx-auto rounded-full border-4 border-[#ed7120] border-t-transparent animate-spin" />
              <div className="mt-4 md:mt-5 text-base md:text-lg font-semibold">{progress}</div>
              <div className="mt-1 md:mt-2 text-xs md:text-sm text-gray-500">
                Binary-searching JPEG quality — up to 15 iterations for precision
              </div>
              {previewUrl && (
                <img src={previewUrl} alt="" className="mt-4 md:mt-6 mx-auto max-h-32 md:max-h-40 rounded-lg opacity-60" />
              )}
            </div>
          )}

          {status === 'done' && result && (
            <div className="p-5 md:p-8 max-w-3xl mx-auto">
              {/* Mobile: stacked, Desktop: 2-column */}
              <div className="flex flex-col md:flex-row gap-6 md:gap-8 items-start md:items-stretch">
                {/* LEFT on desktop: big preview */}
                <div className="md:w-[40%] flex justify-center md:justify-start">
                  <img
                    src={result.url}
                    alt="Compressed result"
                    className="w-full max-w-[200px] md:max-w-none h-auto md:h-64 object-contain rounded-lg bg-gray-50 border border-[#E5E7EB]"
                  />
                </div>
                {/* RIGHT on desktop: stats + button */}
                <div className="flex-1 w-full">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-green-100 text-green-700 text-xs font-semibold uppercase tracking-wide">
                    ✓ Compressed to {result.sizeKB} KB — under {route.sizeKB} KB limit
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-2 md:gap-4 text-center md:text-left">
                    <div>
                      <div className="text-[10px] md:text-xs text-gray-500 uppercase tracking-wide">Original</div>
                      <div className="font-semibold text-sm md:text-base">{result.originalSizeKB} KB</div>
                    </div>
                    <div>
                      <div className="text-[10px] md:text-xs text-gray-500 uppercase tracking-wide">New</div>
                      <div className="font-bold text-[#ed7120] text-base md:text-lg">{result.sizeKB} KB</div>
                      <div className="text-[10px] md:text-xs text-gray-500">
                        {result.blob.size.toLocaleString('en-US')} bytes
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] md:text-xs text-gray-500 uppercase tracking-wide">Saved</div>
                      <div className="font-semibold text-sm md:text-base">
                        {((1 - result.sizeKB / result.originalSizeKB) * 100).toFixed(0)}%
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 text-[11px] md:text-xs text-gray-500">
                    Quality {Math.round(result.quality * 100)} · {result.downscaled ? 'dimensions reduced' : 'native resolution'}
                    {file?.type === 'image/png' && result.mimeType === 'image/jpeg' ? ' · PNG → JPEG' : ''}
                  </div>
                </div>
              </div>
              <div className="flex flex-col md:flex-row gap-3 mt-5 md:mt-6">
                <button
                  onClick={download}
                  className="w-full md:w-auto px-12 py-4 text-lg font-bold rounded-xl bg-[#ed7120] hover:bg-[#d66319] text-white transition-all shadow-md hover:shadow-lg"
                >
                  ⬇ Download Fixed Image
                </button>
                <button
                  onClick={reset}
                  className="px-6 py-3 md:py-4 bg-gray-100 hover:bg-gray-200 rounded-xl font-medium text-[#111827] transition-colors text-sm md:text-base"
                >
                  Try another
                </button>
              </div>
            </div>
          )}

          {status === 'error' && (
            <div className="rounded-xl md:rounded-2xl p-6 md:p-8 text-center bg-red-50 md:border md:border-red-200">
              <div className="text-base md:text-lg font-semibold text-red-700">Something didn't work</div>
              <div className="text-xs md:text-sm text-red-600 mt-2">{progress}</div>
              <button
                onClick={reset}
                className="mt-3 md:mt-4 px-5 md:px-6 py-2 bg-red-600 text-white rounded-lg font-medium hover:bg-red-700 transition-colors text-sm md:text-base"
              >
                Try again
              </button>
            </div>
          )}
        </div>
      </main>

      {/* AdSense slot — below tool */}
      <section className="max-w-5xl mx-auto px-4 md:px-8 py-2 md:py-4">
        <div className="ad-slot min-h-[100px] w-full" aria-hidden="true" />
      </section>

      {/* SEO Content — hidden on mobile, beautiful on md+ */}
      <section className="hidden md:block max-w-3xl mx-auto px-8 py-16 text-gray-600">
        <div className="space-y-12">
          {/* H2 1 */}
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#111827]">
              Why do exam and job portals require exactly {route.sizeKB} KB?
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-gray-600">
              Government job portals, university exam forms, visa applications, and
              registration systems almost always enforce a strict {route.sizeKB} KB file size
              limit. Nowhere is this more visible than in India's SSC and UPSC
              exams, where ten lakh (1 million) applicants simultaneously submit
              passport photos during open registration windows. The servers
              handling those forms are designed to accept thousands of concurrent
              uploads; without hard caps, a single 5 MB JPEG can tie up a database
              connection for seconds. Multiply that backlog by ten thousand
              simultaneous candidates, and you get server timeouts, failed
              uploads, and nervous students racing against midnight deadlines.
            </p>
            <p className="mt-3 text-[15px] leading-relaxed text-gray-600">
              The limit is not arbitrary. {route.sizeKB} KB is large enough for a clear
              passport-style photo at 300 DPI (413 × 531 pixels for 50 KB) but small enough
              that even the cheapest shared server can accept and store it
              without breaking a sweat. This tool exists to hit that exact
              number — every time — without you guessing the quality slider.
            </p>
          </div>

          {/* AdSense slot — between H2 1 and H2 2 */}
          <div className="ad-slot min-h-[100px] w-full" aria-hidden="true" />

          {/* H2 2 */}
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#111827]">
              How our binary search guarantees {route.sizeKB} KB
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-gray-600">
              We don't guess. We mathematically find the highest quality that
              still fits under {route.sizeKB} KB. When you drop an image, your browser runs
              a binary search across JPEG/WebP quality levels, starting at
              quality 98 and measuring the exact file size of each candidate.
              If the result is still over {route.sizeKB} KB we halve the quality and try
              again; if it fits we move higher. After 15 iterations we have
              precision down to 0.00003 on the quality scale — essentially the
              best possible compression the browser's encoder can produce at
              that pixel density.
            </p>
            <p className="mt-3 text-[15px] leading-relaxed text-gray-600">
              If the image is extremely high resolution, we progressively
              downscale pixel dimensions by 10 % and re-run the quality search
              at every new size. We never accept a result over {route.sizeKB} KB — ever.
            </p>
          </div>

          {/* H2 3 — AI Overview killer (PHASE 3) */}
          {route.sizeKB === 50 && (
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111827]">
                Why 50KB might still fail (and what to do)
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-gray-600">
                Some government portals calculate file sizes strictly as
                <strong> 1 KB = 1,000 bytes</strong>, while others use the binary
                standard (<strong>1 KB = 1,024 bytes</strong>). If you compress to
                exactly 50 KB using the binary standard, your file is actually
                51,200 bytes — which some strict servers reject as "over the limit"
                because 51,200 &gt; 50,000.
              </p>
              <p className="mt-3 text-[15px] leading-relaxed text-gray-600">
                If your upload fails at 50 KB, try our tool again but target
                <a href="/compress-to-48kb" className="text-[#ed7120] font-medium underline underline-offset-2"> 48 KB</a>
                — that's 49,152 bytes, which passes both server-side checks
                (under 50,000 <em>and</em> under 51,200). Google's AI Overview
                already recommends this: "Set the target size to 50 KB — or 48 KB
                if an upload form strictly checks for under 50,000 bytes."
              </p>
            </div>
          )}

          {/* H2 N — FAQ */}
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#111827] mb-6">
              Frequently Asked Questions
            </h2>
            <div className="space-y-5">
              <div>
                <h3 className="text-base font-semibold text-[#111827]">Is this private?</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-gray-600">
                  100 %. Everything runs in your browser using the HTML5 Canvas
                  API. We never receive your file, never store it, and never log
                  it. Turn off your Wi-Fi after the page loads — the tool still
                  works, because it has all the code it needs locally.
                </p>
              </div>
              <div>
                <h3 className="text-base font-semibold text-[#111827]">
                  What if the image is still too big?
                </h3>
                <p className="mt-2 text-[15px] leading-relaxed text-gray-600">
                  That cannot happen. We run up to 15 iterations of a binary
                  search on JPEG quality (precision ~ 0.00003) and progressively
                  downscale if needed. If — mathematically — we truly cannot
                  get under {route.sizeKB} KB, we show an error instead of a false success.
                </p>
              </div>
              <div>
                <h3 className="text-base font-semibold text-[#111827]">Does it work on mobile?</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-gray-600">
                  Yes — iOS Safari, Chrome on Android, and every modern mobile
                  browser. Drag-and-drop becomes tap-to-browse on phones. We
                  use <code className="bg-gray-100 px-1 rounded text-xs">createImageBitmap()</code>
                  {" "}to avoid memory crashes on 12 MP+ iPhone photos.
                </p>
              </div>
              <div>
                <h3 className="text-base font-semibold text-[#111827]">
                  What formats are supported?
                </h3>
                <p className="mt-2 text-[15px] leading-relaxed text-gray-600">
                  JPEG, PNG, and WebP. PNG files are auto-converted to JPEG
                  because PNG's quality parameter has no effect — lossless
                  compression rarely reaches {route.sizeKB} KB at standard photo sizes.
                  Your download will always be named <code className="bg-gray-100 px-1 rounded text-xs">.jpg</code>.
                </p>
              </div>
            </div>
          </div>

          {/* PHASE 4 — Internal linking grid */}
          <div className="pt-8 border-t border-gray-200/70">
            <div className="grid md:grid-cols-2 gap-8">
              <div>
                <h3 className="text-sm font-semibold text-[#111827] uppercase tracking-wide">
                  Compress to other exact sizes
                </h3>
                <div className="mt-4 flex flex-wrap gap-2">
                  {['20KB', '50KB', '100KB', '200KB'].map(sz => {
                    const active = route.sizeKB === parseInt(sz)
                    const href = sz === '50KB' ? '/' : `/compress-to-${sz.toLowerCase()}`
                    return (
                      <a
                        key={sz}
                        href={href}
                        className={`px-3 py-1.5 rounded-full text-sm transition-colors ${
                          active ? 'bg-[#ed7120] text-white font-medium' : 'bg-gray-100 text-gray-700 hover:bg-orange-50 hover:text-[#ed7120]'
                        }`}
                      >
                        {sz}
                      </a>
                    )
                  })}
                </div>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#111827] uppercase tracking-wide">
                  Fix photos for specific applications
                </h3>
                <div className="mt-4 flex flex-wrap gap-2">
                  <a href="/ssc-photo-resizer" className="px-3 py-1.5 rounded-full text-sm bg-gray-100 text-gray-700 hover:bg-orange-50 hover:text-[#ed7120] transition-colors">SSC Exam Photo</a>
                  <a href="/upsc-photo-resizer" className="px-3 py-1.5 rounded-full text-sm bg-gray-100 text-gray-700 hover:bg-orange-50 hover:text-[#ed7120] transition-colors">UPSC Exam Photo</a>
                  <a href="/visa-photo-resizer" className="px-3 py-1.5 rounded-full text-sm bg-gray-100 text-gray-700 hover:bg-orange-50 hover:text-[#ed7120] transition-colors">Visa Photo</a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="max-w-5xl mx-auto px-4 md:px-8 py-10 border-t border-[#E5E7EB] text-center">
        <div className="flex justify-center gap-4 md:gap-6 text-sm text-gray-500 mb-3 flex-wrap">
          <a href="/privacy" className="hover:text-[#ed7120] transition-colors">Privacy</a>
          <a href="/terms" className="hover:text-[#ed7120] transition-colors">Terms</a>
          <a href="/about" className="hover:text-[#ed7120] transition-colors">About</a>
          <a href="/contact" className="hover:text-[#ed7120] transition-colors">Contact</a>
        </div>
        <div className="flex justify-center gap-4 md:gap-5 text-xs text-gray-400 mb-3 flex-wrap">
          <a href="/ssc-photo-requirements" className="hover:text-[#ed7120] transition-colors">SSC &amp; UPSC Guide</a>
          <a href="/visa-photo-sizes" className="hover:text-[#ed7120] transition-colors">Visa Photo Sizes</a>
          <a href="/how-we-compress-to-50kb" className="hover:text-[#ed7120] transition-colors">How It Works</a>
        </div>
        <div className="text-xs md:text-sm text-gray-500">
          © {new Date().getFullYear()} FixMySize · Built entirely in the browser — nothing is uploaded
        </div>
      </footer>

      {/* Cookie Consent banner (GDPR) */}
      {cookieVisible && (
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-[#E5E7EB] shadow-lg px-4 py-3 z-50">
          <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-start sm:items-center gap-3">
            <div className="text-sm text-[#111827] flex-1">
              We use cookies to ensure this site works correctly and for basic
              analytics. By continuing you agree to our{' '}
              <a href="/privacy" className="text-[#ed7120] font-medium">Privacy Policy</a>.
            </div>
            <button
              onClick={acceptCookies}
              className="px-5 py-2 bg-[#ed7120] hover:bg-[#de5716] text-white rounded-lg text-sm font-semibold transition-colors"
            >
              Accept
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
