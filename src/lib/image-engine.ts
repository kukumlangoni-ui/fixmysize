// ———————————————————————————————————————————————————————
// FixMySize image engine — one shared, framework-free pipeline.
//
//   decode  →  crop  →  fit/resize  →  encode  →  validate
//
// Every stage is exported so tools compose them without duplicating canvas
// logic. All work happens in the browser; this module makes no network calls.
// ———————————————————————————————————————————————————————

export type OutFormat = 'image/jpeg' | 'image/png' | 'image/webp'
export type FitMode = 'stretch' | 'cover' | 'contain'

export interface CropRect {
  /** fractions of the source image, 0..1 */
  x: number
  y: number
  w: number
  h: number
}

export interface DrawOptions {
  width: number
  height: number
  fit: FitMode
  background: string
  crop?: CropRect
  grayscale?: boolean
  /** scale the cropped source inside the frame (1 = fit exactly) */
  zoom?: number
  /** nudge the drawn image inside the frame, fractions of the frame */
  offsetX?: number
  offsetY?: number
}

export interface ImageConstraints extends DrawOptions {
  format: OutFormat
  quality?: number
  maxBytes?: number
  minBytes?: number
  dpi?: number
}

export interface EngineResult {
  blob: Blob
  url: string
  bytes: number
  width: number
  height: number
  quality: number
  mimeType: OutFormat
  downscaled: boolean
}

// ———————————————————————————————————————————————————————
// Decode — createImageBitmap keeps memory low on 12 MP+ phone photos
// ———————————————————————————————————————————————————————
export async function decodeImage(file: Blob): Promise<ImageBitmap> {
  return await createImageBitmap(file)
}

function sourceRect(bitmap: ImageBitmap, crop?: CropRect) {
  if (!crop) return { sx: 0, sy: 0, sw: bitmap.width, sh: bitmap.height }
  const sx = Math.round(crop.x * bitmap.width)
  const sy = Math.round(crop.y * bitmap.height)
  const sw = Math.max(1, Math.round(crop.w * bitmap.width))
  const sh = Math.max(1, Math.round(crop.h * bitmap.height))
  return { sx, sy, sw: Math.min(sw, bitmap.width - sx), sh: Math.min(sh, bitmap.height - sy) }
}

// ———————————————————————————————————————————————————————
// Draw — one canvas, one explicit fit mode
// ———————————————————————————————————————————————————————
export function drawToCanvas(bitmap: ImageBitmap, o: DrawOptions): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(o.width))
  canvas.height = Math.max(1, Math.round(o.height))
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = o.background
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  if (o.grayscale) ctx.filter = 'grayscale(1)'

  const { sx, sy, sw, sh } = sourceRect(bitmap, o.crop)
  const zoom = o.zoom && o.zoom > 0 ? o.zoom : 1

  if (o.fit === 'stretch') {
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
    return canvas
  }

  const scale = (o.fit === 'cover' ? Math.max : Math.min)(canvas.width / sw, canvas.height / sh) * zoom
  const dw = sw * scale
  const dh = sh * scale
  const dx = (canvas.width - dw) / 2 + (o.offsetX ?? 0) * canvas.width
  const dy = (canvas.height - dh) / 2 + (o.offsetY ?? 0) * canvas.height
  ctx.drawImage(bitmap, sx, sy, sw, sh, dx, dy, dw, dh)
  return canvas
}

// ———————————————————————————————————————————————————————
// Encode — PNG ignores quality (lossless), so byte-capped tools use JPEG/WebP
// ———————————————————————————————————————————————————————
export async function encodeCanvas(canvas: HTMLCanvasElement, format: OutFormat, quality: number): Promise<Blob> {
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Image encoding failed in this browser'))),
      format,
      quality,
    )
  })
}

