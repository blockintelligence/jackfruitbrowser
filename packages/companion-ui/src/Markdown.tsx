import { type ReactNode } from 'react'

type Tone = 'assistant' | 'user' | 'system'

type Block =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'ul'; items: string[] }
  | { kind: 'ol'; items: string[] }
  | { kind: 'code'; text: string }
  | { kind: 'quote'; text: string }
  | { kind: 'hr' }
  | { kind: 'p'; text: string }

/** Collapse exact duplicate consecutive paragraphs (common model stutter). */
export function tidyMarkdown(source: string): string {
  return source.replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ').trim()
}

/** Split markdown into structural blocks line-by-line (handles heading+list without blank lines). */
export function parseBlocks(source: string): Block[] {
  const lines = tidyMarkdown(source).split('\n')
  const blocks: Block[] = []
  let i = 0

  const pushP = (buf: string[]): void => {
    const text = buf.join('\n').trim()
    if (!text) return
    const prev = blocks[blocks.length - 1]
    if (prev?.kind === 'p' && prev.text === text) return
    blocks.push({ kind: 'p', text })
  }

  while (i < lines.length) {
    const raw = lines[i]
    const line = raw.trimEnd()
    const trimmed = line.trim()

    if (!trimmed) {
      i += 1
      continue
    }

    // Fenced code
    if (trimmed.startsWith('```')) {
      i += 1
      const body: string[] = []
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        body.push(lines[i])
        i += 1
      }
      if (i < lines.length) i += 1
      blocks.push({ kind: 'code', text: body.join('\n') })
      continue
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ kind: 'hr' })
      i += 1
      continue
    }

    // ATX heading: # … ######  (also tolerate fullwidth # or extra spaces)
    const heading = trimmed.replace(/^＃/, '#').match(/^(#{1,6})\s+(.+?)\s*#*\s*$/)
    if (heading) {
      blocks.push({ kind: 'heading', level: Math.min(heading[1].length, 4), text: heading[2] })
      i += 1
      continue
    }

    // Unordered list (possibly multi-line continuation without blank line)
    if (/^([-*•]|\u2022)\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length) {
        const t = lines[i].trim()
        if (!t) {
          // blank line ends list only if next non-empty isn't a list item
          let j = i + 1
          while (j < lines.length && !lines[j].trim()) j += 1
          if (j < lines.length && /^([-*•]|\u2022|\d+[.)])\s+/.test(lines[j].trim())) {
            i += 1
            continue
          }
          break
        }
        const m = t.match(/^([-*•]|\u2022)\s+(.*)$/)
        if (!m) {
          // indented continuation of previous item
          if (/^\s{2,}\S/.test(lines[i]) && items.length) {
            items[items.length - 1] += ` ${t}`
            i += 1
            continue
          }
          break
        }
        items.push(m[2])
        i += 1
      }
      if (items.length) blocks.push({ kind: 'ul', items })
      continue
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length) {
        const t = lines[i].trim()
        if (!t) {
          let j = i + 1
          while (j < lines.length && !lines[j].trim()) j += 1
          if (j < lines.length && /^\d+[.)]\s+/.test(lines[j].trim())) {
            i += 1
            continue
          }
          break
        }
        const m = t.match(/^\d+[.)]\s+(.*)$/)
        if (!m) {
          if (/^\s{2,}\S/.test(lines[i]) && items.length) {
            items[items.length - 1] += ` ${t}`
            i += 1
            continue
          }
          break
        }
        items.push(m[1])
        i += 1
      }
      if (items.length) blocks.push({ kind: 'ol', items })
      continue
    }

    // Blockquote
    if (/^>\s?/.test(trimmed)) {
      const quote: string[] = []
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quote.push(lines[i].trim().replace(/^>\s?/, ''))
        i += 1
      }
      blocks.push({ kind: 'quote', text: quote.join('\n') })
      continue
    }

    // Paragraph: gather until blank line or structural line
    const buf: string[] = []
    while (i < lines.length) {
      const t = lines[i].trim()
      if (!t) break
      if (
        t.startsWith('```') ||
        /^(#{1,6})\s+/.test(t) ||
        /^([-*•]|\u2022)\s+/.test(t) ||
        /^\d+[.)]\s+/.test(t) ||
        /^>\s?/.test(t) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(t)
      ) {
        break
      }
      buf.push(t)
      i += 1
    }
    pushP(buf)
  }

  return blocks
}

export function Markdown({
  text,
  onOpenUrl,
  tone = 'assistant'
}: {
  text: string
  onOpenUrl?: (url: string) => void
  tone?: Tone
}) {
  const blocks = parseBlocks(text)

  return (
    <div
      className={
        tone === 'user'
          ? 'select-text space-y-2 break-words text-[13px] leading-[1.55] text-[var(--ink)] [overflow-wrap:anywhere]'
          : 'prose-jack select-text space-y-2.5 break-words text-[13px] leading-[1.65] text-[var(--text)] [overflow-wrap:anywhere]'
      }
    >
      {blocks.map((block, i) => (
        <RenderBlock key={i} block={block} onOpenUrl={onOpenUrl} tone={tone} />
      ))}
    </div>
  )
}

