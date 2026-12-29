import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { AiIcon } from './AiIcons'
import { summaryAis, type SummaryAiId } from '../lib/summaryAi'

/**
 * The assistant picker shared by «بده هوش مصنوعی برام خلاصش کنه» and the editor's AI practice button.
 * Chooses one assistant; the caller decides whether choosing runs the prompt.
 */
export function AiPicker({
  title,
  current,
  onChoose,
  onClose,
}: {
  /** e.g. «کدوم هوش مصنوعی رو ترجیح میدی برات خلاصه کنه؟» */
  title: string
  current: SummaryAiId | undefined
  onChoose: (id: SummaryAiId) => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    dialog.current?.querySelector<HTMLElement>('button')?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      previous?.focus()
    }
  }, [onClose])

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/45 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-picker-title"
        dir="rtl"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-md rounded-[var(--radius-card)] border border-[var(--border-light)] bg-[var(--surface)] p-5 text-[var(--text)] shadow-[var(--shadow-card)]"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 id="ai-picker-title" className="m-0 text-base font-bold leading-7">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="cursor-pointer rounded-[var(--radius-sm)] border-0 bg-transparent p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-alt)]"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-3">
          {summaryAis.map((ai) => (
            <li key={ai.id}>
              <button
                type="button"
                onClick={() => onChoose(ai.id)}
                aria-current={ai.id === current ? 'true' : undefined}
                className="flex w-full cursor-pointer flex-col items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-light)] bg-[var(--surface)] px-2 py-4 text-sm font-medium text-[var(--text)] hover:border-[var(--brand)] hover:bg-[var(--surface-alt)] aria-[current=true]:border-[var(--brand)]"
              >
                <AiIcon id={ai.id} className="size-8" />
                {ai.name}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>,
    document.body,
  )
}
