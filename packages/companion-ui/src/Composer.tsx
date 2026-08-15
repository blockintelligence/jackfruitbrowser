import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode
} from 'react'
import type { AutomationMode, CompanionMode, QueueItem, SendPayload } from './types'

export interface SkillItem {
  id: string
  name: string
  prompt: string
}

export const CURSOR_MODELS = [
  { id: 'auto', label: 'Auto' },
  { id: 'composer-1.5', label: 'Composer 1.5' },
  { id: 'composer-1', label: 'Composer' },
  { id: 'claude-4-sonnet', label: 'Claude 4 Sonnet' },
  { id: 'claude-4-opus', label: 'Claude 4 Opus' },
  { id: 'claude-4.1-opus', label: 'Claude 4.1 Opus' },
  { id: 'gpt-5', label: 'GPT-5' },
  { id: 'gpt-5-mini', label: 'GPT-5 Mini' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
  { id: 'o3', label: 'o3' },
  { id: 'o4-mini', label: 'o4-mini' }
] as const

const MODES: Array<{ id: CompanionMode; label: string; tip: string }> = [
  { id: 'ask', label: 'Ask', tip: 'Answers only - no browser actions' },
  { id: 'plan', label: 'Plan', tip: 'Propose steps, then confirm' },
  { id: 'agent', label: 'Agent', tip: 'Drive the browser for you' }
]

const AUTO_MODES: Array<{ id: AutomationMode; label: string; tip: string }> = [
  { id: 'permissioned', label: 'Permissioned', tip: 'Ask before risky clicks, sends, and payments' },
  { id: 'complete', label: 'Complete', tip: 'Drive the tab; still never silent-send or pay' }
]

type DraftAttachment = {
  id: string
  name: string
  mimeType: string
  dataUrl: string
}

const MAX_IMAGES = 6
const MAX_BYTES = 4 * 1024 * 1024

async function fileToDraft(file: File): Promise<DraftAttachment | null> {
  if (!file.type.startsWith('image/')) return null
  if (file.size > MAX_BYTES) return null
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
  if (!dataUrl.startsWith('data:')) return null
  return {
    id: crypto.randomUUID(),
    name: file.name || 'image',
    mimeType: file.type || 'image/png',
    dataUrl
  }
}

export function Composer({
  mode,
  model,
  busy,
  skills,
  queue = [],
  draftText,
  automationMode = 'permissioned',
  onDraftConsumed,
  onSend,
  onCancel,
  onMode,
  onModel,
  onAutomationMode,
  onRunSkill,
  onSaveSkill,
  onDeleteSkill,
  onQueueClear,
  onQueueRemove,
  onQueueMove
}: {
  mode: CompanionMode
  model: string
  busy: boolean
  skills: SkillItem[]
  queue?: QueueItem[]
  draftText?: string | null
  automationMode?: AutomationMode
  onDraftConsumed?: () => void
  onSend: (payload: SendPayload) => void
  onCancel: () => void
  onMode: (mode: CompanionMode) => void
  onModel: (model: string) => void
  onAutomationMode?: (mode: AutomationMode) => void
  onRunSkill: (skill: SkillItem) => void
  onSaveSkill: (skill: SkillItem) => void
  onDeleteSkill: (id: string) => void
  onQueueClear?: () => void
  onQueueRemove?: (id: string) => void
  onQueueMove?: (id: string, direction: 'up' | 'down') => void
}) {
  const [value, setValue] = useState('')
  const [attachments, setAttachments] = useState<DraftAttachment[]>([])
  const [modeOpen, setModeOpen] = useState(false)
  const [modelOpen, setModelOpen] = useState(false)
  const [skillsOpen, setSkillsOpen] = useState(false)
  const [autoOpen, setAutoOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [draftPrompt, setDraftPrompt] = useState('')
  const [dragging, setDragging] = useState(false)
  const [listening, setListening] = useState(false)
  const [voiceNote, setVoiceNote] = useState('')
  const recRef = useRef<{ stop: () => void } | null>(null)
  const root = useRef<HTMLFormElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const close = (e: MouseEvent): void => {
      if (!root.current?.contains(e.target as Node)) {
        setModeOpen(false)
        setModelOpen(false)
        setSkillsOpen(false)
        setAutoOpen(false)
        setAdding(false)
      }
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [])

  useEffect(() => {
    if (draftText == null) return
    setValue(draftText)
    onDraftConsumed?.()
    requestAnimationFrame(() => taRef.current?.focus())
  }, [draftText, onDraftConsumed])

  const addFiles = async (files: FileList | File[]): Promise<void> => {
    const list = Array.from(files)
    const next: DraftAttachment[] = []
    for (const f of list) {
      if (attachments.length + next.length >= MAX_IMAGES) break
      const draft = await fileToDraft(f)
      if (draft) next.push(draft)
    }
    if (next.length) setAttachments((prev) => [...prev, ...next].slice(0, MAX_IMAGES))
  }

  const submit = (e?: FormEvent): void => {
    e?.preventDefault()
    const text = value.trim()
    if (!text && !attachments.length) return
    onSend({
      text,
      automationMode: mode === 'agent' ? automationMode : undefined,
      attachments: attachments.map((a) => ({
        mimeType: a.mimeType,
        name: a.name,
        dataUrl: a.dataUrl
      }))
    })
    setValue('')
    setAttachments([])
  }

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submit()
    }
  }

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>): void => {
    const items = e.clipboardData?.items
    if (!items) return
    const files: File[] = []
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const f = item.getAsFile()
        if (f) files.push(f)
      }
    }
    if (files.length) {
      e.preventDefault()
      void addFiles(files)
    }
  }

  const onDrop = (e: DragEvent): void => {
    e.preventDefault()
    setDragging(false)
    if (e.dataTransfer?.files?.length) void addFiles(e.dataTransfer.files)
  }

  const modeMeta = MODES.find((m) => m.id === mode) || MODES[0]
  const modelMeta = CURSOR_MODELS.find((m) => m.id === model) || CURSOR_MODELS[0]
  const canSend = Boolean(value.trim() || attachments.length)

  return (
    <form
      ref={root}
      onSubmit={submit}
      className="relative shrink-0 border-t border-[var(--line)] bg-[var(--bark)] px-3 pb-3 pt-2.5"
      onDragEnter={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      {queue.length ? (
        <div className="mb-2 rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] px-2.5 py-2">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
              Queue · {queue.length}
            </div>
            {onQueueClear ? (
              <button
                type="button"
                onClick={onQueueClear}
                className="text-[10px] font-medium text-[var(--muted)] hover:text-[var(--text)]"
              >
                Clear
              </button>
            ) : null}
          </div>
          <ul className="space-y-1">
            {queue.map((q) => (
              <li
                key={q.id}
                className="flex items-center gap-1 rounded-xl bg-[var(--bark)]/60 px-2 py-1.5 ring-1 ring-[var(--line)]"
              >
                <span className="w-4 shrink-0 text-center text-[10px] text-[var(--muted)]">{q.position}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px] text-[var(--text)]">{q.text || 'Queued message'}</div>
                  {q.attachmentCount ? (
                    <div className="text-[9px] text-[var(--muted)]">
                      {q.attachmentCount} image{q.attachmentCount > 1 ? 's' : ''}
                    </div>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    title="Move up"
                    disabled={q.position <= 1}
                    onClick={() => onQueueMove?.(q.id, 'up')}
                    className="rounded px-1 text-[10px] text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-30"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    title="Move down"
                    disabled={q.position >= queue.length}
                    onClick={() => onQueueMove?.(q.id, 'down')}
                    className="rounded px-1 text-[10px] text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-30"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    title="Remove"
                    onClick={() => onQueueRemove?.(q.id)}
                    className="rounded px-1 text-[12px] text-[var(--muted)] hover:text-[var(--text)]"
                  >
                    ×
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <MenuButton
          open={modeOpen}
          label={modeMeta.label}
          title={modeMeta.tip}
          onToggle={() => {
            setModeOpen((v) => !v)
            setModelOpen(false)
            setSkillsOpen(false)
            setAutoOpen(false)
          }}
        />
        {mode === 'agent' ? (
          <MenuButton
            open={autoOpen}
            label={automationMode === 'complete' ? 'Complete' : 'Permissioned'}
            title="Automation mode for this run"
            onToggle={() => {
              setAutoOpen((v) => !v)
              setModeOpen(false)
              setModelOpen(false)
              setSkillsOpen(false)
            }}
          />
        ) : null}
        <MenuButton
          open={modelOpen}
          label={modelMeta.label}
          title="Model"
          onToggle={() => {
            setModelOpen((v) => !v)
            setModeOpen(false)
            setSkillsOpen(false)
            setAutoOpen(false)
          }}
        />
        <MenuButton
          open={skillsOpen}
          label="Skills"
          title="Saved prompts"
          onToggle={() => {
            setSkillsOpen((v) => !v)
            setModeOpen(false)
            setModelOpen(false)
            setAutoOpen(false)
            setAdding(false)
          }}
        />
      </div>

      {modeOpen ? (
        <Dropdown>
          {MODES.map((m) => (
            <DropdownItem
              key={m.id}
              active={mode === m.id}
              label={m.label}
              hint={m.tip}
              onClick={() => {
                onMode(m.id)
                setModeOpen(false)
              }}
            />
          ))}
        </Dropdown>
      ) : null}

      {autoOpen && mode === 'agent' ? (
        <Dropdown>
          {AUTO_MODES.map((m) => (
            <DropdownItem
              key={m.id}
              active={automationMode === m.id}
              label={m.label}
              hint={m.tip}
              onClick={() => {
                onAutomationMode?.(m.id)
                setAutoOpen(false)
              }}
            />
          ))}
        </Dropdown>
      ) : null}

      {modelOpen ? (
        <Dropdown>
          {CURSOR_MODELS.map((m) => (
            <DropdownItem
              key={m.id}
              active={model === m.id}
              label={m.label}
              hint={m.id === 'auto' ? 'Let Cursor choose' : m.id}
              onClick={() => {
                onModel(m.id)
                setModelOpen(false)
              }}
            />
          ))}
        </Dropdown>
      ) : null}

      {skillsOpen ? (
        <Dropdown wide>
          {!adding ? (
            <>
              <div className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                Run a skill
              </div>
              {skills.length ? (
                skills.map((s) => (
                  <div key={s.id} className="flex items-stretch gap-1 px-1">
                    <button
                      type="button"
                      onClick={() => {
                        onRunSkill(s)
                        setSkillsOpen(false)
                      }}
                      className="min-w-0 flex-1 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--bark-3)]"
                    >
                      <div className="truncate text-[12px] font-medium text-[var(--text)]">{s.name}</div>
                      <div className="mt-0.5 line-clamp-2 text-[10px] text-[var(--muted)]">{s.prompt}</div>
                    </button>
                    <button
                      type="button"
                      title="Delete skill"
                      onClick={() => onDeleteSkill(s.id)}
                      className="shrink-0 px-2 text-[12px] text-[var(--muted)] hover:text-[var(--text)]"
                    >
                      ×
                    </button>
                  </div>
                ))
              ) : (
                <p className="px-3 py-2 text-[12px] text-[var(--muted)]">No skills yet. Add one below.</p>
              )}
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="mx-1 mb-1 mt-1 w-[calc(100%-8px)] rounded-xl bg-[var(--flesh)]/15 px-3 py-2 text-left text-[12px] font-semibold text-[var(--flesh)] ring-1 ring-[var(--flesh)]/30"
              >
                + Add skill
              </button>
            </>
          ) : (
            <div className="space-y-2 p-2.5">
              <div className="text-[11px] font-semibold text-[var(--text)]">New skill</div>
              <input
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="Name"
                className="w-full rounded-xl border border-[var(--line)] bg-[var(--bark)] px-2.5 py-2 text-[12px] text-[var(--text)] outline-none focus:border-[var(--flesh)]/50"
              />
              <textarea
                value={draftPrompt}
                onChange={(e) => setDraftPrompt(e.target.value)}
                placeholder="Prompt Jack will run…"
                rows={3}
                className="w-full resize-none rounded-xl border border-[var(--line)] bg-[var(--bark)] px-2.5 py-2 text-[12px] text-[var(--text)] outline-none focus:border-[var(--flesh)]/50"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAdding(false)
                    setDraftName('')
                    setDraftPrompt('')
                  }}
                  className="rounded-full px-3 py-1.5 text-[11px] text-[var(--muted)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!draftName.trim() || !draftPrompt.trim()}
                  onClick={() => {
                    onSaveSkill({
                      id: crypto.randomUUID(),
                      name: draftName.trim(),
                      prompt: draftPrompt.trim()
                    })
                    setDraftName('')
                    setDraftPrompt('')
                    setAdding(false)
                  }}
                  className="rounded-full bg-[var(--flesh)] px-3 py-1.5 text-[11px] font-semibold text-[var(--ink)] disabled:opacity-40"
                >
                  Save
                </button>
              </div>
            </div>
          )}
        </Dropdown>
      ) : null}

      <div
        className={`rounded-[18px] bg-[var(--bark-2)] ring-1 transition ${
          dragging ? 'ring-[var(--flesh)]' : 'ring-[var(--line)] focus-within:ring-[var(--flesh)]/50'
        }`}
      >
        {attachments.length ? (
          <div className="flex flex-wrap gap-1.5 px-3 pt-3">
            {attachments.map((a) => (
              <div key={a.id} className="group relative h-14 w-14 overflow-hidden rounded-xl ring-1 ring-[var(--line)]">
                <img src={a.dataUrl} alt={a.name} className="h-full w-full object-cover" />
                <button
                  type="button"
                  title="Remove"
                  onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                  className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--bark)]/90 text-[10px] text-[var(--text)] opacity-0 group-hover:opacity-100"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        ) : null}
        <textarea
          ref={taRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKey}
          onPaste={onPaste}
          placeholder={
            busy
              ? 'Add to queue… (Enter)'
              : mode === 'agent'
                ? 'Tell Jack what to do on this page…'
                : mode === 'plan'
                  ? 'Describe a goal to plan…'
                  : 'Ask Jack about this page…'
          }
          rows={2}
          className="w-full resize-none bg-transparent px-3.5 pt-3 text-[13px] leading-relaxed text-[var(--text)] outline-none placeholder:text-[var(--muted)]"
        />
        <div className="flex items-center justify-between gap-1.5 px-2 pb-2">
          <div className="flex items-center gap-1">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                if (e.target.files?.length) void addFiles(e.target.files)
                e.target.value = ''
              }}
            />
            <button
              type="button"
              title="Attach image"
              onClick={() => fileRef.current?.click()}
              className="rounded-full px-2.5 py-1.5 text-[12px] text-[var(--muted)] ring-1 ring-[var(--line)] hover:text-[var(--text)]"
            >
              ＋ Image
            </button>
            <button
              type="button"
              title={listening ? 'Stop listening' : 'Voice input'}
              onClick={() => {
                const w = window as unknown as {
                  SpeechRecognition?: new () => {
                    continuous: boolean
                    interimResults: boolean
                    start: () => void
                    stop: () => void
                    onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null
                    onend: (() => void) | null
                    onerror: (() => void) | null
                  }
                  webkitSpeechRecognition?: new () => {
                    continuous: boolean
                    interimResults: boolean
                    start: () => void
                    stop: () => void
                    onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null
                    onend: (() => void) | null
                    onerror: (() => void) | null
                  }
                }
                const SR = w.SpeechRecognition || w.webkitSpeechRecognition
                if (!SR) {
                  setVoiceNote('Voice needs Web Speech on this device.')
                  return
                }
                if (listening) {
                  recRef.current?.stop()
                  setListening(false)
                  return
                }
                const rec = new SR()
                rec.continuous = false
                rec.interimResults = true
                rec.onresult = (ev) => {
                  const text = Array.from(ev.results)
                    .map((r) => r[0].transcript)
                    .join(' ')
                  setValue((v) => (v ? `${v} ${text}` : text).trim())
                }
                rec.onend = () => setListening(false)
                rec.onerror = () => {
                  setListening(false)
                  setVoiceNote('Mic unavailable')
                }
                recRef.current = rec
                rec.start()
                setListening(true)
                setVoiceNote('')
              }}
              className={`rounded-full px-2.5 py-1.5 text-[12px] ring-1 ${
                listening
                  ? 'text-[var(--ink)] bg-[var(--flesh)] ring-[var(--flesh)]'
                  : 'text-[var(--muted)] ring-[var(--line)] hover:text-[var(--text)]'
              }`}
            >
              {listening ? 'Listening…' : 'Mic'}
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            {busy ? (
              <button
                type="button"
                onClick={onCancel}
                className="shrink-0 rounded-full bg-[var(--bark-3)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--text)]"
              >
                Stop
              </button>
            ) : null}
            <button
              type="submit"
              disabled={!canSend}
              className="shrink-0 rounded-full bg-[var(--flesh)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--ink)] disabled:opacity-40"
            >
              {busy ? 'Queue' : 'Send'}
            </button>
          </div>
        </div>
      </div>
      {voiceNote ? <p className="px-1 text-[10px] text-[var(--muted)]">{voiceNote}</p> : null}
      {dragging ? (
        <div className="pointer-events-none absolute inset-x-3 bottom-3 top-auto flex h-24 items-center justify-center rounded-[18px] border border-dashed border-[var(--flesh)]/60 bg-[var(--bark)]/80 text-[12px] font-medium text-[var(--flesh)]">
          Drop images to attach
        </div>
      ) : null}
    </form>
  )
}

function MenuButton({
  label,
  title,
  open,
  onToggle
}: {
  label: string
  title: string
  open: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onToggle}
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 transition ${
        open
          ? 'bg-[var(--bark-3)] text-[var(--text)] ring-[var(--flesh)]/40'
          : 'bg-[var(--bark-2)] text-[var(--muted)] ring-[var(--line)] hover:text-[var(--text)]'
      }`}
    >
      {label}
      <span className="text-[9px] opacity-70">▾</span>
    </button>
  )
}

function Dropdown({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div
      className={`absolute bottom-[calc(100%-4px)] left-3 z-30 max-h-64 overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--bark-2)] py-1.5 shadow-xl shadow-black/40 ${
        wide ? 'w-[min(320px,calc(100%-24px))]' : 'w-[min(260px,calc(100%-24px))]'
      }`}
    >
      {children}
    </div>
  )
}

function DropdownItem({
  label,
  hint,
  active,
  onClick
}: {
  label: string
  hint?: string
  active?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full flex-col px-3 py-2 text-left hover:bg-[var(--bark-3)] ${
        active ? 'bg-[var(--bark-3)]' : ''
      }`}
    >
      <span className={`text-[12px] ${active ? 'font-semibold text-[var(--flesh)]' : 'text-[var(--text)]'}`}>
        {label}
      </span>
      {hint ? <span className="mt-0.5 text-[10px] text-[var(--muted)]">{hint}</span> : null}
    </button>
  )
}
