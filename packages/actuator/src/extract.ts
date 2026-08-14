import type { CdpDriver } from './types.js'

export async function extractPageText(driver: CdpDriver, instruction?: string): Promise<string> {
  const text = await driver.executeJavaScript<string>(`(() => {
    const article = document.querySelector('article, main, [role="main"]');
    const root = article || document.body;
    const clone = root.cloneNode(true);
    clone.querySelectorAll('script, style, noscript, nav, footer, iframe').forEach((n) => n.remove());
    return (clone.innerText || '').replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 24000);
  })()`)

  const header = `URL: ${driver.getURL()}\nTitle: ${driver.getTitle()}`
  if (instruction) {
    return `${header}\nInstruction: ${instruction}\n\n${text}`
  }
  return `${header}\n\n${text}`
}

export async function screenshotPngBase64(driver: CdpDriver): Promise<{ mimeType: string; data: string }> {
  const buf = await driver.capturePng()
  return { mimeType: 'image/png', data: buf.toString('base64') }
}
