import { StrictMode, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Markdown } from '@jackfruit/companion-ui'
import '../styles.css'
import { bindTheme } from '../theme'

function splitSlides(source: string): string[] {
  const text = source.replace(/\r\n/g, '\n').trim()
  if (!text) return ['']
  if (/\n---\n/.test(text)) return text.split(/\n---\n/).map((s) => s.trim()).filter(Boolean)
  const chunks: string[] = []
  let buf: string[] = []
  for (const line of text.split('\n')) {
    if (/^##?\s/.test(line) && buf.length) {
      chunks.push(buf.join('\n').trim())
      buf = [line]
    } else buf.push(line)
  }
  if (buf.length) chunks.push(buf.join('\n').trim())
  return chunks.length ? chunks : [text]
}

function DeckApp() {
  const file = new URLSearchParams(location.search).get('file') || ''
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const [i, setI] = useState(0)

  useEffect(() => {
    const off = bindTheme()
    if (!file) {
      setErr('No file')
      return off
    }
    void window.jackfruit.workspace
      .read(file)
      .then((t) => setText(String(t || '')))
      .catch((e) => setErr(String(e)))
    return off
  }, [file])

  const slides = useMemo(() => splitSlides(text), [text])
  const slide = slides[Math.min(i, Math.max(0, slides.length - 1))] || ''

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'ArrowRight' || e.key === ' ') setI((n) => Math.min(slides.length - 1, n + 1))
      if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1))
      if (e.key === 'p' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        window.print()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [slides.length])

  return (
    <div className="flex h-full flex-col bg-[var(--bark)] text-[var(--text)]">
      <header className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Deck</div>
          <div className="text-[14px] font-medium">{file.split('/').pop()}</div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="rounded-full bg-[var(--bark-2)] px-3 py-1.5 text-[12px] ring-1 ring-[var(--line)]"
            onClick={() => setI((n) => Math.max(0, n - 1))}
          >
            Prev
          </button>
          <span className="text-[12px] tabular-nums text-[var(--muted)]">
            {slides.length ? i + 1 : 0} / {slides.length}
          </span>
          <button
            type="button"
            className="rounded-full bg-[var(--bark-2)] px-3 py-1.5 text-[12px] ring-1 ring-[var(--line)]"
            onClick={() => setI((n) => Math.min(slides.length - 1, n + 1))}
          >
            Next
          </button>
          <button
            type="button"
            className="rounded-full bg-[var(--flesh)] px-3 py-1.5 text-[12px] font-semibold text-[var(--ink)]"
            onClick={() => window.print()}
          >
            Print
          </button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-10">
        {err ? <p className="text-[13px] text-[#e27d60]">{err}</p> : <Markdown text={slide} tone="assistant" />}
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DeckApp />
  </StrictMode>
)
