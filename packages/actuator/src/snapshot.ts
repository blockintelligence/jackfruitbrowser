import type { CdpDriver, SnapshotNode, SnapshotResult } from './types.js'

interface AxNode {
  nodeId: string
  parentId?: string
  backendDOMNodeId?: number
  ignored?: boolean
  role?: { value?: string }
  name?: { value?: string }
  childIds?: string[]
  properties?: Array<{ name?: string; value?: { value?: unknown } }>
}

const INTERACTIVE = new Set([
  'button',
  'link',
  'textbox',
  'searchbox',
  'combobox',
  'checkbox',
  'radio',
  'slider',
  'spinbutton',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'tab',
  'switch',
  'option',
  'treeitem',
  'listbox'
])

export async function snapshot(driver: CdpDriver): Promise<SnapshotResult> {
  await driver.send('Accessibility.enable').catch(() => undefined)
  await driver.send('DOM.enable').catch(() => undefined)

  const result = await driver.send<{ nodes: AxNode[] }>('Accessibility.getFullAXTree')
  const nodes = result.nodes ?? []
  const byId = new Map(nodes.map((n) => [n.nodeId, n]))

  const refs: Record<string, SnapshotNode> = {}
  let next = 1

  const assignRef = (node: AxNode): string | undefined => {
    if (!node.backendDOMNodeId) return undefined
    const role = node.role?.value ?? 'generic'
    const name = (node.name?.value ?? '').trim()
    const interactive = INTERACTIVE.has(role)
    if (!interactive && !name) return undefined
    if (node.ignored && !interactive) return undefined
    const ref = `e${next++}`
    refs[ref] = { ref, role, name, backendNodeId: node.backendDOMNodeId, interactive }
    return ref
  }

  const root = nodes.find((n) => !n.parentId) ?? nodes[0]
  const lines: string[] = []

  const walk = (node: AxNode | undefined, depth: number): void => {
    if (!node) return
    const role = node.role?.value ?? 'generic'
    const name = (node.name?.value ?? '').trim()
    const ref = assignRef(node)
    const skip =
      node.ignored ||
      (role === 'generic' && !name && !ref) ||
      role === 'InlineTextBox' ||
      role === 'LineBreak'

    if (!skip) {
      const label = name ? ` ${JSON.stringify(name)}` : ''
      const refLabel = ref ? ` [ref=${ref}]` : ''
      lines.push(`${'  '.repeat(depth)}${role}${label}${refLabel}`)
    }

    for (const childId of node.childIds ?? []) {
      walk(byId.get(childId), skip ? depth : depth + 1)
    }
  }

  walk(root, 0)

  let tree = lines.join('\n')
  if (tree.length > 32_000) {
    tree = `${tree.slice(0, 32_000)}\n… truncated`
  }

  return {
    url: driver.getURL(),
    title: driver.getTitle(),
    tree: tree || '(empty page)',
    refs
  }
}

export function formatSnapshot(result: SnapshotResult): string {
  return `URL: ${result.url}\nTitle: ${result.title}\n\n${result.tree}`
}
