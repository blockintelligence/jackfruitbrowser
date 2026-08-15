import { useState } from 'react'
import type { CompanionProps } from './types'

const field =
  'mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bark)] px-2.5 py-2 text-[13px] text-[var(--text)] outline-none focus:border-[var(--flesh)]/50'

export function SettingsPanel({
  connection,
  settings,
  onConnect,
  onSaveSettings,
  onCopyMcp,
  extraMcpServers = [],
  onSaveMcpServers
}: Pick<CompanionProps, 'connection' | 'settings' | 'onConnect' | 'onSaveSettings' | 'onCopyMcp'> & {
  extraMcpServers?: Array<{ name: string; command: string; args: string[] }>
  onSaveMcpServers?: (servers: Array<{ name: string; command: string; args: string[] }>) => void
}) {
  const [draft, setDraft] = useState(settings)
  const [advanced, setAdvanced] = useState(false)
  const [ide, setIde] = useState(false)
  const [cmd, setCmd] = useState('')
  const [name, setName] = useState('gmail')
  const [args, setArgs] = useState('')

  return (
    <div className="space-y-3 overflow-y-auto p-3 text-[13px]">
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-3.5">
        <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Cursor</div>
        <p className="mt-1.5 text-[14px] font-medium text-[var(--text)]">
          {connection.loggedIn ? 'Signed in to Cursor' : connection.message}
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-[var(--muted)]">
          Jack uses your Cursor subscription. No extra API key.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onConnect}
            className="rounded-full bg-[var(--flesh)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--ink)]"
          >
            {connection.connected ? 'Reconnect' : 'Connect Cursor'}
          </button>
          <button
            type="button"
            onClick={() => setAdvanced((v) => !v)}
            className="text-[11px] text-[var(--muted)] underline-offset-2 hover:text-[var(--text)] hover:underline"
          >
            {advanced ? 'Hide advanced' : 'Advanced'}
          </button>
        </div>
        {advanced ? (
          <p className="mt-2 break-all font-mono text-[10px] text-[var(--muted)]">{connection.binary || 'agent'}</p>
        ) : null}
        {!connection.installed ? (
          <pre className="mt-2 overflow-x-auto rounded-xl bg-[var(--bark)] p-2 text-[11px] text-[var(--flesh)]">
            {connection.installUnix}
          </pre>
        ) : null}
      </section>

      <section className="rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-3.5">
        <button type="button" onClick={() => setIde((v) => !v)} className="w-full text-left">
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">For other IDEs</div>
          <p className="mt-1 text-[12px] text-[var(--muted)]">Paste MCP config into Cursor, VS Code, or Claude Desktop</p>
        </button>
        {ide ? (
          <>
            <pre className="mt-2 max-h-36 overflow-auto rounded-xl bg-[var(--bark)] p-2 text-[10px] text-[var(--text)]">
              {connection.mcpConfig || 'Open this panel to generate a token.'}
            </pre>
            <button
              type="button"
              onClick={onCopyMcp}
              className="mt-2 rounded-full bg-[var(--bark-3)] px-3 py-1.5 text-[12px] text-[var(--text)] ring-1 ring-[var(--line)]"
            >
              Copy config
            </button>
          </>
        ) : null}
      </section>

      <section className="rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-3.5">
        <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Brain</div>
        <label className="mt-2 block text-[12px] text-[var(--muted)]">Provider</label>
        <select
          value={draft.kind}
          onChange={(e) => setDraft({ ...draft, kind: e.target.value as typeof draft.kind })}
          className={field}
        >
          <option value="cursor-acp">Cursor ACP (subscription)</option>
          <option value="openai-compatible">OpenAI-compatible / Ollama</option>
        </select>
        {draft.kind === 'cursor-acp' ? (
          <p className="mt-2 text-[12px] leading-relaxed text-[var(--muted)]">
            Jack uses your Cursor subscription. Switch provider only if you want a local or OpenAI-compatible model.
          </p>
        ) : (
          <>
            <label className="mt-2 block text-[12px] text-[var(--muted)]">OpenAI base URL</label>
            <input
              value={draft.openaiBaseUrl}
              onChange={(e) => setDraft({ ...draft, openaiBaseUrl: e.target.value })}
              className={field}
            />
            <label className="mt-2 block text-[12px] text-[var(--muted)]">API key</label>
            <input
              value={draft.openaiApiKey}
              onChange={(e) => setDraft({ ...draft, openaiApiKey: e.target.value })}
              type="password"
              className={field}
            />
            <label className="mt-2 block text-[12px] text-[var(--muted)]">Model</label>
            <input
              value={draft.openaiModel}
              onChange={(e) => setDraft({ ...draft, openaiModel: e.target.value })}
              className={field}
            />
          </>
        )}
        <button
          type="button"
          onClick={() => onSaveSettings(draft)}
          className="mt-3 rounded-full bg-[var(--flesh)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--ink)]"
        >
          Save settings
        </button>
      </section>

      <section className="rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] p-3.5">
        <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">Extra MCP</div>
        <p className="mt-1 text-[12px] leading-relaxed text-[var(--muted)]">
          Add your own Gmail/Calendar MCP servers. Jackfruit does not run a first-party OAuth farm.
        </p>
        <div className="mt-2 space-y-1">
          {extraMcpServers.map((s) => (
            <div key={s.name} className="flex items-center justify-between gap-2 text-[12px]">
              <span className="truncate">
                {s.name} · {s.command}
              </span>
              <button
                type="button"
                className="text-[11px] text-[var(--muted)]"
                onClick={() => onSaveMcpServers?.(extraMcpServers.filter((x) => x.name !== s.name))}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className={`${field} mt-2`} />
        <input value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder="Command (npx, uvx…)" className={field} />
        <input value={args} onChange={(e) => setArgs(e.target.value)} placeholder="Args, space-separated" className={field} />
        <button
          type="button"
          className="mt-2 rounded-full bg-[var(--bark-3)] px-3 py-1.5 text-[12px] ring-1 ring-[var(--line)]"
          onClick={() => {
            if (!cmd.trim()) return
            onSaveMcpServers?.([
              ...extraMcpServers,
              { name: name.trim() || 'mcp', command: cmd.trim(), args: args.trim() ? args.trim().split(/\s+/) : [] }
            ])
            setCmd('')
            setArgs('')
          }}
        >
          Add MCP server
        </button>
      </section>
    </div>
  )
}
