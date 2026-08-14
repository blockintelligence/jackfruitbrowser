import { randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { createJackfruitMcpServer } from './tools.js'
import type { BrowserBackend } from './types.js'
import { dispatchRpc, type RpcMethod } from './rpc.js'

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (c) => chunks.push(c as Buffer))
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      if (!raw) return resolve({})
      try {
        resolve(JSON.parse(raw))
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', reject)
  })
}

function send(res: ServerResponse, status: number, body: unknown, extra?: Record<string, string>): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    ...extra
  })
  res.end(JSON.stringify(body))
}

function unauthorized(res: ServerResponse): void {
  send(res, 401, { error: 'unauthorized' })
}

export async function startJackfruitHttpServer(options: {
  backend: BrowserBackend
  token: string
  host?: string
  port?: number
}): Promise<{ port: number; host: string; close: () => Promise<void> }> {
  const host = options.host ?? '127.0.0.1'
  const desiredPort = options.port ?? 18789
  const transports = new Map<string, StreamableHTTPServerTransport>()

  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${host}`)

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Session-Id',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS'
      })
      res.end()
      return
    }

    const auth = req.headers.authorization
    if (auth !== `Bearer ${options.token}`) {
      unauthorized(res)
      return
    }

    try {
      if (url.pathname === '/health') {
        send(res, 200, { ok: true, name: 'jackfruit-browser' })
        return
      }

      if (url.pathname === '/rpc' && req.method === 'POST') {
        const body = (await readJson(req)) as { method?: string; args?: unknown }
        if (!body.method) {
          send(res, 400, { error: 'method required' })
          return
        }
        const result = await dispatchRpc(options.backend, body.method as RpcMethod, body.args)
        send(res, 200, { result })
        return
      }

      if (url.pathname === '/mcp') {
        if (req.method === 'POST') {
          const sessionId = req.headers['mcp-session-id'] as string | undefined
          const body = await readJson(req)

          if (sessionId && transports.has(sessionId)) {
            const transport = transports.get(sessionId)!
            await transport.handleRequest(req, res, body)
            return
          }

          const transport = new StreamableHTTPServerTransport({
            sessionIdGenerator: () => randomUUID(),
            onsessioninitialized: (id) => {
              transports.set(id, transport)
            }
          })
          transport.onclose = () => {
            const id = transport.sessionId
            if (id) transports.delete(id)
          }
          const mcp = createJackfruitMcpServer(options.backend)
          await mcp.connect(transport)
          await transport.handleRequest(req, res, body)
          return
        }

        if (req.method === 'GET' || req.method === 'DELETE') {
          const sessionId = req.headers['mcp-session-id'] as string | undefined
          if (!sessionId || !transports.has(sessionId)) {
            send(res, 400, { error: 'invalid session' })
            return
          }
          await transports.get(sessionId)!.handleRequest(req, res)
          return
        }
      }

      send(res, 404, { error: 'not found' })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (!res.headersSent) send(res, 500, { error: message })
    }
  })

  const port = await new Promise<number>((resolve, reject) => {
    const listen = (p: number): void => {
      server.once('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE' && p === desiredPort) {
          server.listen(0, host)
          return
        }
        reject(err)
      })
      server.listen(p, host, () => {
        const addr = server.address()
        if (addr && typeof addr === 'object') resolve(addr.port)
        else reject(new Error('failed to bind'))
      })
    }
    listen(desiredPort)
  })

  return {
    port,
    host,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve())
      })
  }
}

export function mcpConfigSnippet(port: number, token: string): string {
  return JSON.stringify(
    {
      mcpServers: {
        jackfruit: {
          url: `http://127.0.0.1:${port}/mcp`,
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      }
    },
    null,
    2
  )
}