function RenderBlock({
  block,
  onOpenUrl,
  tone
}: {
  block: Block
  onOpenUrl?: (url: string) => void
  tone: Tone
}) {
  const onFlesh = tone === 'user'
  const fg = onFlesh ? 'text-[var(--ink)]' : 'text-[var(--text)]'
  const marker = onFlesh ? 'marker:text-[var(--ink)]/55' : 'marker:text-[var(--flesh)]'
  const olMarker = onFlesh ? 'marker:text-[var(--ink)]/55' : 'marker:text-[var(--muted)]'

  switch (block.kind) {
    case 'heading': {
      const cls =
        block.level <= 1
          ? `text-[15px] font-semibold tracking-tight ${fg}`
          : block.level === 2
            ? `mt-1 text-[14px] font-semibold tracking-tight ${fg}`
            : `mt-0.5 text-[13px] font-semibold ${fg}`
      return <div className={cls}>{inline(block.text, onOpenUrl, tone)}</div>
    }
    case 'ul':
      return (
        <ul className={`my-0.5 list-disc space-y-1.5 pl-[1.15rem] ${marker}`}>
          {block.items.map((item, i) => (
            <li key={i} className={`pl-0.5 ${fg}`}>
              {inline(item, onOpenUrl, tone)}
            </li>
          ))}
        </ul>
      )
    case 'ol':
      return (
        <ol className={`my-0.5 list-decimal space-y-1.5 pl-[1.15rem] ${olMarker}`}>
          {block.items.map((item, i) => (
            <li key={i} className={`pl-0.5 ${fg}`}>
              {inline(item, onOpenUrl, tone)}
            </li>
          ))}
        </ol>
      )
    case 'code':
      return (
        <pre
          className={
            onFlesh
              ? 'overflow-x-auto rounded-xl bg-[var(--ink)]/10 px-3 py-2 font-mono text-[11px] leading-relaxed text-[var(--ink)] ring-1 ring-[var(--ink)]/15'
              : 'overflow-x-auto rounded-xl bg-[var(--bark)]/80 px-3 py-2 font-mono text-[11px] leading-relaxed text-[var(--flesh)] ring-1 ring-[var(--line)]'
          }
        >
          {block.text}
        </pre>
      )
    case 'quote':
      return (
        <blockquote
          className={
            onFlesh
              ? 'border-l-2 border-[var(--ink)]/35 pl-3 text-[12.5px] text-[var(--ink)]/75'
              : 'border-l-2 border-[var(--flesh)]/50 pl-3 text-[12.5px] text-[var(--muted)]'
          }
        >
          {inline(block.text, onOpenUrl, tone)}
        </blockquote>
      )
    case 'hr':
      return (
        <hr
          className={
            onFlesh ? 'my-2 border-0 border-t border-[var(--ink)]/20' : 'my-2 border-0 border-t border-[var(--line)]'
          }
        />
      )
    case 'p':
      return <p className={`m-0 ${fg}`}>{inline(block.text, onOpenUrl, tone)}</p>
  }
}

function inline(text: string, onOpenUrl: ((url: string) => void) | undefined, tone: string): ReactNode[] {
  const nodes: ReactNode[] = []
  // Order: code, bold, italic, md link, bare URL
  const re =
    /(`[^`]+`)|(\*\*[^*]+?\*\*)|(__[^_]+?__)|(\*[^*\n]+?\*)|(_[^_\n]+?_)|(\[[^\]]+\]\([^)\s]+\))|(https?:\/\/[^\s<>)\]]+)/g
  let last = 0
  let m: RegExpExecArray | null
  let key = 0
  while ((m = re.exec(text))) {
    if (m.index > last) nodes.push(text.slice(last, m.index))
    const [full, code, bold1, bold2, ital1, ital2, mdLink, bare] = m
    if (code) {
      nodes.push(
        <code
          key={key++}
          className={
            tone === 'user'
              ? 'rounded-md bg-[var(--ink)]/12 px-1 py-0.5 font-mono text-[11px] text-[var(--ink)]'
              : 'rounded-md bg-[var(--bark)] px-1 py-0.5 font-mono text-[11px] text-[var(--flesh)]'
          }
        >
          {code.slice(1, -1)}
        </code>
      )
    } else if (bold1 || bold2) {
      const inner = (bold1 || bold2).slice(2, -2)
      nodes.push(
        <strong key={key++} className="font-semibold text-[inherit]">
          {inline(inner, onOpenUrl, tone)}
        </strong>
      )
    } else if (ital1 || ital2) {
      const inner = (ital1 || ital2).slice(1, -1)
      nodes.push(
        <em key={key++} className="italic opacity-95">
          {inline(inner, onOpenUrl, tone)}
        </em>
      )
    } else if (mdLink) {
      const match = mdLink.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
      if (match) {
        nodes.push(<Link key={key++} href={match[2]} label={match[1]} onOpenUrl={onOpenUrl} tone={tone} />)
      } else nodes.push(full)
    } else if (bare) {
      nodes.push(<Link key={key++} href={bare} label={shortenUrl(bare)} onOpenUrl={onOpenUrl} tone={tone} />)
    }
    last = m.index + full.length
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes.length ? nodes : [text]
}

function Link({
  href,
  label,
  onOpenUrl,
  tone
}: {
  href: string
  label: string
  onOpenUrl?: (url: string) => void
  tone: string
}) {
  const cls =
    tone === 'user'
      ? 'font-medium underline decoration-[var(--ink)]/30 underline-offset-2 hover:decoration-[var(--ink)]'
      : 'font-medium text-[var(--flesh)] underline decoration-[var(--flesh)]/35 underline-offset-2 hover:decoration-[var(--flesh)]'

  return (
    <a
      href={href}
      className={cls}
      title={href}
      onClick={(e) => {
        e.preventDefault()
        onOpenUrl?.(href)
      }}
    >
      {label}
    </a>
  )
}

function shortenUrl(url: string): string {
  try {
    const u = new URL(url)
    const path = u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '')
    const short = u.host + (path.length > 28 ? path.slice(0, 26) + '…' : path)
    return short
  } catch {
    return url.length > 40 ? url.slice(0, 38) + '…' : url
  }
}
