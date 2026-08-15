import { isDestructiveName, isFileInputRole } from './destructive.js'
import { hideHighlight, highlightNode } from './highlight.js'
import { snapshot } from './snapshot.js'
import type { CdpDriver, ClickOptions, ScrollDirection, TypeOptions } from './types.js'

interface QuadResult {
  quads?: number[][]
}

async function resolveRef(driver: CdpDriver, ref: string) {
  const snap = await snapshot(driver)
  const node = snap.refs[ref]
  if (!node) {
    throw new Error(`Unknown ref "${ref}". Take a fresh browser_snapshot.`)
  }
  return node
}

async function getCenter(driver: CdpDriver, backendNodeId: number): Promise<{ x: number; y: number }> {
  await driver.send('DOM.scrollIntoViewIfNeeded', { backendNodeId }).catch(() => undefined)
  const quad = await driver.send<QuadResult>('DOM.getContentQuads', { backendNodeId })
  const q = quad.quads?.[0]
  if (!q || q.length < 8) {
    throw new Error('Element is not visible')
  }
  const xs = [q[0], q[2], q[4], q[6]]
  const ys = [q[1], q[3], q[5], q[7]]
  return {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2
  }
}

async function clickAt(
  driver: CdpDriver,
  x: number,
  y: number,
  button: 'left' | 'right' | 'middle' = 'left'
): Promise<void> {
  const btn = button === 'right' ? 'right' : button === 'middle' ? 'middle' : 'left'
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x,
    y,
    button: 'none'
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x,
    y,
    button: btn,
    clickCount: 1
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x,
    y,
    button: btn,
    clickCount: 1
  })
}

export async function click(
  driver: CdpDriver,
  ref: string,
  options: ClickOptions = {}
): Promise<{ message: string; destructive: boolean; fileInput: boolean }> {
  const node = await resolveRefWithRetry(driver, ref)
  const destructive = isDestructiveName(node.name, node.role)
  const fileInput = isFileInputRole(node.role, node.name)
  const { x, y } = await getCenter(driver, node.backendNodeId)
  if (options.highlight !== false) {
    await highlightNode(driver, node.backendNodeId)
  }
  await clickAt(driver, x, y, options.button)
  await hideHighlight(driver)
  return {
    message: `Clicked ${node.role} ${JSON.stringify(node.name)} (${ref})`,
    destructive,
    fileInput
  }
}

export async function hover(driver: CdpDriver, ref: string): Promise<string> {
  const node = await resolveRef(driver, ref)
  const { x, y } = await getCenter(driver, node.backendNodeId)
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' })
  return `Hovered ${node.role} ${JSON.stringify(node.name)} (${ref})`
}

export async function typeText(
  driver: CdpDriver,
  ref: string,
  text: string,
  options: TypeOptions = {}
): Promise<{ message: string; destructive: boolean }> {
  const node = await resolveRefWithRetry(driver, ref)
  const { x, y } = await getCenter(driver, node.backendNodeId)
  await highlightNode(driver, node.backendNodeId)
  await clickAt(driver, x, y)
  await hideHighlight(driver)

  await driver.executeJavaScript(
    `(() => { const el = document.activeElement; if (el && 'value' in el) { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); } })()`,
    true
  )

  if (options.slowly) {
    for (const ch of text) {
      await driver.send('Input.dispatchKeyEvent', { type: 'keyDown', text: ch })
      await driver.send('Input.dispatchKeyEvent', { type: 'keyUp', text: ch })
    }
  } else {
    await driver.send('Input.insertText', { text })
  }

  if (options.submit) {
    await driver.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13
    })
    await driver.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13
    })
  }

  return {
    message: `Typed into ${node.role} ${JSON.stringify(node.name)} (${ref})${options.submit ? ' and submitted' : ''}`,
    destructive: options.submit === true && isDestructiveName(node.name, node.role)
  }
}

export async function selectOption(driver: CdpDriver, ref: string, value: string): Promise<string> {
  const node = await resolveRef(driver, ref)
  await driver.send('DOM.focus', { backendNodeId: node.backendNodeId }).catch(() => undefined)
  const ok = await driver.executeJavaScript<boolean>(
    `(() => {
      const el = document.activeElement;
      if (!el) return false;
      const v = ${JSON.stringify(value)};
      if (el.tagName === 'SELECT') {
        el.value = v;
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }
      return false;
    })()`,
    true
  )
  if (!ok) {
    await typeText(driver, ref, value)
  }
  return `Selected ${JSON.stringify(value)} on ${ref}`
}

export async function scroll(
  driver: CdpDriver,
  direction: ScrollDirection,
  amount = 400,
  ref?: string
): Promise<string> {
  if (ref) {
    const node = await resolveRef(driver, ref)
    await driver.send('DOM.scrollIntoViewIfNeeded', { backendNodeId: node.backendNodeId })
    return `Scrolled ${ref} into view`
  }
  const deltaY = direction === 'down' ? amount : direction === 'up' ? -amount : 0
  const deltaX = direction === 'right' ? amount : direction === 'left' ? -amount : 0
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel',
    x: 200,
    y: 200,
    deltaX,
    deltaY
  })
  return `Scrolled ${direction}`
}

async function resolveRefWithRetry(driver: CdpDriver, ref: string) {
  try {
    return await resolveRef(driver, ref)
  } catch (err) {
    await scroll(driver, 'down', 480).catch(() => undefined)
    await new Promise((r) => setTimeout(r, 280))
    try {
      return await resolveRef(driver, ref)
    } catch {
      throw err
    }
  }
}

export async function waitForLoad(driver: CdpDriver, timeoutMs = 15_000): Promise<string> {
  await driver.waitForLoad(timeoutMs)
  return `Load complete: ${driver.getURL()}`
}
