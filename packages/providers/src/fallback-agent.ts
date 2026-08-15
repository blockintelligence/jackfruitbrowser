import type { BrowserBackend } from '@jackfruit/mcp-server'
import type { AcpEvent, CompanionMode } from '@jackfruit/acp-host'

interface ToolDef {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

const TOOLS: ToolDef[] = [
  {
    type: 'function',
    function: {
      name: 'browser_snapshot',
      description: 'Accessibility snapshot of the active tab',
      parameters: { type: 'object', properties: {} }
    }
  },
  {
    type: 'function',
    function: {
      name: 'browser_navigate',
      description: 'Go to a URL',
      parameters: {
        type: 'object',
        properties: { url: { type: 'string' } },
        required: ['url']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'browser_click',
      description: 'Click snapshot ref',
      parameters: {
        type: 'object',
        properties: { ref: { type: 'string' } },
        required: ['ref']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'browser_type',
      description: 'Type into snapshot ref',
      parameters: {
        type: 'object',
        properties: {
          ref: { type: 'string' },
          text: { type: 'string' },
          submit: { type: 'boolean' }
        },
        required: ['ref', 'text']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'browser_extract',
      description: 'Extract readable page text',
      parameters: {
        type: 'object',
        properties: { instruction: { type: 'string' } }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'browser_tabs',
      description: 'list or new tabs',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'new'] },
          url: { type: 'string' }
        }
      }
    }
  }
]

type ChatMsg = { role: string; content?: string | null; tool_calls?: ToolCall[]; tool_call_id?: string }

interface ToolCall {
  id: string
  type: string
  function: { name: string; arguments: string }
}

export async function runFallbackAgent(options: {
  backend: BrowserBackend
  baseUrl: string
  apiKey: string
  model: string
  mode: CompanionMode
  userText: string
  pageContext: string
  automationMode?: 'permissioned' | 'complete'
  emit: (e: AcpEvent) => void
  signal: AbortSignal
}): Promise<void> {
  const tools = options.mode === 'ask' ? undefined : TOOLS
  const auto = options.automationMode === 'complete' ? 'Complete' : 'Permissioned'
  const messages: ChatMsg[] = [
    {
      role: 'system',
      content:
        `You are the Jackfruit Browser companion. Use tools to operate the live tab when the mode is agent or plan. Automation: ${auto}. Never silent-send Connect/Message/InMail. Never type passwords or pay. Prefer extract + workspace CSV for research.`
    },
    {
      role: 'user',
      content: `Mode: ${options.mode}\n\nPage context:\n${options.pageContext}\n\nUser:\n${options.userText}`
    }
  ]

  const endpoint = options.baseUrl.replace(/\/$/, '') + '/chat/completions'

  for (let step = 0; step < 16; step++) {
    if (options.signal.aborted) throw new Error('cancelled')
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(options.apiKey ? { Authorization: `Bearer ${options.apiKey}` } : {})
      },
      body: JSON.stringify({
        model: options.model,
        messages,
        tools,
        stream: false
      }),
      signal: options.signal
    })
    if (!res.ok) {
      const err = await res.text()
      throw new Error(`LLM error ${res.status}: ${err}`)
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: ChatMsg; finish_reason?: string }>
    }
    const message = json.choices?.[0]?.message
    if (!message) throw new Error('Empty LLM response')

    if (message.content) {
      options.emit({ type: 'chunk', text: message.content })
    }

    const calls = message.tool_calls
    if (!calls?.length) {
      options.emit({ type: 'done', stopReason: 'end_turn' })
      return
    }

    messages.push(message)
    for (const call of calls) {
      options.emit({ type: 'tool', name: call.function.name, status: 'running' })
      const args = JSON.parse(call.function.arguments || '{}') as Record<string, unknown>
      let result = ''
      try {
        result = await execTool(options.backend, call.function.name, args)
      } catch (err) {
        result = err instanceof Error ? err.message : String(err)
      }
      options.emit({ type: 'tool', name: call.function.name, status: 'done', detail: result.slice(0, 500) })
      messages.push({ role: 'tool', tool_call_id: call.id, content: result })
    }
  }
  options.emit({ type: 'done', stopReason: 'max_steps' })
}

async function execTool(backend: BrowserBackend, name: string, args: Record<string, unknown>): Promise<string> {
  switch (name) {
    case 'browser_snapshot':
      return backend.snapshot()
    case 'browser_navigate':
      return backend.navigate(String(args.url))
    case 'browser_click':
      return backend.click(String(args.ref))
    case 'browser_type':
      return backend.type(String(args.ref), String(args.text), Boolean(args.submit))
    case 'browser_extract':
      return backend.extract(String(args.instruction || ''))
    case 'browser_tabs':
      if (args.action === 'new') return JSON.stringify(await backend.newTab(args.url ? String(args.url) : undefined))
      return JSON.stringify(await backend.listTabs())
    default:
      return `Unknown tool ${name}`
  }
}
