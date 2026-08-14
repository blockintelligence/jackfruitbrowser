import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { BrowserBackend } from './types.js'

function textResult(text: string) {
  return { content: [{ type: 'text' as const, text }] }
}

export function createJackfruitMcpServer(backend: BrowserBackend): McpServer {
  const server = new McpServer(
    { name: 'jackfruit-browser', version: '0.1.0' },
    { capabilities: { tools: {} } }
  )

  server.tool(
    'browser_tabs',
    'List, select, create, or close Jackfruit browser tabs. Operates the live desktop browser.',
    {
      action: z.enum(['list', 'select', 'new', 'close']).describe('Tab action'),
      id: z.string().optional().describe('Tab id for select/close'),
      url: z.string().optional().describe('Optional URL when creating a tab')
    },
    async ({ action, id, url }) => {
      if (action === 'list') return textResult(JSON.stringify(await backend.listTabs(), null, 2))
      if (action === 'new') return textResult(JSON.stringify(await backend.newTab(url), null, 2))
      if (!id) throw new Error('id is required')
      if (action === 'select') return textResult(JSON.stringify(await backend.selectTab(id), null, 2))
      return textResult(JSON.stringify(await backend.closeTab(id), null, 2))
    }
  )

  server.tool(
    'browser_navigate',
    'Navigate the active tab: load a URL, go back, or go forward.',
    {
      action: z.enum(['goto', 'back', 'forward']).default('goto'),
      url: z.string().optional()
    },
    async ({ action, url }) => {
      if (action === 'back') return textResult(await backend.back())
      if (action === 'forward') return textResult(await backend.forward())
      if (!url) throw new Error('url is required for goto')
      return textResult(await backend.navigate(url))
    }
  )

  server.tool(
    'browser_snapshot',
    'Accessibility snapshot of the active tab with [ref=eN] handles for click/type.',
    {},
    async () => textResult(await backend.snapshot())
  )

  server.tool(
    'browser_click',
    'Click an element from the latest snapshot by ref (e.g. e12).',
    { ref: z.string() },
    async ({ ref }) => textResult(await backend.click(ref))
  )

  server.tool(
    'browser_type',
    'Type text into an element from the latest snapshot.',
    {
      ref: z.string(),
      text: z.string(),
      submit: z.boolean().optional()
    },
    async ({ ref, text, submit }) => textResult(await backend.type(ref, text, submit))
  )

  server.tool(
    'browser_select',
    'Select an option in a <select> or combobox by ref.',
    { ref: z.string(), value: z.string() },
    async ({ ref, value }) => textResult(await backend.select(ref, value))
  )

  server.tool(
    'browser_scroll',
    'Scroll the page or an element into view.',
    {
      direction: z.enum(['up', 'down', 'left', 'right']).default('down'),
      amount: z.number().optional(),
      ref: z.string().optional()
    },
    async ({ direction, amount, ref }) => textResult(await backend.scroll(direction, amount, ref))
  )

  server.tool(
    'browser_hover',
    'Hover an element from the latest snapshot.',
    { ref: z.string() },
    async ({ ref }) => textResult(await backend.hover(ref))
  )

  server.tool(
    'browser_extract',
    'Extract readable text from the active page. Optionally pass an instruction describing what to pull.',
    { instruction: z.string().optional() },
    async ({ instruction }) => textResult(await backend.extract(instruction || 'Extract the main content'))
  )

  server.tool(
    'browser_screenshot',
    'PNG screenshot of the active tab (use sparingly; prefer browser_snapshot).',
    {},
    async () => {
      const shot = await backend.screenshot()
      return {
        content: [{ type: 'image' as const, data: shot.data, mimeType: shot.mimeType }]
      }
    }
  )

  server.tool(
    'browser_wait',
    'Wait for the page to load or for a timeout.',
    {
      kind: z.enum(['load', 'timeout']).default('load'),
      timeoutMs: z.number().optional()
    },
    async ({ kind, timeoutMs }) => textResult(await backend.waitFor(kind, timeoutMs))
  )

  server.tool(
    'skill_summarize',
    'Return the current page text so you can write a concise summary for the user.',
    {},
    async () =>
      textResult(
        `SKILL summarize\nWrite a short, accurate summary of this page.\n\n${await backend.extract('main content')}`
      )
  )

  server.tool(
    'skill_extract',
    'Return page text for structured extraction (tables, prices, names, links).',
    { schema: z.string().optional().describe('What to extract, e.g. "name, price, url"') },
    async ({ schema }) =>
      textResult(
        `SKILL extract\nExtract ${schema || 'key facts'} as structured JSON or a markdown table.\n\n${await backend.extract(schema || 'structured data')}`
      )
  )

  server.tool(
    'skill_translate',
    'Return page text so you can translate it.',
    { language: z.string().optional() },
    async ({ language }) =>
      textResult(
        `SKILL translate\nTranslate this page into ${language || 'English'}. Keep names and code unchanged.\n\n${await backend.extract('full readable text')}`
      )
  )

  server.tool(
    'skill_explain',
    'Return page text so you can explain it simply.',
    {},
    async () =>
      textResult(
        `SKILL explain\nExplain this page in plain language. Define jargon.\n\n${await backend.extract('main content')}`
      )
  )

  return server
}
