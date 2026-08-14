import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createRemoteBackend } from './remote-backend.js'
import { createJackfruitMcpServer } from './tools.js'

export async function startStdioMcpFromEnv(): Promise<void> {
  const url = process.env.JACKFRUIT_RPC_URL
  const token = process.env.JACKFRUIT_RPC_TOKEN
  if (!url || !token) {
    console.error('JACKFRUIT_RPC_URL and JACKFRUIT_RPC_TOKEN are required')
    process.exit(1)
  }
  const backend = createRemoteBackend(url, token)
  const server = createJackfruitMcpServer(backend)
  const transport = new StdioServerTransport()
  await server.connect(transport)
}
