import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles.css'
import { bindTheme } from '../theme'
import { JackSvg } from '../mascot/JackSvg'

type AutomationMode = 'permissioned' | 'complete'

interface AgentTaskView {
  title?: string
  host?: string
  mode?: AutomationMode
  status?: 'running' | 'paused' | 'done' | 'error'
  done?: number
  total?: number
  currentStep?: string
  artifactPath?: string
  nextGated?: string
}

function Hud() {
  const [busy, setBusy] = useState(true)
  const [open, setOpen] = useState(false)
  const [task, setTask] = useState<AgentTaskView>({})

  useEffect(() => {
    document.documentElement.dataset.hud = '1'
    const offTheme = bindTheme()
    const off = window.jackfruit.on('companion:state', (payload) => {
      const p = payload as {
        busy?: boolean
        agentDriving?: boolean
        agentTask?: AgentTaskView
        taskTitle?: string
      }
      setBusy(Boolean(p.busy) && p.agentTask?.status !== 'paused')
      if (p.agentTask) setTask(p.agentTask)
      else if (p.taskTitle) setTask((t) => ({ ...t, title: p.taskTitle }))
    })
    void window.jackfruit.companion.refresh()
    return () => {
      off()
      offTheme()
    }
  }, [])

  const mode: AutomationMode = task.mode === 'complete' ? 'complete' : 'permissioned'
  const dense = mode === 'complete'
  const paused = task.status === 'paused'
  const done = task.done ?? 0
  const total = task.total ?? 0
  const counts = total > 0 ? `${done}/${total}` : busy ? '…' : 'done'
  const host = task.host || 'tab'
  const step = paused
    ? task.currentStep || 'Paused'
    : task.currentStep || task.title || 'Working'

  const toggle = (): void => {
    setOpen((v) => {
      const next = !v
      void window.jackfruit.layout.setHudExpanded(next)
      return next
    })
  }

  return (
    <div className="flex h-full w-full items-end bg-transparent p-0 text-[var(--text)]">
      <div
        className={`w-full overflow-hidden rounded-[22px] border bg-[var(--bark)] ${
          dense ? 'border-[var(--flesh)]/50' : 'border-[var(--line)]'
        } ${busy ? 'jack-hud-pulse' : ''}`}
      >
        <button
          type="button"
          onClick={toggle}
          className="flex w-full items-center gap-2 px-2.5 py-2 text-left"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full ring-2 ring-[var(--flesh)]">
            <JackSvg size={28} mood={paused ? 'ask' : busy ? 'think' : 'idle'} title="Jack" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12px] font-semibold tabular-nums text-[var(--text)]">
              {counts} · {host} · {mode === 'complete' ? 'Complete' : 'Permissioned'}
            </span>
            <span className="mt-0.5 block truncate text-[10px] text-[var(--muted)]">
              {paused ? 'Paused' : busy ? 'Jack is driving' : 'Standing by'}
            </span>
          </span>
        </button>
        {open ? (
          <div className={`space-y-2 border-t border-[var(--line)] px-3 pb-3 pt-2 ${dense ? 'pt-1.5' : ''}`}>
            <div className="truncate text-[12px] text-[var(--text)]">{step}</div>
            {mode === 'permissioned' && task.nextGated ? (
              <div className="text-[11px] text-[var(--muted)]">Next gated: {task.nextGated}</div>
            ) : null}
            {task.artifactPath ? (
              <div className="truncate text-[10px] text-[var(--muted)]">Sheet {task.artifactPath}</div>
            ) : null}
            {total > 0 ? (
              <div className="h-0.5 overflow-hidden rounded-full bg-[var(--bark-3)]">
                <div
                  className="h-full bg-[var(--flesh)]"
                  style={{ width: `${Math.min(100, Math.round((done / total) * 100) || 8)}%` }}
                />
              </div>
            ) : null}
            <div className="flex flex-wrap gap-1.5 pt-1">
              <button
                type="button"
                className="rounded-full bg-[var(--bark-3)] px-2.5 py-1 text-[11px] font-medium ring-1 ring-[var(--line)]"
                onClick={() => void window.jackfruit.hud.takeOver()}
              >
                Take over
              </button>
              <button
                type="button"
                className="rounded-full bg-[var(--bark-3)] px-2.5 py-1 text-[11px] font-medium ring-1 ring-[var(--line)]"
                onClick={() => void window.jackfruit.hud.openJack()}
              >
                Open Jack
              </button>
              <button
                type="button"
                className="rounded-full bg-[var(--flesh)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)]"
                onClick={() => void window.jackfruit.hud.stop()}
              >
                Stop
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Hud />
  </StrictMode>
)
