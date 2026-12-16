import { useState, type ChangeEvent } from 'react'
import { Footer, Header } from '../components/Layout'
import { decodeImage } from '../lib/image-engine'

type ImageInfo = { format: string; kb: number; width: number; height: number }
type Result = { info?: ImageInfo; error?: string }
type Rules = { min: string; max: string; width: string; height: string; format: string }
const defaults: Rules = { min: '', max: '', width: '', height: '', format: '' }

export async function inspectImage(file: File): Promise<ImageInfo> {
  if (file.size > 25_000_000) throw new Error('This checker supports files up to 25,000 KB.')
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const tag = (start: number, end: number) => String.fromCharCode(...b.slice(start, end))
  const format =
    b[0] === 255 && b[1] === 216 && b[2] === 255 ? 'JPEG' :
    [137, 80, 78, 71, 13, 10, 26, 10].every((x, i) => b[i] === x) ? 'PNG' :
    tag(0, 4) === 'RIFF' && tag(8, 12) === 'WEBP' ? 'WebP' : ''
  if (!format) throw new Error('Choose a valid JPEG, PNG, or WebP image.')
  const mime = format === 'JPEG' ? 'image/jpeg' : format === 'PNG' ? 'image/png' : 'image/webp'
  let bitmap
  try {
    bitmap = await decodeImage(file.slice(0, file.size, mime))
  } catch {
    throw new Error('This image could not be decoded.')
  }
  try {
    return { format, kb: file.size / 1000, width: bitmap.width, height: bitmap.height }
  } finally {
    bitmap.close()
  }
}

function check(info: ImageInfo, rules: Rules) {
  const min = Number(rules.min), max = Number(rules.max)
  if ([rules.min, rules.max].some(v => v !== '' && (!Number.isFinite(Number(v)) || Number(v) < 0)) ||
      [rules.width, rules.height].some(v => v !== '' && (!Number.isSafeInteger(Number(v)) || Number(v) < 1)) ||
      (rules.min !== '' && rules.max !== '' && min > max)) {
    return { status: 'Invalid rules', issues: ['Enter valid limits; minimum KB cannot exceed maximum KB.'] }
  }
  if (Object.values(rules).every(v => v === '')) return { status: 'Add rules to check', issues: [] }
  const issues = [
    rules.min !== '' && info.kb < min && 'File is below the minimum KB.',
    rules.max !== '' && info.kb > max && 'File exceeds the maximum KB.',
    rules.width !== '' && info.width !== Number(rules.width) && 'Width does not match.',
    rules.height !== '' && info.height !== Number(rules.height) && 'Height does not match.',
    rules.format !== '' && info.format !== rules.format && 'Image format does not match.',
  ].filter((v): v is string => Boolean(v))
  return { status: issues.length ? 'Does not match' : 'Matches entered rules', issues }
}

type CheckFields = {
  label: string
  rules: Rules
  setRules: (rules: Rules) => void
  result: Result
  setResult: (result: Result) => void
}
function FileCheck({ label, rules, setRules, result, setResult }: CheckFields) {
  const [busy, setBusy] = useState(false)
  const change = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    setBusy(true)
    setResult({})
    try {
      const info = await inspectImage(file)
      setResult({ info })
    } catch (error) {
      setResult({ error: error instanceof Error ? error.message : 'Image could not be inspected.' })
    } finally {
      setBusy(false)
    }
  }
  const update = (key: keyof Rules, value: string) => {
    setRules({ ...rules, [key]: value })
  }
  const verdict = result.info ? check(result.info, rules) : null
  const inputClass = 'w-full rounded-lg border border-slate-300 px-3 py-2'
  return <fieldset className="rounded-2xl border border-slate-200 p-5">
    <legend className="px-2 text-lg font-semibold">{label}</legend>
    <label className="block font-medium">Choose {label.toLowerCase()} image
      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={change} className="block w-full pt-2 text-sm" />
    </label>
    <div className="mt-5 grid grid-cols-2 gap-3">
      {([['min', 'Minimum KB'], ['max', 'Maximum KB'], ['width', 'Exact width (px)'], ['height', 'Exact height (px)']] as const).map(([key, title]) =>
        <label key={key} className="min-w-0 text-sm font-medium">{title}
          <input className={inputClass} type="number" min={key === 'min' || key === 'max' ? 0 : 1} step={key === 'min' || key === 'max' ? 'any' : 1}
            placeholder="Optional" value={rules[key]} onChange={e => update(key, e.target.value)} />
        </label>)}
      <label className="col-span-2 text-sm font-medium">Required format
        <select className={inputClass} value={rules.format} onChange={e => update('format', e.target.value)}>
          <option value="">Any supported format</option><option>JPEG</option><option>PNG</option><option>WebP</option>
        </select>
      </label>
    </div>
    <div role="status" className="mt-4 text-sm">
      {busy && <p>Reading image…</p>}
      {result.error && <p>{result.error}</p>}
      {result.info && <p>{result.info.format} · {result.info.width} × {result.info.height} px · {result.info.kb.toFixed(3)} KB</p>}
      {verdict && <><p className="font-semibold">{verdict.status}</p>{verdict.issues.length > 0 && <ul className="ml-5 list-disc">{verdict.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}</>}
    </div>
  </fieldset>
}

export default function PhotoSignatureChecker() {
  const [photoRules, setPhotoRules] = useState(defaults)
  const [signatureRules, setSignatureRules] = useState(defaults)
  const [photoResult, setPhotoResult] = useState<Result>({})
  const [signatureResult, setSignatureResult] = useState<Result>({})
  const status = (result: Result, rules: Rules) =>
    result.info ? check(result.info, rules).status : result.error ? 'Unreadable file' : ''
  const photo = status(photoResult, photoRules)
  const signature = status(signatureResult, signatureRules)
  const failed = [photo, signature].some(s => s === 'Does not match' || s === 'Unreadable file')
  const pass = photo === 'Matches entered rules' && signature === 'Matches entered rules'
  return <><Header /><main className="mx-auto max-w-4xl px-4 py-10">
    <h1 className="text-3xl font-bold">Photo and signature checker</h1>
    <p className="mt-3 text-slate-600">Check two existing files before submitting an application. Copy the rules from your form. Files are checked in your browser and are not changed or uploaded.</p>
    <div className="mt-8 grid gap-6 md:grid-cols-2">
      <FileCheck label="Photo" rules={photoRules} setRules={setPhotoRules} result={photoResult} setResult={setPhotoResult} />
      <FileCheck label="Signature" rules={signatureRules} setRules={setSignatureRules} result={signatureResult} setResult={setSignatureResult} />
    </div>
    <p role="status" className="mt-6 font-semibold">Overall: {failed ? 'One or more files do not pass.' : pass ? 'Both files match the rules you entered.' : 'Add both files and valid rules for each.'}</p>
    <p className="mt-3 text-sm text-slate-600">1 KB = 1,000 bytes. Pixel dimensions are what this browser decodes, including image orientation. This cannot verify identity, background, image quality, signature legibility, or whether a portal requires a live capture. Check the official instructions before submitting.</p>
  </main><Footer /></>
}
