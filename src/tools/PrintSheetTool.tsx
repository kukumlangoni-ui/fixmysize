import { useEffect, useMemo, useState } from 'react'
import { AdSlot, CookieBanner, Footer, Header, PageHeading, btnGhost, btnPrimary } from '../components/Layout'
import { DropFile } from '../components/DropFile'
import { decodeImage, downloadBlob, encodeCanvas, formatFileSize } from '../lib/image-engine'
import { jpegToPdf, mmToPx, mmToPt } from '../lib/pdf'

interface Paper {
  id: string
  label: string
  w: number
  h: number
}
interface PhotoSize {
  id: string
  label: string
  w: number
  h: number
}

const PAPERS: Paper[] = [
  { id: 'a4', label: 'A4 — 210 × 297 mm', w: 210, h: 297 },
  { id: '4x6', label: '4 × 6 inch — 102 × 152 mm', w: 101.6, h: 152.4 },
]
const PHOTOS: PhotoSize[] = [
  { id: '35x45', label: '35 × 45 mm (Schengen, UK, India)', w: 35, h: 45 },
  { id: '2x2', label: '2 × 2 inch (US)', w: 50.8, h: 50.8 },
  { id: '33x48', label: '33 × 48 mm (China style)', w: 33, h: 48 },
]

interface SheetResult {
  pdf: Blob
  previewUrl: string
  count: number
  sheetWpx: number
  sheetHpx: number
  pdfBytes: number
}

