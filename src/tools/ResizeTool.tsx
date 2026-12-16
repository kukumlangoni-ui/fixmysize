import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AdSlot, CookieBanner, Footer, Header, PageHeading, btnGhost, btnPrimary } from '../components/Layout'
import { DropFile } from '../components/DropFile'
import { downloadBlob, formatFileSize, kbDecimal, renderImage, type EngineResult, type FitMode, type OutFormat } from '../lib/image-engine'

export type PresetKind = 'generic' | '600' | '200x230' | '1080x1350'

interface Props {
  kind?: PresetKind
  h1?: ReactNode
  sub?: string
  defaultWidth?: number
  defaultHeight?: number
}

const FIT_LABEL: Record<FitMode, string> = {
  cover: 'Crop to fill',
  contain: 'Fit inside',
  stretch: 'Stretch',
}

export default function ResizeTool({
  kind = 'generic',
  h1,
  sub,
  defaultWidth = 600,
  defaultHeight = 600,
}: Props) {
  const [file, setFile] = useState<File | null>(null)
  const [srcUrl, setSrcUrl] = useState('')
  const [sourceDims, setSourceDims] = useState<{ w: number; h: number } | null>(null)
  const [width, setWidth] = useState(defaultWidth)
  const [height, setHeight] = useState(defaultHeight)
  const [lock, setLock] = useState(false)
  const [fit, setFit] = useState<FitMode>('cover')
  const [background, setBackground] = useState('#ffffff')
  const [format, setFormat] = useState<OutFormat>('image/jpeg')
  const [maxKB, setMaxKB] = useState(0)
  const [result, setResult] = useState<EngineResult | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lastEdited = useRef<'w' | 'h'>('w')

  useEffect(() => {
    if (!file) return
    let cancelled = false
    setBusy(true)
    setError('')
    renderImage(file, {
      width,
      height,
      fit,
      background,
      format,
      maxBytes: maxKB > 0 ? kbDecimal(maxKB) : undefined,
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
  }, [file, width, height, fit, background, format, maxKB])

  const onFile = async (f: File) => {
    setFile(f)
    setSrcUrl(URL.createObjectURL(f))
    try {
      const bmp = await createImageBitmap(f)
      setSourceDims({ w: bmp.width, h: bmp.height })
      bmp.close?.()
    } catch {
      setSourceDims(null)
    }
  }

  const setW = (v: number) => {
    lastEdited.current = 'w'
    setWidth(v)
    if (lock && sourceDims) setHeight(Math.max(1, Math.round((v * sourceDims.h) / sourceDims.w)))
  }
  const setH = (v: number) => {
    lastEdited.current = 'h'
    setHeight(v)
    if (lock && sourceDims) setWidth(Math.max(1, Math.round((v * sourceDims.w) / sourceDims.h)))
  }

  const ratio = useMemo(() => (width / height).toFixed(3), [width, height])

  return (
    <div className="min-h-screen bg-white text-[#111827] overflow-x-hidden">
      <Header />
      <div className="h-16 md:h-20" />

      <main className="w-full overflow-hidden max-w-4xl mx-auto px-4 md:px-8 pt-6 pb-10 md:pt-10 md:pb-16">
        <PageHeading
          h1={h1 ?? <>Resize to <span className="text-[#ed7120]">exact</span> pixel dimensions</>}
          sub={sub ?? 'Set a width and height, choose how the image fills the frame, and optionally cap the file size. The output is verified pixel by pixel and byte by byte before you download.'}
        />

        {!file ? (
          <div className="mt-6 md:mt-8">
            <DropFile onFile={onFile} title="Drop an image to resize, or click to browse" />
          </div>
        ) : (
          <div className="mt-6 md:mt-8 grid md:grid-cols-[1fr_320px] gap-6">
            <div className="order-2 md:order-1 space-y-5">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs text-gray-500 uppercase tracking-wide">Width (px)</span>
                  <input type="number" min={1} max={10000} value={width}
                    onChange={(e) => { const n = Number(e.target.value); if (n > 0) setW(Math.min(10000, Math.round(n))) }}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-[#E5E7EB] focus:border-[#ed7120] focus:outline-none" />
                </label>
                <label className="block">
                  <span className="text-xs text-gray-500 uppercase tracking-wide">Height (px)</span>
                  <input type="number" min={1} max={10000} value={height}
                    onChange={(e) => { const n = Number(e.target.value); if (n > 0) setH(Math.min(10000, Math.round(n))) }}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-[#E5E7EB] focus:border-[#ed7120] focus:outline-none" />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-sm">
                <label className="inline-flex items-center gap-2 text-gray-600">
                  <input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} className="accent-[#ed7120]" />
                  Lock to source aspect
                </label>
                {sourceDims && <span className="text-xs text-gray-400">source {sourceDims.w}×{sourceDims.h} · ratio {ratio}</span>}
              </div>

              <div className="flex flex-wrap gap-2">
                {(Object.keys(FIT_LABEL) as FitMode[]).map((m) => (
                  <button key={m} onClick={() => setFit(m)}
                    className={`px-3 py-1.5 rounded-full text-sm ${fit === m ? 'bg-[#ed7120] text-white' : 'bg-gray-100 text-gray-700'}`}>
                    {FIT_LABEL[m]}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2 items-center">
                {(['image/jpeg', 'image/png', 'image/webp'] as OutFormat[]).map((f) => (
                  <button key={f} onClick={() => setFormat(f)}
                    className={`px-3 py-1.5 rounded-full text-sm ${format === f ? 'bg-[#ed7120] text-white' : 'bg-gray-100 text-gray-700'}`}>
                    {f === 'image/jpeg' ? 'JPEG' : f === 'image/png' ? 'PNG' : 'WebP'}
                  </button>
                ))}
                <label className="inline-flex items-center gap-2 text-sm text-gray-600 ml-2">
                  Pad colour
                  <input type="color" value={background} onChange={(e) => setBackground(e.target.value)} className="w-7 h-7 rounded border border-[#E5E7EB]" />
                </label>
              </div>

              <label className="block max-w-[220px]">
                <span className="text-xs text-gray-500 uppercase tracking-wide">Max size (KB, 0 = no cap)</span>
                <input type="number" min={0} max={20000} value={maxKB}
                  onChange={(e) => setMaxKB(Math.max(0, Math.min(20000, Math.round(Number(e.target.value) || 0))))}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-[#E5E7EB] focus:border-[#ed7120] focus:outline-none" />
              </label>
            </div>

            <div className="order-1 md:order-2">
              <div className="rounded-2xl border border-[#E5E7EB] p-4 bg-gray-50">
                <div className="text-[11px] uppercase tracking-wide text-gray-500 mb-2">Output {busy ? '· working…' : ''}</div>
                {result ? (
                  <>
                    <img src={result.url} alt="Resized output" className="w-full max-h-56 object-contain bg-white rounded border border-[#E5E7EB]" />
                    <div className="mt-2 text-xs text-gray-600 space-y-0.5">
                      <div>Dimensions: <span className="font-semibold text-[#0F172A]">{result.width} × {result.height} px</span></div>
                      <div>Size: <span className="font-semibold text-[#ed7120]">{formatFileSize(result.bytes)}</span></div>
                    </div>
                  </>
                ) : (
                  <div className="h-40 flex items-center justify-center text-xs text-gray-400">
                    {error ? 'No valid output' : 'Processing…'}
                  </div>
                )}
                {srcUrl && <div className="mt-3 text-[11px] text-gray-400 truncate">source file kept in memory only</div>}
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-5 rounded-xl p-5 bg-red-50 border border-red-200 text-sm text-red-700 max-w-2xl mx-auto">
            <strong>These constraints cannot be met together.</strong> {error}
          </div>
        )}

        {result && (
          <div className="mt-6 flex flex-col md:flex-row gap-3 justify-center">
            <button className={`${btnPrimary} disabled:cursor-wait disabled:opacity-50`} disabled={busy || (maxKB > 0 && result.bytes > kbDecimal(maxKB))} onClick={() => downloadBlob(result.blob, `resized-${result.width}x${result.height}.${result.mimeType === 'image/png' ? 'png' : result.mimeType === 'image/webp' ? 'webp' : 'jpg'}`)}>
              ⬇ Download verified image
            </button>
            <button className={btnGhost} onClick={() => { setFile(null); setResult(null); setError(''); setSrcUrl('') }}>Start over</button>
          </div>
        )}
      </main>

      <section className="max-w-5xl mx-auto px-4 md:px-8 py-2 md:py-4"><AdSlot /></section>

      <section className="max-w-3xl mx-auto px-4 md:px-8 py-10 md:py-14 text-gray-600">
        {kind === 'generic' && (
          <div className="space-y-8">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Three ways to fill a frame</h2>
              <p className="mt-3 text-[15px] leading-relaxed"><strong>Crop to fill</strong> keeps the aspect ratio and trims the overflow — the right choice for photos of people. <strong>Fit inside</strong> keeps the whole image and pads the empty area with your chosen colour. <strong>Stretch</strong> distorts to fill; it is the only mode that can make a face look wrong, and it is included because some form systems genuinely expect it.</p>
            </div>
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Why the byte cap matters as much as the pixels</h2>
              <p className="mt-3 text-[15px] leading-relaxed">Getting 600 × 600 exactly right and then uploading a 1.4 MB file is the most common way a correct resize still fails. Set a maximum size here and the tool searches encoder quality until the file fits, or tells you that this resolution cannot fit inside that budget.</p>
            </div>
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111827]">DPI is not a pixel count</h2>
              <p className="mt-3 text-[15px] leading-relaxed">DPI describes how densely the pixels are printed, not how many there are. An online form that asks for "600 × 600 pixels" does not care what DPI the file claims. If a print shop asks for 300 DPI, the pixel figure is the millimetre size multiplied by 11.8.</p>
            </div>
          </div>
        )}

        {kind === '600' && (
          <div className="space-y-8">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Where 600 × 600 is actually required</h2>
              <p className="mt-3 text-[15px] leading-relaxed">The United States visa and passport photo is the best-known case: the State Department requires a square image between 600 × 600 and 1200 × 1200 pixels in JPEG. Several other countries and most profile-photo systems also default to a square. 600 × 600 is the smallest square that satisfies both the US minimum and the arithmetic of a 2 × 2 inch print at 300 DPI.</p>
            </div>
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Square crop without a distorted face</h2>
              <p className="mt-3 text-[15px] leading-relaxed">Phones shoot 3:4 or 9:16, so a square output always means a crop. Use <strong>Crop to fill</strong> and check that the head sits centred with a little air above the hair. Stretching a portrait into a square is the single most common way a technically valid 600 × 600 file gets rejected at manual review.</p>
            </div>
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Frequently asked questions</h2>
              <div className="space-y-4 mt-4">
                <div>
                  <h3 className="text-base font-semibold text-[#111827]">Does 600 × 600 need to be exactly that, or is larger fine?</h3>
                  <p className="mt-1 text-[15px] leading-relaxed">For the US requirement, anywhere from 600 to 1200 px per side is acceptable. Stay at 600 when a byte cap also applies, because fewer pixels leaves more bytes per pixel for face detail.</p>
                </div>
                <div>
                  <h3 className="text-base font-semibold text-[#111827]">Why does my 600 × 600 file look soft?</h3>
                  <p className="mt-1 text-[15px] leading-relaxed">Usually because the source was a small crop blown up, or because the file was compressed twice. Always resize from the original camera file.</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {kind === '200x230' && (
          <div className="space-y-8">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Why 200 × 230 exists at all</h2>
              <p className="mt-3 text-[15px] leading-relaxed">Several Indian examination forms ask for a portrait around 200 × 230 pixels because the uploaded photo is displayed as a small thumbnail next to the candidate's roll number during verification. At that display size, extra pixels cost upload bandwidth and add nothing a human can see. It is also one of the few specifications where the byte ceiling, not the resolution, is the binding constraint.</p>
            </div>
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Verify the dimensions before you upload</h2>
              <p className="mt-3 text-[15px] leading-relaxed">Not every notice states the same dimensions, and some ask for a different portrait size entirely. Treat 200 × 230 as a starting preset: enter the numbers printed in your own notice, and use this page to hit them exactly. The output panel shows the real width and height of the produced file, so you are not relying on a filename.</p>
            </div>
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Frequently asked questions</h2>
              <div className="space-y-4 mt-4">
                <div>
                  <h3 className="text-base font-semibold text-[#111827]">Is 200 × 230 enough resolution for a face?</h3>
                  <p className="mt-1 text-[15px] leading-relaxed">For a thumbnail used in manual verification, yes. It is roughly 46,000 pixels, which is enough to recognise a person but not enough to print. Do not use this preset for a passport photo that will be printed.</p>
                </div>
                <div>
                  <h3 className="text-base font-semibold text-[#111827]">What if my notice asks for a different size?</h3>
                  <p className="mt-1 text-[15px] leading-relaxed">Type it into the width and height fields. Nothing here is locked to 200 × 230.</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {kind === '1080x1350' && (
          <div className="space-y-8">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111827]">The 4:5 feed post, explained</h2>
              <p className="mt-3 text-[15px] leading-relaxed">Instagram's tallest portrait post is a 4:5 rectangle, which at full width is 1080 × 1350 pixels. Anything taller is cropped back to 4:5 by the app, and anything with a different ratio either gets letterboxed or loses the top and bottom of the frame. Exporting at exactly 1080 × 1350 means the crop you see in the tool is the crop your audience sees.</p>
            </div>
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Keep the subject out of the crop zone</h2>
              <p className="mt-3 text-[15px] leading-relaxed">Even at 4:5, the profile grid previews a square centre crop. Composition that survives both is the practical rule: keep faces and text in the middle band, and treat the outer 10 % of the frame as expendable.</p>
            </div>
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Frequently asked questions</h2>
              <div className="space-y-4 mt-4">
                <div>
                  <h3 className="text-base font-semibold text-[#111827]">Should I use JPEG or PNG here?</h3>
                  <p className="mt-1 text-[15px] leading-relaxed">JPEG for photographs, PNG for graphics with flat colour or text. Instagram re-encodes uploads anyway, so a high-quality JPEG at 1080 × 1350 is the safer choice for a photo.</p>
                </div>
                <div>
                  <h3 className="text-base font-semibold text-[#111827]">Do I need to hit a byte limit for Instagram?</h3>
                  <p className="mt-1 text-[15px] leading-relaxed">No hard ceiling is published for feed posts. Leave the cap at 0 unless a specific tool or scheduler you use imposes one.</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      <Footer />
      <CookieBanner />
    </div>
  )
}
