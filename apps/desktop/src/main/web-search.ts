function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim()
}

export function parseSearchHtml(html: string, q: string): string[] {
  const results: string[] = []
  const re = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html)) && results.length < 8) {
    const href = m[1]
    const title = stripTags(m[2])
    if (href && title) results.push(`${results.length + 1}. ${title}\n   ${href}`)
  }
  if (!results.length) {
    const fallback = /uddg=([^&"]+)/g
    const titles = html.match(/result__a[\s\S]*?>([\s\S]*?)<\/a>/gi) || []
    let i = 0
    let u: RegExpExecArray | null
    while ((u = fallback.exec(html)) && i < 8) {
      results.push(`${i + 1}. ${stripTags(titles[i] || q)}\n   ${decodeURIComponent(u[1])}`)
      i++
    }
  }
  if (!results.length) {
    const generic = /<a[^>]+href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
    const skip = /duckduckgo|google\.com\/search|bing\.com\/search|javascript:/i
    while ((m = generic.exec(html)) && results.length < 8) {
      if (skip.test(m[1])) continue
      const title = stripTags(m[2])
      if (title.length < 8) continue
      results.push(`${results.length + 1}. ${title}\n   ${m[1]}`)
    }
  }
  return results
}

export async function webSearch(query: string): Promise<string> {
  const q = query.trim()
  if (!q) return 'Empty search query'
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'JackfruitBrowser/0.1 (local agent search)',
      Accept: 'text/html'
    }
  })
  if (!res.ok) throw new Error(`Search failed (${res.status})`)
  const html = await res.text()
  const results = parseSearchHtml(html, q)
  return results.length
    ? `Searched the web for “${q}”\n\n${results.join('\n\n')}`
    : `Searched the web for “${q}” - no parseable results. Try opening DuckDuckGo in a tab.`
}

export const SEARCH_DOM_SCRIPT = `(() => {
  const skip = /duckduckgo|google\\.com\\/search|bing\\.com\\/search|javascript:/i
  const links = [...document.querySelectorAll('a[href^="http"]')]
  const out = []
  for (const a of links) {
    const href = a.href || ''
    const title = (a.innerText || '').trim()
    if (!href || skip.test(href) || title.length < 8) continue
    out.push(title.slice(0, 160) + '\\n   ' + href)
    if (out.length >= 8) break
  }
  return out
})()`
