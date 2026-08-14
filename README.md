# Jackfruit Browser

A cross-platform agentic desktop browser. Chat lives in the companion sidebar. The brain is your existing **Cursor subscription** via the official Cursor CLI ACP (`agent acp`). Browser actions run on the **same tabs you see**.

## Requirements

- Node.js 22+
- pnpm
- [Cursor CLI](https://cursor.com/docs/cli/installation) for the default brain (`agent login` uses the same quota as the Cursor IDE)

macOS / Linux:

```bash
curl https://cursor.com/install -fsS | bash
agent login
```

Windows (PowerShell):

```powershell
irm 'https://cursor.com/install?win32=true' | iex
agent login
```

## Develop

From a normal terminal (not required inside Cursor):

```bash
pnpm install
pnpm dev
```

`pnpm start` runs the production build. Launch scripts clear `ELECTRON_RUN_AS_NODE` so Electron is not started in Node mode when you run them from Cursor.

## Package

```bash
pnpm pack                 # current platform
pnpm --filter @jackfruit/desktop pack:mac
pnpm --filter @jackfruit/desktop pack:win
pnpm --filter @jackfruit/desktop pack:linux
```

Outputs: macOS dmg/zip, Windows NSIS, Linux AppImage + deb.

## How it connects

1. **Sidebar chat** spawns `agent acp` and streams prompts over ACP. Tokens come from your Cursor account.
2. Jackfruit injects an MCP stdio server into that ACP session so the agent can click, type, and snapshot live tabs.
3. **Any IDE** can also attach: Settings → Connect → copy the MCP JSON into Cursor, VS Code, Claude Desktop, or Windsurf.
4. If Cursor CLI is missing, the sidebar falls back to an OpenAI-compatible endpoint (Ollama by default at `http://127.0.0.1:11434/v1`).

MCP listens on `127.0.0.1` only. The bearer token is rotated every launch.

## Layout

- `apps/desktop` — Electron shell (tabs, omnibox, companion)
- `packages/actuator` — CDP accessibility snapshot and actions
- `packages/mcp-server` — MCP tools + HTTP/stdio transports
- `packages/acp-host` — Cursor CLI detection and ACP client
- `packages/providers` — Cursor ACP brain + Ollama/OpenAI fallback
- `packages/companion-ui` — sidebar UI
- `packages/memory` — local conversation store
