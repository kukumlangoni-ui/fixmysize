import { useEffect, useMemo, useState } from 'react'
import { AdSlot, CookieBanner, Footer, Header, PageHeading, btnGhost, btnPrimary } from '../components/Layout'
import { DropFile } from '../components/DropFile'
import { downloadBlob, formatFileSize, kbDecimal, renderImage, type EngineResult, type FitMode } from '../lib/image-engine'
import { mmToPx } from '../lib/pdf'

const WIDTH_MM = 35
const HEIGHT_MM = 45

export default function PassportTool() {
  const [file, setFile] = useState<File | null>(null)
  const [dpi, setDpi] = useState(300)
  const [zoom, setZoom] = useState(100)
  const [offsetY, setOffsetY] = useState(0)
  const [offsetX, setOffsetX] = useState(0)
  const [fit, setFit] = useState<FitMode>('cover')
  const [background, setBackground] = useState('#ffffff')
  const [maxKB, setMaxKB] = useState(0)
  const [guides, setGuides] = useState(true)
  const [result, setResult] = useState<EngineResult | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const target = useMemo(
    () => ({ w: mmToPx(WIDTH_MM, dpi), h: mmToPx(HEIGHT_MM, dpi) }),
    [dpi],
  )

  useEffect(() => {
    if (!file) return
    let cancelled = false
    setBusy(true)
    setError('')
    renderImage(file, {
      width: target.w,
      height: target.h,
      fit,
      background,
      zoom: zoom / 100,
      offsetX: offsetX / 100,
      offsetY: offsetY / 100,
      format: 'image/jpeg',
      maxBytes: maxKB > 0 ? kbDecimal(maxKB) : undefined,
      dpi,
    })
      .then((r) => {
        if (cancelled) return
        setResult(r)
        setBusy(false)
      })
      .catch((e) => {
        if (cancelled) return
        setResult(null)
        setError(e instanceof Error ? e.message : 'Could not produce that file.')
        setBusy(false)
      })
    return () => { cancelled = true }
  }, [file, target.w, target.h, fit, background, zoom, offsetX, offsetY, maxKB, dpi])

  return (
    <div className="min-h-screen bg-white text-[#111827] overflow-x-hidden">
      <Header />
      <div className="h-16 md:h-20" />

      <main className="w-full overflow-hidden max-w-4xl mx-auto px-4 md:px-8 pt-6 pb-10 md:pt-10 md:pb-16">
        <PageHeading
          h1={<>Passport photo <span className="text-[#ed7120]">35 × 45 mm</span></>}
          sub="Compose a 35 × 45 mm portrait with head-positioning guides, then export at an exact pixel size for your print resolution. 35 × 45 mm is the size most Schengen, UK and Indian forms use — confirm your own requirement before printing."
        />

        {!file ? (
          <div className="mt-6 md:mt-8">
            <DropFile onFile={setFile} title="Drop a portrait photo, or click to browse" hint="Take it against a plain wall · JPG, PNG or WebP · max 25 MB" />
          </div>
        ) : (
          <div className="mt-6 md:mt-8 grid md:grid-cols-[320px_1fr] gap-6">
            <div className="relative mx-auto w-full max-w-[280px]">
              <div className="relative aspect-[35/45] bg-gray-100 rounded-lg overflow-hidden border border-[#E5E7EB]">
                {result && <img src={result.url} alt="Passport photo preview" className="w-full h-full object-cover" />}
                {guides && (
                  <svg viewBox="0 0 35 45" className="absolute inset-0 w-full h-full pointer-events-none">
                    <rect x="0" y="0" width="35" height="45" fill="none" stroke="#ed7120" strokeWidth="0.3" opacity="0.5" />
                    <ellipse cx="17.5" cy="21" rx="10.5" ry="14" fill="none" stroke="#ed7120" strokeWidth="0.35" strokeDasharray="1 1" />
                    <line x1="0" y1="16" x2="35" y2="16" stroke="#ed7120" strokeWidth="0.25" strokeDasharray="0.8 0.8" />
                    <line x1="0" y1="4" x2="35" y2="4" stroke="#0F172A" strokeWidth="0.2" opacity="0.35" />
                    <line x1="0" y1="41" x2="35" y2="41" stroke="#0F172A" strokeWidth="0.2" opacity="0.35" />
                  </svg>
                )}
              </div>
              <div className="mt-2 text-center text-xs text-gray-500">
                {target.w} × {target.h} px at {dpi} DPI
                {busy && ' · working…'}
              </div>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs text-gray-500 uppercase tracking-wide">Print resolution</span>
                  <select value={dpi} onChange={(e) => setDpi(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-[#E5E7EB] focus:border-[#ed7120] focus:outline-none bg-white">
                    <option value={300}>300 DPI (standard print)</option>
                    <option value={600}>600 DPI (high quality print)</option>
                    <option value={150}>150 DPI (small upload)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs text-gray-500 uppercase tracking-wide">Max size (KB, 0 = no cap)</span>
                  <input type="number" min={0} max={5000} value={maxKB}
                    onChange={(e) => setMaxKB(Math.max(0, Math.round(Number(e.target.value) || 0)))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-[#E5E7EB] focus:border-[#ed7120] focus:outline-none" />
                </label>
              </div>

              {([
                ['Zoom', zoom, setZoom, 60, 160],
                ['Vertical position', offsetY, setOffsetY, -25, 25],
                ['Horizontal position', offsetX, setOffsetX, -25, 25],
              ] as const).map(([label, value, set, min, max]) => (
                <label key={label} className="flex items-center gap-3 text-sm">
                  <span className="w-36 text-gray-500">{label}</span>
                  <input type="range" min={min} max={max} value={value}
                    onChange={(e) => set(Number(e.target.value))} className="flex-1 accent-[#ed7120]" />
                  <span className="w-12 text-right tabular-nums">{value}{label === 'Zoom' ? '%' : '%'}</span>
                </label>
              ))}

              <div className="flex flex-wrap gap-2 items-center">
                <button onClick={() => setFit('cover')} className={`px-3 py-1.5 rounded-full text-sm ${fit === 'cover' ? 'bg-[#ed7120] text-white' : 'bg-gray-100 text-gray-700'}`}>Crop to fill</button>
                <button onClick={() => setFit('contain')} className={`px-3 py-1.5 rounded-full text-sm ${fit === 'contain' ? 'bg-[#ed7120] text-white' : 'bg-gray-100 text-gray-700'}`}>Pad on colour</button>
                <label className="inline-flex items-center gap-2 text-sm text-gray-600 ml-1">
                  Pad
                  <input type="color" value={background} onChange={(e) => setBackground(e.target.value)} className="w-7 h-7 rounded border border-[#E5E7EB]" />
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-gray-600 ml-1">
                  <input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} className="accent-[#ed7120]" />
                  Guides
                </label>
              </div>

              <div className="text-xs text-gray-500 leading-relaxed">
                Padding adds plain colour around your photo. It does <strong>not</strong> remove the background you
                already photographed — there is no background removal here, by design.
              </div>

              {result && !error && (
                <div className="text-xs text-gray-600">
                  Output: <span className="font-semibold">{result.width} × {result.height} px</span> ·{' '}
                  <span className="font-semibold text-[#ed7120]">{formatFileSize(result.bytes)}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {error && (
          <div className="mt-5 rounded-xl p-5 bg-red-50 border border-red-200 text-sm text-red-700 max-w-2xl mx-auto">
            <strong>These constraints cannot be met together.</strong> {error}
          </div>
        )}

        {result && !error && (
          <div className="mt-6 flex flex-col md:flex-row gap-3 justify-center">
            <button className={`${btnPrimary} disabled:cursor-wait disabled:opacity-50`} disabled={busy || (maxKB > 0 && result.bytes > kbDecimal(maxKB))} onClick={() => downloadBlob(result.blob, `passport-35x45mm-${dpi}dpi.jpg`)}>
              ⬇ Download JPEG
            </button>
            <button className={btnGhost} onClick={() => { setFile(null); setResult(null); setError('') }}>Start over</button>
          </div>
        )}
      </main>

      <section className="max-w-5xl mx-auto px-4 md:px-8 py-2 md:py-4"><AdSlot /></section>

      <section className="max-w-3xl mx-auto px-4 md:px-8 py-10 md:py-14 text-gray-600 space-y-8">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Physical size versus pixel size</h2>
          <p className="mt-3 text-[15px] leading-relaxed">
            Embassies specify millimetres; computers store pixels. The bridge is print resolution: at 300 DPI,
            35 × 45 mm becomes 413 × 531 pixels, and at 600 DPI it becomes 827 × 1063. Upload forms usually state
            one number or the other, rarely both. Change the resolution control above and the pixel figure updates,
            so you can match whichever number your form prints.
          </p>
        </div>
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Using the guides</h2>
          <p className="mt-3 text-[15px] leading-relaxed">
            The dashed ellipse is a typical head position: the top of the head near the upper line, the chin close
            to the lower line, and the eyes on the middle line. These are composition guides, not an automated
            check — no browser can certify that a human reviewer will accept the framing. Zoom and the position
            sliders move the photo inside the frame; the output pixel size never changes.
          </p>
        </div>
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">What this tool will not do</h2>
          <p className="mt-3 text-[15px] leading-relaxed">
            It will not cut your subject out of a busy background. "Pad on colour" adds plain colour around the
            image when the photo is fitted rather than cropped; the original background stays exactly where it was.
            If your photo is against a cluttered background, retake it against a plain wall — that takes less time
            than any workaround.
          </p>
        </div>
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827] mb-4">Frequently asked questions</h2>
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold text-[#111827]">Which resolution should I pick?</h3>
              <p className="mt-1 text-[15px] leading-relaxed">300 DPI for anything that will be printed or uploaded to a visa form. 600 DPI only if the form asks for a large pixel count; it also produces a larger file, which matters when a byte ceiling applies.</p>
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#111827]">Can I print this at home?</h3>
              <p className="mt-1 text-[15px] leading-relaxed">Yes, but one photo on a full sheet is wasteful. Use the <a href="/passport-photo-print-sheet" className="text-[#ed7120] font-medium">print sheet tool</a> to lay out multiple copies on A4 or 4 × 6 inch paper with exact page dimensions.</p>
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#111827]">Is my photo uploaded?</h3>
              <p className="mt-1 text-[15px] leading-relaxed">No. Decoding, cropping and encoding all run in this tab.</p>
            </div>
          </div>
        </div>
        <p className="text-xs text-gray-500">
          FixMySize is not affiliated with any passport authority and cannot guarantee acceptance. Confirm the
          current requirement with the authority issuing your document.
        </p>
      </section>

      <Footer />
      <CookieBanner />
    </div>
  )
}
