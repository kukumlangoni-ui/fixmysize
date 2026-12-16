import { useCallback, useRef, useState } from 'react'
import { dropzoneClass } from './Layout'

interface Props {
  onFile: (file: File) => void
  accept?: string
  title?: string
  hint?: string
}

// Shared upload target. Same visual language as the original compressor:
// dashed 3xl radius, orange hover, inner glow, tap-to-browse on touch.
export function DropFile({
  onFile,
  accept = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
  title = 'Drop your image here, or click to browse',
  hint = 'JPG, PNG, or WebP · max 25 MB',
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')

  const handle = useCallback(
    (f: File) => {
      if (!f.type.startsWith('image/')) {
        setError('Please choose an image file (JPG, PNG, or WebP).')
        return
      }
      if (f.size > 25 * 1000 * 1000) {
        setError('File too large — please use images under 25 MB.')
        return
      }
      setError('')
      onFile(f)
    },
    [onFile],
  )

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return
          e.preventDefault()
          if (!e.repeat) inputRef.current?.click()
        }}
        onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          const f = e.dataTransfer.files?.[0]
          if (f) handle(f)
        }}
        className={`${dropzoneClass} ${dragging ? 'border-[#ed7120] bg-[#fff4ec]' : ''}`}
      >
        <div className="absolute inset-0 bg-[#ed7120] opacity-0 group-hover:opacity-5 transition-opacity duration-300 pointer-events-none rounded-3xl" />
        <div className="relative z-10 mx-auto w-12 h-12 md:w-14 md:h-14 rounded-full flex items-center justify-center bg-gray-100 text-gray-400 group-hover:text-[#ed7120] transition-colors">
          <svg className="w-6 h-6 md:w-7 md:h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
        </div>
        <div className="relative z-10 mt-4 text-base md:text-lg font-semibold">{title}</div>
        <div className="relative z-10 mt-1 text-xs md:text-sm text-gray-500">{hint}</div>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) handle(f)
            e.target.value = ''
          }}
          className="hidden"
        />
      </div>
      {error && <div role="alert" className="mt-3 text-sm text-red-600 text-center">{error}</div>}
    </div>
  )
}
