import type { HistoryItem } from './types'

export function HistoryList({
  items,
  activeId,
  onOpen,
  onNew,
  onDelete
}: {
  items: HistoryItem[]
  activeId?: string
  onOpen: (id: string) => void
  onNew: () => void
  onDelete: (id: string) => void
}) {
  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2.5">
        <div className="text-[12px] font-semibold text-[var(--text)]">Chats</div>
        <button
          type="button"
          onClick={onNew}
          className="rounded-full bg-[var(--flesh)] px-3 py-1 text-[11px] font-semibold text-[var(--ink)]"
        >
          New chat
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-3">
        {!items.length ? (
          <p className="px-2 py-8 text-center text-[12px] text-[var(--muted)]">
            Conversations you have with Jack are saved on this device.
          </p>
        ) : (
          <div className="space-y-1">
            {items.map((item) => (
              <div
                key={item.id}
                className={`group flex items-start gap-1 rounded-xl px-2.5 py-2 ${
                  item.id === activeId ? 'bg-[var(--bark-3)]' : 'hover:bg-[var(--bark-2)]'
                }`}
              >
                <button type="button" onClick={() => onOpen(item.id)} className="min-w-0 flex-1 text-left">
                  <div className="truncate text-[13px] font-medium text-[var(--text)]">{item.title || 'Untitled'}</div>
                  <div className="mt-0.5 truncate text-[10px] text-[var(--muted)]">
                    {formatWhen(item.updatedAt)}
                    {item.preview ? ` · ${item.preview}` : ''}
                  </div>
                </button>
                <button
                  type="button"
                  aria-label="Delete chat"
                  onClick={() => onDelete(item.id)}
                  className="rounded-md px-1.5 py-0.5 text-[11px] text-[var(--muted)] opacity-0 hover:text-[var(--text)] group-hover:opacity-100"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function formatWhen(ts: number): string {
  const d = new Date(ts)
  const now = new Date()
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' })
}