export default function PrintSheetTool() {
  const [file, setFile] = useState<File | null>(null)
  const [paper, setPaper] = useState(PAPERS[0])
  const [photo, setPhoto] = useState(PHOTOS[0])
  const [gap, setGap] = useState(4)
  const [copies, setCopies] = useState(6)
  const [cutGuides, setCutGuides] = useState(true)
  const [dpi] = useState(300)
  const [result, setResult] = useState<SheetResult | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const layout = useMemo(() => {
    const cols = Math.max(1, Math.floor((paper.w + gap) / (photo.w + gap)))
    const rows = Math.max(1, Math.floor((paper.h + gap) / (photo.h + gap)))
    const totalW = cols * photo.w + (cols - 1) * gap
    const totalH = rows * photo.h + (rows - 1) * gap
    return { cols, rows, capacity: cols * rows, originX: (paper.w - totalW) / 2, originY: (paper.h - totalH) / 2 }
  }, [paper, photo, gap])

  useEffect(() => {
    if (!file) return
    let cancelled = false
    setBusy(true)
    setError('')
    ;(async () => {
      try {
        const bitmap = await decodeImage(file)
        const sheetW = mmToPx(paper.w, dpi)
        const sheetH = mmToPx(paper.h, dpi)
        const canvas = document.createElement('canvas')
        canvas.width = sheetW
        canvas.height = sheetH
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, sheetW, sheetH)

        const count = Math.min(copies, layout.capacity)
        const photoWpx = mmToPx(photo.w, dpi)
        const photoHpx = mmToPx(photo.h, dpi)
        const gapPx = mmToPx(gap, dpi)
        const ox = mmToPx(layout.originX, dpi)
        const oy = mmToPx(layout.originY, dpi)

        const scale = Math.max(photoWpx / bitmap.width, photoHpx / bitmap.height)
        const dw = bitmap.width * scale
        const dh = bitmap.height * scale

        for (let i = 0; i < count; i++) {
          const col = i % layout.cols
          const row = Math.floor(i / layout.cols)
          const x = ox + col * (photoWpx + gapPx)
          const y = oy + row * (photoHpx + gapPx)

          ctx.save()
          ctx.beginPath()
          ctx.rect(x, y, photoWpx, photoHpx)
          ctx.clip()
          ctx.drawImage(bitmap, x + (photoWpx - dw) / 2, y + (photoHpx - dh) / 2, dw, dh)
          ctx.restore()

          if (cutGuides) {
            ctx.save()
            ctx.strokeStyle = '#9CA3AF'
            ctx.lineWidth = Math.max(1, Math.round(dpi / 300))
            ctx.setLineDash([6, 6])
            ctx.strokeRect(x - 0.5, y - 0.5, photoWpx + 1, photoHpx + 1)
            ctx.restore()
          }
        }
        bitmap.close?.()

        const jpegBlob = await encodeCanvas(canvas, 'image/jpeg', 0.95)
        const bytes = new Uint8Array(await jpegBlob.arrayBuffer())
        const pdf = jpegToPdf(bytes, canvas.width, canvas.height, mmToPt(paper.w), mmToPt(paper.h))
        if (cancelled) return
        setResult({
          pdf,
          previewUrl: canvas.toDataURL('image/jpeg', 0.7),
          count,
          sheetWpx: canvas.width,
          sheetHpx: canvas.height,
          pdfBytes: pdf.size,
        })
        setBusy(false)
      } catch (e) {
        if (cancelled) return
        setResult(null)
        setError(e instanceof Error ? e.message : 'Could not build the sheet.')
        setBusy(false)
      }
    })()
    return () => { cancelled = true }
  }, [file, paper, photo, gap, copies, cutGuides, dpi, layout])

  return (
    <div className="min-h-screen bg-white text-[#111827] overflow-x-hidden">
      <Header />
      <div className="h-16 md:h-20" />

      <main className="w-full overflow-hidden max-w-4xl mx-auto px-4 md:px-8 pt-6 pb-10 md:pt-10 md:pb-16">
        <PageHeading
          h1={<>Passport photo <span className="text-[#ed7120]">print sheet</span></>}
          sub="Lay out multiple passport photos on A4 or 4 × 6 inch paper with exact physical page dimensions, then download a PDF built in your browser. Print at 100 % — not “fit to page”."
        />

        {!file ? (
          <div className="mt-6 md:mt-8">
            <DropFile onFile={setFile} title="Drop a finished passport photo, or click to browse" hint="A 35 × 45 mm crop works best · JPG, PNG or WebP" />
          </div>
        ) : (
          <div className="mt-6 md:mt-8 grid md:grid-cols-[1fr_300px] gap-6">
            <div className="order-2 md:order-1 space-y-4">
              <label className="block">
                <span className="text-xs text-gray-500 uppercase tracking-wide">Paper</span>
                <select value={paper.id} onChange={(e) => setPaper(PAPERS.find((p) => p.id === e.target.value)!)}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-[#E5E7EB] bg-white focus:border-[#ed7120] focus:outline-none">
                  {PAPERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-gray-500 uppercase tracking-wide">Photo size</span>
                <select value={photo.id} onChange={(e) => setPhoto(PHOTOS.find((p) => p.id === e.target.value)!)}
                  className="mt-1 w-full px-3 py-2 rounded-lg border border-[#E5E7EB] bg-white focus:border-[#ed7120] focus:outline-none">
                  {PHOTOS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs text-gray-500 uppercase tracking-wide">Spacing (mm)</span>
                  <input type="number" min={0} max={30} value={gap}
                    onChange={(e) => setGap(Math.max(0, Math.min(30, Math.round(Number(e.target.value) || 0))))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-[#E5E7EB] focus:border-[#ed7120] focus:outline-none" />
                </label>
                <label className="block">
                  <span className="text-xs text-gray-500 uppercase tracking-wide">Copies (max {layout.capacity})</span>
                  <input type="number" min={1} max={layout.capacity} value={copies}
                    onChange={(e) => setCopies(Math.max(1, Math.min(layout.capacity, Math.round(Number(e.target.value) || 1))))}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-[#E5E7EB] focus:border-[#ed7120] focus:outline-none" />
                </label>
              </div>
              <label className="inline-flex items-center gap-2 text-sm text-gray-600">
                <input type="checkbox" checked={cutGuides} onChange={(e) => setCutGuides(e.target.checked)} className="accent-[#ed7120]" />
                Cut guides
              </label>
              <div className="text-xs text-gray-500">
                Grid: {layout.cols} × {layout.rows} = {layout.capacity} per {paper.w} × {paper.h} mm sheet
              </div>
            </div>

            <div className="order-1 md:order-2">
              <div className="rounded-2xl border border-[#E5E7EB] p-3 bg-gray-50">
                <div className="text-[11px] uppercase tracking-wide text-gray-500 mb-2">Preview {busy ? '· rendering…' : ''}</div>
                {result ? (
                  <>
                    <img src={result.previewUrl} alt="Print sheet preview" className="w-full rounded border border-[#E5E7EB] bg-white" />
                    <div className="mt-2 text-xs text-gray-600">
                      {result.count} photo{result.count === 1 ? '' : 's'} · sheet {result.sheetWpx} × {result.sheetHpx} px · PDF {formatFileSize(result.pdfBytes)}
                    </div>
                  </>
                ) : (
                  <div className="h-56 flex items-center justify-center text-xs text-gray-400">Rendering…</div>
                )}
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-5 rounded-xl p-5 bg-red-50 border border-red-200 text-sm text-red-700 max-w-2xl mx-auto">{error}</div>
        )}

        {result && (
          <div className="mt-6 flex flex-col md:flex-row gap-3 justify-center">
            <button className={btnPrimary} onClick={() => downloadBlob(result.pdf, `passport-sheet-${paper.id}.pdf`)}>
              ⬇ Download PDF sheet
            </button>
            <button className={btnGhost} onClick={() => { setFile(null); setResult(null); setError('') }}>Start over</button>
          </div>
        )}
      </main>

      <section className="max-w-5xl mx-auto px-4 md:px-8 py-2 md:py-4"><AdSlot /></section>

      <section className="max-w-3xl mx-auto px-4 md:px-8 py-10 md:py-14 text-gray-600 space-y-8">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Printing at actual size, not “fit to page”</h2>
          <p className="mt-3 text-[15px] leading-relaxed">
            The PDF page is created in PostScript points, so A4 is exactly 210 × 297 mm and 4 × 6 inch is exactly
            152.4 × 101.6 mm. Most print dialogues default to <em>Fit to page</em>, which rescales everything and
            quietly turns a 35 mm photo into a 38 mm one. Set the scale to <strong>100 %</strong> or
            <strong> Actual size</strong>, and disable "fit to printable area" if your driver offers it. Check the
            result with a ruler against the cut guides before you cut anything.
          </p>
        </div>
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827]">Why pieces of the photo are cropped</h2>
          <p className="mt-3 text-[15px] leading-relaxed">
            Each cell is filled edge to edge, so the source is scaled to cover the cell and the overflow is clipped.
            Upload a photo that already has the correct proportions and nothing meaningful is lost. Upload a
            landscape photo into a 35 × 45 mm cell and the sides will be trimmed.
          </p>
        </div>
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#111827] mb-4">Frequently asked questions</h2>
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold text-[#111827]">How many 35 × 45 mm photos fit on A4?</h3>
              <p className="mt-1 text-[15px] leading-relaxed">With 4 mm spacing, five columns and six rows — up to 30 photos per sheet. The exact figure is shown above the download button, and copies is capped at that number.</p>
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#111827]">Is the PDF generated on a server?</h3>
              <p className="mt-1 text-[15px] leading-relaxed">No. The sheet is rendered to a canvas at 300 DPI and wrapped in a PDF file in this tab. Nothing is uploaded.</p>
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#111827]">What paper should I use?</h3>
              <p className="mt-1 text-[15px] leading-relaxed">Glossy photo paper gives the closest match to a studio print. Plain paper works for applications that scan the photo, but colours will look flatter.</p>
            </div>
          </div>
        </div>
        <p className="text-xs text-gray-500">
          FixMySize is not affiliated with any passport authority and cannot guarantee acceptance of a printed photo.
          Confirm the requirement with the authority issuing your document.
        </p>
      </section>

      <Footer />
      <CookieBanner />
    </div>
  )
}
