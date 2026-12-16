import { useEffect, useMemo, useState } from 'react'
import { AdSlot, CookieBanner, Footer, Header, PageHeading, btnGhost, btnPrimary } from '../components/Layout'
import { DropFile } from '../components/DropFile'
import { detectContentBox, downloadBlob, formatFileSize, kbDecimal, renderImage, type EngineResult } from '../lib/image-engine'

type Format = 'image/jpeg' | 'image/png'

export default function SignatureTool() {
  const [file, setFile] = useState<File | null>(null)
  const [srcUrl, setSrcUrl] = useState('')
  const [width, setWidth] = useState(140)
  const [height, setHeight] = useState(60)
  const [maxKB, setMaxKB] = useState(20)
  const [minKB, setMinKB] = useState(0)
  const [format, setFormat] = useState<Format>('image/jpeg')
  const [grayscale, setGrayscale] = useState(true)
  const [trim, setTrim] = useState({ l: 0, r: 0, t: 0, b: 0 })
  const [result, setResult] = useState<EngineResult | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  const crop = useMemo(() => {
    const w = Math.max(0.05, 1 - (trim.l + trim.r) / 100)
    const h = Math.max(0.05, 1 - (trim.t + trim.b) / 100)
    return { x: trim.l / 100, y: trim.t / 100, w, h }
  }, [trim])

  useEffect(() => {
    if (!file) return
    let cancelled = false
    setBusy(true)
    setError('')
    renderImage(file, {
      width,
      height,
      fit: 'contain',
      background: '#ffffff',
      crop,
      grayscale,
      format,
      maxBytes: maxKB > 0 ? kbDecimal(maxKB) : undefined,
      minBytes: minKB > 0 ? kbDecimal(minKB) : undefined,
    })
      .then((r) => {
        if (cancelled) return
        setResult(r)
        setBusy(false)
      })
      .catch((e) => {
        if (cancelled) return
        setResult(null)
        setError(e instanceof Error ? e.message : 'Could not produce a valid file.')
        setBusy(false)
      })
    return () => { cancelled = true }
  }, [file, width, height, maxKB, minKB, format, grayscale, crop])

  const onFile = (f: File) => {
    setFile(f)
    setSrcUrl(URL.createObjectURL(f))
    setTrim({ l: 0, r: 0, t: 0, b: 0 })
    setNotice('')
  }

  const autoTrim = async () => {
    if (!file) return
    const box = await detectContentBox(file)
    if (!box) {
      setNotice('No dark strokes were detected — try lowering the threshold by trimming manually.')
      return
    }
    setTrim({
      l: Math.round(box.x * 100),
      t: Math.round(box.y * 100),
      r: Math.round((1 - box.x - box.w) * 100),
      b: Math.round((1 - box.y - box.h) * 100),
    })
    setNotice('Trimmed to the ink. Adjust the sliders if the box is too tight.')
  }

  const num = (v: string, set: (n: number) => void, min: number, max: number) => {
    const n = Number(v)
    if (Number.isFinite(n)) set(Math.min(max, Math.max(min, Math.round(n))))
  }

  return (
    <div className="min-h-screen bg-white text-[#111827] overflow-x-hidden">
      <Header />
      <div className="h-16 md:h-20" />

      <main className="w-full overflow-hidden max-w-4xl mx-auto px-4 md:px-8 pt-6 pb-10 md:pt-10 md:pb-16">
        <PageHeading
          h1={<>Signature Resizer — <span className="text-[#ed7120]">exact</span> size, exact bytes</>}
          sub="Crop a signature, trim the paper, and hit a precise pixel size and byte ceiling. Everything runs in your browser — the file is never uploaded, and the real output size is shown before you download."
        />

        {!file ? (
          <div className="mt-6 md:mt-8">
            <DropFile onFile={onFile} title="Drop your signature image, or click to browse" hint="A phone photo of black ink on white paper works best · max 25 MB" />
          </div>
        ) : (
          <div className="mt-6 md:mt-8 grid md:grid-cols-[1fr_320px] gap-6">
            <div className="order-2 md:order-1 space-y-5">
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs text-gray-500 uppercase tracking-wide">Width (px)</span>
                  <input type="number" value={width} onChange={(e) => num(e.target.value, setWidth, 10, 4000)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-[#E5E7EB] focus:border-[#ed7120] focus:outline-none" />
                </label>
                <label className="block">
                  <span className="text-xs text-gray-500 uppercase tracking-wide">Height (px)</span>
                  <input type="number" value={height} onChange={(e) => num(e.target.value, setHeight, 10, 4000)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-[#E5E7EB] focus:border-[#ed7120] focus:outline-none" />
                </label>
                <label className="block">
                  <span className="text-xs text-gray-500 uppercase tracking-wide">Max size (KB)</span>
                  <input type="number" value={maxKB} onChange={(e) => num(e.target.value, setMaxKB, 0, 5000)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-[#E5E7EB] focus:border-[#ed7120] focus:outline-none" />
                </label>
                <label className="block">
                  <span className="text-xs text-gray-500 uppercase tracking-wide">Min size (KB, optional)</span>
                  <input type="number" value={minKB} onChange={(e) => num(e.target.value, setMinKB, 0, 5000)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-[#E5E7EB] focus:border-[#ed7120] focus:outline-none" />
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <button onClick={() => setFormat('image/jpeg')} className={`px-3 py-1.5 rounded-full text-sm ${format === 'image/jpeg' ? 'bg-[#ed7120] text-white' : 'bg-gray-100 text-gray-700'}`}>JPEG</button>
                <button onClick={() => setFormat('image/png')} className={`px-3 py-1.5 rounded-full text-sm ${format === 'image/png' ? 'bg-[#ed7120] text-white' : 'bg-gray-100 text-gray-700'}`}>PNG</button>
                <button onClick={() => setGrayscale((g) => !g)} className={`px-3 py-1.5 rounded-full text-sm ${grayscale ? 'bg-[#ed7120] text-white' : 'bg-gray-100 text-gray-700'}`}>Grayscale</button>
                <button onClick={autoTrim} className="px-3 py-1.5 rounded-full text-sm bg-gray-100 text-gray-700 hover:bg-orange-50 hover:text-[#ed7120]">Trim whitespace</button>
              </div>

              <div className="space-y-2">
                <div className="text-xs text-gray-500 uppercase tracking-wide">Manual crop (percent of edges)</div>
                {(['l', 'r', 't', 'b'] as const).map((k) => (
                  <label key={k} className="flex items-center gap-3 text-sm">
                    <span className="w-20 text-gray-500">{{ l: 'Left', r: 'Right', t: 'Top', b: 'Bottom' }[k]}</span>
                    <input type="range" min={0} max={45} value={trim[k]}
                      onChange={(e) => setTrim((prev) => ({ ...prev, [k]: Number(e.target.value) }))}
                      className="flex-1 accent-[#ed7120]" />
                    <span className="w-10 text-right tabular-nums">{trim[k]}%</span>
                  </label>
                ))}
              </div>

              {notice && <div className="text-xs text-gray-500">{notice}</div>}
            </div>

            <div className="order-1 md:order-2">
              <div className="rounded-2xl border border-[#E5E7EB] p-4 bg-gray-50">
                <div className="text-[11px] uppercase tracking-wide text-gray-500 mb-2">Source</div>
                {srcUrl && <img src={srcUrl} alt="Signature source" className="w-full h-28 object-contain bg-white rounded" />}
                <div className="text-[11px] uppercase tracking-wide text-gray-500 mt-4 mb-2">Output {busy ? '· working…' : ''}</div>
                {result ? (
                  <>
                    <img src={result.url} alt="Signature output" className="w-full h-20 object-contain bg-white rounded border border-[#E5E7EB]" />
                    <div className="mt-2 text-xs text-gray-600">
                      {result.width}×{result.height} px · <span className="font-semibold text-[#ed7120]">{formatFileSize(result.bytes)}</span>
                    </div>
                  </>
                ) : (
                  <div className="h-20 flex items-center justify-center text-xs text-gray-400">No valid output yet</div>
                )}
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-5 rounded-xl p-5 bg-red-50 border border-red-200 text-sm text-red-700 max-w-2xl mx-auto">
            <strong>Could not meet those constraints.</strong> {error}
          </div>
        )}

        {result && (
          <div className="mt-6 flex flex-col md:flex-row gap-3 justify-center">
            <button
              className={`${btnPrimary} disabled:cursor-wait disabled:opacity-50`}
              disabled={busy || (maxKB > 0 && result.bytes > kbDecimal(maxKB)) || (minKB > 0 && result.bytes < kbDecimal(minKB))}
              onClick={() => downloadBlob(result.blob, `signature-${result.width}x${result.height}.${result.mimeType === 'image/png' ? 'png' : 'jpg'}`)}
            >
              ⬇ Download validated file
            </button>
            <button className={btnGhost} onClick={() => { setFile(null); setResult(null); setError(''); setSrcUrl('') }}>
              Start over
            </button>
          </div>
        )}
      </main>

      <section className="max-w-5xl mx-auto px-4 md:px-8 py-2 md:py-4"><AdSlot /></section>

      <section className="max-w-3xl mx-auto px-4 md:px-8 py-10 md:py-14 text-gray-600 space-y-8">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">What this tool decides — and what it does not</h2>
          <p className="mt-3 text-[15px] leading-relaxed">
            It decides the pixel dimensions, the file format, and the byte ceiling. It does not decide what your
            exam or bank requires: signature rules differ between forms, and several publish a <em>minimum</em>
            byte size as well as a maximum. We deliberately do not print an "official" number for your exam,
            because those numbers change between notification cycles. Read the number off the form you are filling
            and enter it above.
          </p>
        </div>
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Why thin strokes survive compression here</h2>
          <p className="mt-3 text-[15px] leading-relaxed">
            Signature files fail when a fixed quality slider is applied to a small image: the encoder throws away
            exactly the high-frequency detail a pen stroke is made of. This tool searches for the highest quality
            that still fits under your byte ceiling, so it spends every available byte on stroke definition instead
            of stopping at an arbitrary "quality 60".
          </p>
        </div>
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Photograph, signature, or live capture?</h2>
          <p className="mt-3 text-[15px] leading-relaxed">
            They are three different files and they are not interchangeable. A signature is ink on paper, a
            photograph is a portrait, and some application centres capture the photograph live and ask only for the
            signature upload. Check which section your form opens before preparing files.
          </p>
        </div>
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827] mb-4">Frequently asked questions</h2>
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold text-[#111827]">Can I set both a minimum and a maximum?</h3>
              <p className="mt-1 text-[15px] leading-relaxed">Yes. If the smallest file that meets your minimum is also over your maximum, the tool explains the conflict instead of producing a file that fails one of the two checks.</p>
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#111827]">Should I use PNG for a signature?</h3>
              <p className="mt-1 text-[15px] leading-relaxed">PNG keeps strokes perfectly sharp but cannot be compressed by quality, so it cannot honour a byte ceiling. For a capped upload, JPEG at the highest fitting quality is the better trade — the output preview shows you the result before you commit.</p>
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#111827]">Is my signature uploaded anywhere?</h3>
              <p className="mt-1 text-[15px] leading-relaxed">No. Decoding, cropping and encoding all happen in this browser tab. Turn off your connection after the page loads and the tool still works.</p>
            </div>
          </div>
        </div>
        <p className="text-xs text-gray-500">
          FixMySize is not affiliated with any examination authority or bank and cannot guarantee that a portal
          accepts a file. Confirm every number against the form you are submitting to.
        </p>
      </section>

      <Footer />
      <CookieBanner />
    </div>
  )
}
