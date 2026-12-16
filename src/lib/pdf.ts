// Minimal single-image PDF writer.
//
// A print sheet is one page with one embedded JPEG, so a 60-line writer is
// smaller and faster than pulling in pdf-lib. Page size is set in PostScript
// points (1 pt = 1/72 inch), which is what makes "actual size" printing work:
// A4 becomes 595.28 × 841.89 pt, 4 × 6 inch becomes 288 × 432 pt.

const enc = new TextEncoder()

const pad10 = (n: number) => String(n).padStart(10, '0')

export function jpegToPdf(
  jpeg: Uint8Array,
  pixelWidth: number,
  pixelHeight: number,
  pageWidthPt: number,
  pageHeightPt: number,
): Blob {
  const chunks: Uint8Array[] = []
  let length = 0
  const push = (data: Uint8Array | string) => {
    const bytes = typeof data === 'string' ? enc.encode(data) : data
    chunks.push(bytes)
    length += bytes.length
    return length
  }

  push('%PDF-1.4\n')
  const offsets: number[] = []
  offsets[1] = length
  push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
  offsets[2] = length
  push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n')
  offsets[3] = length
  push(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidthPt.toFixed(2)} ${pageHeightPt.toFixed(2)}] ` +
    `/Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>\nendobj\n`,
  )

  const content = `q\n${pageWidthPt.toFixed(2)} 0 0 ${pageHeightPt.toFixed(2)} 0 0 cm\n/Im0 Do\nQ\n`
  offsets[4] = length
  push(`4 0 obj\n<< /Length ${enc.encode(content).length} >>\nstream\n${content}endstream\nendobj\n`)

  offsets[5] = length
  push(
    `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pixelWidth} /Height ${pixelHeight} ` +
    `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
  )
  push(jpeg)
  push('\nendstream\nendobj\n')

  const xrefOffset = length
  let xref = 'xref\n0 6\n0000000000 65535 f \n'
  for (let i = 1; i <= 5; i++) xref += `${pad10(offsets[i])} 00000 n \n`
  push(xref)
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`)

  return new Blob(chunks as unknown as BlobPart[], { type: 'application/pdf' })
}

export const MM_PER_INCH = 25.4
export const mmToPt = (mm: number) => (mm / MM_PER_INCH) * 72
export const mmToPx = (mm: number, dpi: number) => Math.round((mm / MM_PER_INCH) * dpi)
