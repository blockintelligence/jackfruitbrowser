<p align="center">
  <img src="docs/assets/jackfruit-logo.png" alt="Jackfruit Browser" width="128" height="128" />
</p>

<h1 align="center">Jackfruit Browser</h1>

<p align="center">
  <strong>An agentic desktop browser</strong> - chat in the sidebar, act on the tabs you see,<br />
  powered by your existing <a href="https://cursor.com">Cursor</a> subscription.
</p>

<p align="center">
  <a href="#requirements">Requirements</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#features">Features</a> ·
  <a href="#repository-layout">Layout</a> ·
  <a href="#package">Package</a>
</p>

---

## Why Jackfruit?

Most “AI browsers” bolt a chat panel onto a remote agent. Jackfruit keeps **you** in control of a real Chromium shell while **Jack** (the companion) drives the *same live tabs* through CDP and MCP - with Cursor CLI ACP as the default brain.

| You get | Instead of |
| --- | --- |
| Your Cursor quota via `agent acp` | A separate SaaS chat bill |
| Actions on the tabs you already see | A headless ghost browser |
| Ask · Plan · Agent modes | One opaque “do stuff” mode |
| Local MCP for any IDE | Vendor lock-in to the sidebar |

---

## Requirements

- **Node.js 22+** and **pnpm**
- **[Cursor CLI](https://cursor.com/docs/cli/installation)** for the default brain (`agent login` shares quota with Cursor IDE)

<details>
<summary><strong>Install Cursor CLI</strong></summary>

**macOS / Linux**

```bash
curl https://cursor.com/install -fsS | bash
agent login
```

**Windows (PowerShell)**

```powershell
irm 'https://cursor.com/install?win32=true' | iex
agent login
```

</details>

---

## Quick start

```bash
pnpm install
pnpm dev
```

| Command | What it does |
| --- | --- |
| `pnpm dev` | Electron + Vite in development |
| `pnpm start` | Production build, then launch |
| `pnpm typecheck` | Typecheck the monorepo |

> Launch scripts clear `ELECTRON_RUN_AS_NODE` so Electron is not started in Node mode when you run them from Cursor’s terminal.

---

## How it works

```
┌──────────────────── Jackfruit Browser ────────────────────┐
│  Tabs (Chromium)          │  Jack sidebar                 │
│  · browse / click / type  │  · Ask / Plan / Agent         │
│  · Shields · history      │  · queue · images · skills    │
│                           │           │                   │
│              CDP ◄────────┴── MCP ────┤                   │
│                                       ▼                   │
│                         Cursor CLI  (agent acp)           │
│                         or OpenAI-compatible fallback     │
└───────────────────────────────────────────────────────────┘
```

1. **Sidebar chat** spawns `agent acp` and streams prompts over ACP. Tokens come from your Cursor account.
2. Jackfruit injects an **MCP stdio** server into that session so the agent can snapshot, click, and type on live tabs.
3. **Any IDE** can attach too: **Connect** → copy the MCP JSON into Cursor, VS Code, Claude Desktop, or Windsurf.
4. If Cursor CLI is missing, Jack falls back to an **OpenAI-compatible** endpoint (Ollama by default at `http://127.0.0.1:11434/v1`).

MCP listens on `127.0.0.1` only. The bearer token is rotated every launch.

---

## Features

- **Jack companion** - modes, models, skills, task progress, plan accept/reject, ask-questions cards
- **Message queue** - enqueue while busy; reorder, clear, or stop and continue - Cursor-familiar UX
- **Image attachments** - paste, drop, or attach; sent as ACP image content blocks when supported
- **Live tab groups** - Jack’s tabs stay grouped and visible while he works
- **Shields** - tracking protection with per-host controls
- **Chat history** - local conversations that survive tab closes
- **Privacy windows** - private and Tor-ready sessions

---

## Repository layout

```
apps/desktop          Electron shell - tabs, omnibox, companion, Shields
packages/actuator     CDP accessibility snapshot and actions
packages/mcp-server   MCP tools + HTTP / stdio transports
packages/acp-host     Cursor CLI detection and ACP client
packages/providers    Cursor ACP brain + OpenAI-compatible fallback
packages/companion-ui Jack sidebar UI
packages/memory       Local conversation store
```

---

## Package

```bash
pnpm pack                                          # current platform
pnpm --filter @jackfruit/desktop pack:mac
pnpm --filter @jackfruit/desktop pack:win
pnpm --filter @jackfruit/desktop pack:linux
```

| Platform | Artifacts |
| --- | --- |
| macOS | DMG / ZIP |
| Windows | NSIS installer |
| Linux | AppImage + deb |

---

## Brand

<p align="center">
  <img src="docs/assets/jackfruit-logo.svg" alt="Jackfruit mark" width="96" height="96" />
</p>

<p align="center">
  <em>Green spiked rind · golden yellow flesh</em> - geometric mark in<br />
  <code>apps/desktop/resources/branding/</code> and <code>docs/assets/</code>.
</p>

---

<p align="center">
  <sub>Built for people who already live in Cursor - and want that brain in a real browser.</sub>
</p>
