import type { CdpDriver } from './types.js'

export async function waitForIdle(driver: CdpDriver, timeoutMs = 8_000): Promise<string> {
  await driver.waitForLoad(Math.min(timeoutMs, 15_000)).catch(() => undefined)
  const ok = await driver.executeJavaScript<string>(
    `(() => new Promise((resolve) => {
      const timeout = ${Math.max(400, timeoutMs)};
      const start = Date.now();
      const settle = 420;
      let last = Date.now();
      const bump = () => { last = Date.now(); };
      const obs = typeof PerformanceObserver !== 'undefined'
        ? new PerformanceObserver(bump)
        : null;
      try { obs?.observe({ entryTypes: ['resource', 'measure'] }); } catch (_) { /* ignore */ }
      const tick = () => {
        const now = Date.now();
        if (document.readyState === 'complete' && now - last >= settle) {
          obs?.disconnect();
          resolve('idle');
          return;
        }
        if (now - start >= timeout) {
          obs?.disconnect();
          resolve('timeout');
          return;
        }
        setTimeout(tick, 80);
      };
      if (document.readyState === 'complete') last = Date.now();
      else window.addEventListener('load', bump, { once: true });
      tick();
    }))()`,
    true
  )
  return ok === 'idle'
    ? `Page idle: ${driver.getURL()}`
    : `Waited ${timeoutMs}ms (still settling): ${driver.getURL()}`
}

export async function waitForSelector(
  driver: CdpDriver,
  selector: string,
  timeoutMs = 8_000
): Promise<string> {
  const found = await driver.executeJavaScript<boolean>(
    `(() => new Promise((resolve) => {
      const sel = ${JSON.stringify(selector)};
      const timeout = ${Math.max(200, timeoutMs)};
      const start = Date.now();
      const tick = () => {
        if (document.querySelector(sel)) { resolve(true); return; }
        if (Date.now() - start >= timeout) { resolve(false); return; }
        setTimeout(tick, 120);
      };
      tick();
    }))()`,
    true
  )
  return found
    ? `Selector found: ${selector}`
    : `Timed out waiting for ${selector}`
}

export function jitterDelay(minMs = 200, maxMs = 800): Promise<void> {
  const span = Math.max(0, maxMs - minMs)
  const ms = minMs + Math.floor(Math.random() * (span + 1))
  return new Promise((r) => setTimeout(r, ms))
}