// Rewrite the JFIF APP0 density fields so print software sees the intended
// DPI. Pixels are unchanged — only the metadata hint moves.
export async function applyJpegDpi(blob: Blob, dpi: number): Promise<Blob> {
  if (blob.type !== 'image/jpeg' || dpi <= 0) return blob
  const bytes = new Uint8Array(await blob.arrayBuffer())
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return blob
  const clamped = Math.min(65535, Math.round(dpi))
  for (let i = 2; i < bytes.length - 16; i++) {
    if (bytes[i] !== 0xff || bytes[i + 1] !== 0xe0) continue
    if (bytes[i + 4] !== 0x4a || bytes[i + 5] !== 0x46 || bytes[i + 6] !== 0x49 || bytes[i + 7] !== 0x46) return blob
    bytes[i + 11] = 1
    bytes[i + 12] = (clamped >> 8) & 0xff
    bytes[i + 13] = clamped & 0xff
    bytes[i + 14] = (clamped >> 8) & 0xff
    bytes[i + 15] = clamped & 0xff
    return new Blob([bytes], { type: 'image/jpeg' })
  }
  return blob
}

export function assertWithinLimit(bytes: number, maxBytes?: number, minBytes?: number) {
  if (maxBytes && bytes > maxBytes) {
    throw new Error(`Output is ${formatFileSize(bytes)}, above the ${formatFileSize(maxBytes)} limit.`)
  }
  if (minBytes && bytes < minBytes) {
    throw new Error(`Output is ${formatFileSize(bytes)}, below the ${formatFileSize(minBytes)} minimum.`)
  }
}

// ———————————————————————————————————————————————————————
// Constraint solver for fixed dimensions
//
// Dimensions are never reduced here: a tool that promises 600x600 gets
// 600x600 or an explicit failure, never a smaller image pretending to fit.
// ———————————————————————————————————————————————————————
export async function renderImage(source: Blob, c: ImageConstraints): Promise<EngineResult> {
  const bitmap = await decodeImage(source)
  try {
    const width = Math.round(c.width)
    const height = Math.round(c.height)
    if (width < 1 || height < 1) throw new Error('Width and height must both be at least 1 pixel.')

    const canvas = drawToCanvas(bitmap, { ...c, width, height })

    if (c.format === 'image/png' && c.maxBytes) {
      const png = await encodeCanvas(canvas, 'image/png', 1)
      if (png.size > c.maxBytes) {
        throw new Error(
          `A lossless PNG at ${width}x${height} is ${formatFileSize(png.size)}, above your ${formatFileSize(c.maxBytes)} limit. ` +
          `PNG cannot be compressed by quality — choose JPEG to meet this byte limit.`,
        )
      }
      assertWithinLimit(png.size, c.maxBytes, c.minBytes)
      return finalise(png, width, height, 1, 'image/png', c.dpi)
    }

    if (!c.maxBytes && !c.minBytes) {
      const q = c.quality ?? 0.92
      const blob = await encodeCanvas(canvas, c.format, q)
      return finalise(blob, width, height, q, c.format, c.dpi)
    }

    let lo = 0.35
    let hi = 0.98
    let best: { blob: Blob; q: number } | null = null

    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2
      const candidate = await encodeCanvas(canvas, c.format, mid)
      if (!c.maxBytes || candidate.size <= c.maxBytes) {
        best = { blob: candidate, q: mid }
        lo = mid
      } else {
        hi = mid
      }
      if (hi - lo < 0.004) break
    }

    if (!best) {
      if (c.maxBytes === undefined) throw new Error('Could not find a usable image encoding.')
      const floor = await encodeCanvas(canvas, c.format, 0.35)
      throw new Error(
        `At ${width}x${height} the smallest ${c.format === 'image/webp' ? 'WebP' : 'JPEG'} this browser ` +
        `can produce is ${formatFileSize(floor.size)} — over your ${formatFileSize(c.maxBytes)} limit. Reduce the pixel ` +
        `dimensions, or raise the limit to something this resolution can meet.`,
      )
    }

    let blob = best.blob
    let quality = best.q

    if (c.minBytes && blob.size < c.minBytes) {
      const top = await encodeCanvas(canvas, c.format, 0.98)
      if (top.size >= c.minBytes) {
        blob = top
        quality = 0.98
      } else {
        throw new Error(
          `The largest version of this ${width}x${height} image is ${formatFileSize(top.size)}, below your ` +
          `${formatFileSize(c.minBytes)} minimum. Use a larger source image or lower the minimum.`,
        )
      }
    }

    assertWithinLimit(blob.size, c.maxBytes, c.minBytes)
    return finalise(blob, width, height, quality, c.format, c.dpi)
  } finally {
    bitmap.close?.()
  }
}

