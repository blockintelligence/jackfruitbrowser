import { useEffect, useMemo, useState } from 'react'

export interface AskQuestionOption {
  id: string
  label: string
}

export interface AskQuestionItem {
  id: string
  prompt: string
  options: AskQuestionOption[]
  allowMultiple?: boolean
}

export function AskQuestionsCard({
  requestId,
  title,
  questions,
  onAnswer,
  onSkip
}: {
  requestId: number
  title?: string
  questions: AskQuestionItem[]
  onAnswer: (requestId: number, answers: Array<{ questionId: string; selectedOptionIds: string[] }>) => void
  onSkip?: (requestId: number) => void
}) {
  const [selected, setSelected] = useState<Record<string, string[]>>({})

  useEffect(() => {
    setSelected({})
  }, [requestId])

  const ready = useMemo(
    () => questions.every((q) => (selected[q.id]?.length || 0) > 0),
    [questions, selected]
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const n = Number(e.key)
      if (n >= 1 && n <= 9) {
        const q = questions[0]
        const opt = q?.options[n - 1]
        if (q && opt) toggle(q, opt.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [questions])

  const toggle = (question: AskQuestionItem, optionId: string): void => {
    setSelected((prev) => {
      const cur = prev[question.id] || []
      if (question.allowMultiple) {
        const next = cur.includes(optionId) ? cur.filter((id) => id !== optionId) : [...cur, optionId]
        return { ...prev, [question.id]: next }
      }
      return { ...prev, [question.id]: [optionId] }
    })
  }

  return (
    <div className="mx-3 mb-2 shrink-0 overflow-hidden rounded-2xl border border-[var(--flesh)]/35 bg-[var(--bark-2)] shadow-[0_0_0_1px_rgba(200,224,74,0.06)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3.5 py-2.5">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--flesh)]">Question</div>
          <div className="mt-0.5 text-[13px] font-medium text-[var(--text)]">{title || 'Jack needs your input'}</div>
        </div>
      </div>

      <div className="max-h-[42vh] space-y-4 overflow-y-auto px-3.5 py-3">
        {questions.map((q, index) => (
          <div key={q.id}>
            <p className="text-[13px] leading-snug text-[var(--text)]">
              {questions.length > 1 ? (
                <span className="mr-1.5 text-[11px] font-semibold text-[var(--muted)]">{index + 1}.</span>
              ) : null}
              {q.prompt}
            </p>
            {q.allowMultiple ? (
              <p className="mt-1 text-[10px] text-[var(--muted)]">Select all that apply</p>
            ) : null}
            <div className="mt-2 space-y-1.5">
              {q.options.map((o, oi) => {
                const on = (selected[q.id] || []).includes(o.id)
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => toggle(q, o.id)}
                    className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left text-[12.5px] leading-snug transition ${
                      on
                        ? 'bg-[var(--flesh)]/15 text-[var(--text)] ring-1 ring-[var(--flesh)]/55'
                        : 'bg-[var(--bark)] text-[var(--text)] ring-1 ring-[var(--line)] hover:ring-[var(--flesh)]/30'
                    }`}
                  >
                    <span className="mt-0.5 w-4 shrink-0 text-center text-[10px] font-bold text-[var(--muted)]">
                      {oi + 1}
                    </span>
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border ${
                        q.allowMultiple ? 'rounded-md' : 'rounded-full'
                      } ${on ? 'border-[var(--flesh)] bg-[var(--flesh)]' : 'border-[var(--muted)]'}`}
                    >
                      {on ? (
                        q.allowMultiple ? (
                          <span className="text-[10px] font-bold leading-none text-[var(--ink)]">✓</span>
                        ) : (
                          <span className="h-1.5 w-1.5 rounded-full bg-[var(--ink)]" />
                        )
                      ) : null}
                    </span>
                    <span className="min-w-0 flex-1">{o.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-[var(--line)] px-3.5 py-2.5">
        {onSkip ? (
          <button
            type="button"
            onClick={() => onSkip(requestId)}
            className="rounded-full px-3 py-1.5 text-[12px] text-[var(--muted)] hover:text-[var(--text)]"
          >
            Skip
          </button>
        ) : null}
        <button
          type="button"
          disabled={!ready}
          onClick={() =>
            onAnswer(
              requestId,
              questions.map((q) => ({
                questionId: q.id,
                selectedOptionIds: selected[q.id] || []
              }))
            )
          }
          className="rounded-full bg-[var(--flesh)] px-4 py-1.5 text-[12px] font-semibold text-[var(--ink)] disabled:opacity-40"
        >
          Continue · Submit {questions.length}
        </button>
      </div>
    </div>
  )
}
