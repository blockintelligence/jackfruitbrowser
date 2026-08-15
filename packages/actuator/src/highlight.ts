import type { CdpDriver } from './types.js'

const FLESH = { r: 200, g: 224, b: 74 }

export async function highlightNode(driver: CdpDriver, backendNodeId: number, ms = 160): Promise<void> {
  await driver.send('Overlay.enable').catch(() => undefined)
  await driver.send('Overlay.highlightNode', {
    backendNodeId,
    highlightConfig: {
      showInfo: false,
      contentColor: { ...FLESH, a: 0.28 },
      paddingColor: { ...FLESH, a: 0.12 },
      outlineColor: { ...FLESH, a: 0.95 }
    }
  }).catch(() => undefined)
  await new Promise((r) => setTimeout(r, ms))
}

export async function hideHighlight(driver: CdpDriver): Promise<void> {
  await driver.send('Overlay.hideHighlight').catch(() => undefined)
}