async function finalise(
  blob: Blob,
  width: number,
  height: number,
  quality: number,
  format: OutFormat,
  dpi?: number,
): Promise<EngineResult> {
  const finalBlob = format === 'image/jpeg' && dpi ? await applyJpegDpi(blob, dpi) : blob
  return {
    blob: finalBlob,
    url: URL.createObjectURL(finalBlob),
    bytes: finalBlob.size,
    width,
    height,
    quality,
    mimeType: format,
    downscaled: false,
  }
}

// ———————————————————————————————————————————————————————
// Byte-target compressor (the FixMySize original)
//
// 15-iteration binary search on encoder quality at native dimensions, then
// progressive 10 % downscaling with a full re-search at every new size.
// Throws rather than returning anything above the target.
// ———————————————————————————————————————————————————————
const BINARY_ITERATIONS = 15
const MIN_QUALITY = 0.01
const MAX_QUALITY = 0.98
const SCALE_STEP = 0.9
const MIN_SCALE = 0.08

export async function compressToTarget(file: Blob, targetBytes: number): Promise<EngineResult> {
  const bitmap = await decodeImage(file)
  const mimeType: OutFormat = file.type === 'image/webp' ? 'image/webp' : 'image/jpeg'

  let w = bitmap.width
  let h = bitmap.height
  let downscaled = false

  const encode = async (width: number, height: number, q: number): Promise<Blob> => {
    const canvas = drawToCanvas(bitmap, { width, height, fit: 'stretch', background: '#ffffff' })
    return await encodeCanvas(canvas, mimeType, q)
  }

  const binarySearchQuality = async (width: number, height: number) => {
    let lo = MIN_QUALITY
    let hi = MAX_QUALITY
    let blob = await encode(width, height, hi)
    for (let i = 0; i < BINARY_ITERATIONS; i++) {
      const mid = (lo + hi) / 2
      const candidate = await encode(width, height, mid)
      if (candidate.size <= targetBytes) {
        blob = candidate
        lo = mid
      } else {
        hi = mid
      }
      if (hi - lo < 0.0005) break
    }
    return { blob, quality: (lo + hi) / 2, bestUnder: blob.size <= targetBytes }
  }

  let { blob, quality, bestUnder } = await binarySearchQuality(w, h)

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

  if (blob.size > targetBytes) {
    bitmap.close?.()
    throw new Error(
      `Could not compress this image to ${formatFileSize(targetBytes)}. ` +
      `Please start with a smaller source file (max 25 MB works best).`,
    )
  }

  const out = await finalise(blob, w, h, +quality.toFixed(2), mimeType)
  bitmap.close?.()
  return { ...out, downscaled }
}

// ———————————————————————————————————————————————————————
// Helpers shared by tool pages
// ———————————————————————————————————————————————————————
export const kbBinary = (kb: number) => kb * 1024
export const kbDecimal = (kb: number) => kb * 1000

export function formatFileSize(bytes: number): string {
  const unit = bytes >= 1_000_000 ? 'MB' : 'KB'
  const size = bytes / (unit === 'MB' ? 1_000_000 : 1_000)
  return `${size.toLocaleString('en-US', { maximumFractionDigits: unit === 'MB' ? 2 : 3 })} ${unit}`
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

// Find the tight bounding box of non-white content — used by the signature
// tool's whitespace trim. Runs on a downscaled copy, so it stays fast.
export async function detectContentBox(file: Blob): Promise<CropRect | null> {
  const bitmap = await decodeImage(file)
  const scale = Math.min(1, 400 / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close?.()

  const { data } = ctx.getImageData(0, 0, w, h)
  let minX = w, minY = h, maxX = -1, maxY = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      if (luma < 235) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return null

  const pad = 2
  minX = Math.max(0, minX - pad)
  minY = Math.max(0, minY - pad)
  maxX = Math.min(w - 1, maxX + pad)
  maxY = Math.min(h - 1, maxY + pad)

  return {
    x: minX / w,
    y: minY / h,
    w: (maxX - minX + 1) / w,
    h: (maxY - minY + 1) / h,
  }
}
