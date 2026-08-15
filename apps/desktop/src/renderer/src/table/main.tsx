import { StrictMode, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles.css'
import { bindTheme } from '../theme'

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cur = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cur += '"'
          i++
        } else q = false
      } else cur += c
    } else if (c === '"') q = true
    else if (c === ',') {
      row.push(cur)
      cur = ''
    } else if (c === '\n') {
      row.push(cur)
      rows.push(row)
      row = []
      cur = ''
    } else if (c !== '\r') cur += c
  }
  row.push(cur)
  if (row.some(Boolean)) rows.push(row)
  return rows.filter((r) => r.some((c) => c.trim()))
}

function TableApp() {
  const file = new URLSearchParams(location.search).get('file') || ''
  const [text, setText] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    const off = bindTheme()
    if (!file) {
      setErr('No file')
      return off
    }
    void window.jackfruit.workspace.read(file).then((t) => setText(String(t || ''))).catch((e) => setErr(String(e)))
    return off
  }, [file])

  const rows = useMemo(() => parseCsv(text), [text])
  const header = rows[0] || []
  const body = rows.slice(1)

  return (
    <div className="flex h-full flex-col bg-[var(--bark)] text-[var(--text)]">
      <header className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Table</div>
          <div className="text-[14px] font-medium">{file.split('/').pop()}</div>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className="rounded-full bg-[var(--bark-2)] px-3 py-1.5 text-[12px] ring-1 ring-[var(--line)]"
            onClick={() => void window.jackfruit.workspace.reveal(file)}
          >
            Show in folder
          </button>
          <a
            href={`data:text/csv;charset=utf-8,${encodeURIComponent(text)}`}
            download={file.split('/').pop() || 'table.csv'}
            className="rounded-full bg-[var(--flesh)] px-3 py-1.5 text-[12px] font-semibold text-[var(--ink)]"
          >
            Download
          </a>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-auto p-4">
        {err ? <p className="text-[13px] text-[#e27d60]">{err}</p> : null}
        {!err && rows.length ? (
          <table className="min-w-full border-collapse text-left text-[12px]">
            <thead>
              <tr>
                {header.map((h, i) => (
                  <th key={i} className="sticky top-0 border-b border-[var(--line)] bg-[var(--bark-2)] px-2 py-2 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, ri) => (
                <tr key={ri} className="odd:bg-[var(--bark-2)]/40">
                  {header.map((_, ci) => (
                    <td key={ci} className="border-b border-[var(--line)] px-2 py-1.5 align-top">
                      {r[ci] || ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TableApp />
  </StrictMode>
)
