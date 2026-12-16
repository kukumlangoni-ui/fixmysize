import { useEffect, useState, type ReactNode } from 'react'

// Shared chrome for every page. The lock-up (logo, wordmark, footer, ad slot)
// is defined once here so a new tool inherits the design system by default.

export function Logo() {
  return (
    <a href="/" className="flex items-center gap-2.5" aria-label="FixMySize home">
      <svg width="36" height="36" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M8 18V8h10" fill="none" stroke="#0F172A" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M40 30v10H30" fill="none" stroke="#0F172A" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M8 8h18M8 8v18" fill="none" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" opacity="0.55" />
        <path d="M40 40H22M40 40V22" fill="none" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" opacity="0.55" />
        <rect x="20" y="20" width="10" height="10" rx="2" fill="#ed7120" />
      </svg>
      <span className="font-extrabold text-xl md:text-[22px] tracking-tight leading-none">
        <span className="text-[#0F172A]">Fix</span><span className="text-[#ed7120]">MySize</span>
      </span>
    </a>
  )
}

export function Header() {
  return (
    <header className="absolute top-4 md:top-6 left-4 md:left-6 z-40">
      <Logo />
    </header>
  )
}

export function Footer() {
  return (
    <footer className="max-w-5xl mx-auto px-4 md:px-8 py-10 border-t border-[#E5E7EB] text-center">
      <div className="flex justify-center gap-4 md:gap-6 text-sm text-gray-500 mb-3 flex-wrap">
        <a href="/privacy" className="hover:text-[#ed7120] transition-colors">Privacy</a>
        <a href="/terms" className="hover:text-[#ed7120] transition-colors">Terms</a>
        <a href="/about" className="hover:text-[#ed7120] transition-colors">About</a>
        <a href="/contact" className="hover:text-[#ed7120] transition-colors">Contact</a>
      </div>
      <div className="flex justify-center gap-4 md:gap-5 text-xs text-gray-400 mb-3 flex-wrap">
        <a href="/compress-to-20kb" className="hover:text-[#ed7120] transition-colors">20KB</a>
        <a href="/" className="hover:text-[#ed7120] transition-colors">50KB</a>
        <a href="/compress-to-100kb" className="hover:text-[#ed7120] transition-colors">100KB</a>
        <a href="/signature-under-20kb" className="hover:text-[#ed7120] transition-colors">Signature</a>
        <a href="/resize-image" className="hover:text-[#ed7120] transition-colors">Exact pixels</a>
        <a href="/passport-photo-35x45mm" className="hover:text-[#ed7120] transition-colors">Passport photo</a>
        <a href="/passport-photo-print-sheet" className="hover:text-[#ed7120] transition-colors">Print sheet</a>
      </div>
      <div className="text-xs md:text-sm text-gray-500">
        © {new Date().getFullYear()} FixMySize · Built entirely in the browser — nothing is uploaded
      </div>
    </footer>
  )
}

export function AdSlot({ className = '' }: { className?: string }) {
  return <div className={`ad-slot min-h-[100px] w-full ${className}`} aria-hidden="true" />
}

export function CookieBanner() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!localStorage.getItem('fms_cookie_seen')) setVisible(true)
  }, [])

  if (!visible) return null

  return (
    <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-[#E5E7EB] shadow-lg px-4 py-3 z-50">
      <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-start sm:items-center gap-3">
        <div className="text-sm text-[#111827] flex-1">
          We use cookies to ensure this site works correctly and for basic analytics. By
          continuing you agree to our <a href="/privacy" className="text-[#ed7120] font-medium">Privacy Policy</a>.
        </div>
        <button
          onClick={() => {
            localStorage.setItem('fms_cookie_seen', '1')
            setVisible(false)
          }}
          className="px-5 py-2 bg-[#ed7120] hover:bg-[#de5716] text-white rounded-lg text-sm font-semibold transition-colors"
        >
          Accept
        </button>
      </div>
    </div>
  )
}

export function PageHeading({ h1, sub }: { h1: ReactNode; sub: string }) {
  return (
    <div className="text-center">
      <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-extrabold tracking-tight text-[#0F172A] max-w-4xl mx-auto leading-tight break-words text-center">
        {h1}
      </h1>
      <p className="mt-3 md:mt-4 text-sm md:text-base text-gray-600 leading-relaxed max-w-2xl mx-auto">
        {sub}
      </p>
    </div>
  )
}

export const btnPrimary =
  'w-full md:w-auto px-10 py-3.5 text-base md:text-lg font-bold rounded-xl bg-[#ed7120] hover:bg-[#d66319] text-white transition-all shadow-md hover:shadow-lg disabled:opacity-60 disabled:cursor-not-allowed'

export const btnGhost =
  'px-6 py-3 md:py-3.5 bg-gray-100 hover:bg-gray-200 rounded-xl font-medium text-[#111827] transition-colors text-sm md:text-base'

export const dropzoneClass =
  'group border-2 border-dashed border-gray-300 hover:border-[#ed7120] rounded-3xl p-8 md:p-12 min-h-[200px] md:min-h-[260px] w-full flex flex-col items-center justify-center text-center cursor-pointer select-none relative overflow-hidden transition-all duration-300 hover:bg-orange-50/30 hover:shadow-[0_10px_40px_rgba(237,113,32,0.12)]'
