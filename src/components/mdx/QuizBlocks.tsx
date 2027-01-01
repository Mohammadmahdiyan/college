import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { toast } from 'react-toastify'
import { CheckCircle2, ClipboardCheck, Lightbulb, ScrollText, XCircle } from 'lucide-react'
import { isQuizAnswerCorrect } from '../../lib/quiz'
import { InlineMathText } from '../math/InlineMathText'

/**
 * The article "آزمون و سنجش یادگیری" block: a titled section of interactive questions, each checking its own answer.
 * Rendered from Markdown with the `:::quiz` / `:::question` directives; see the mathematics course article.
 *
 * Every question is independent: its input, attempts, hint and revealed answer live in its own state.
 */

export function Quiz({ children }: { children?: ReactNode }) {
  return (
    <section className="quiz-block not-prose my-5 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-light)] bg-[var(--surface-alt)]">
      <header className="flex items-center gap-2 border-b border-[var(--border-light)] bg-[var(--surface-strong)] px-4 py-2.5">
        <ClipboardCheck aria-hidden="true" className="size-4 shrink-0 text-[var(--brand)]" />
        <h3 className="m-0 text-sm font-bold text-[var(--text)]">آزمون و سنجش یادگیری</h3>
      </header>
      <div className="grid gap-3 p-3 sm:p-4">{children}</div>
    </section>
  )
}

type QuestionStatus = 'idle' | 'correct' | 'wrong'

interface QuizQuestionProps {
  /** The canonical correct answer (Persian or Latin digits both work). */
  answer?: string
  /** Extra accepted variants, pipe-separated: `accept="۳/۵|0.6"`. */
  accept?: string
  /** Shown on demand with the «راهنمایی» button — never before the learner asks. */
  hint?: string
  children?: ReactNode
}

export function QuizQuestion({ answer = '', accept, hint, children }: QuizQuestionProps) {
  const inputId = useId()
  const feedbackId = useId()
  const [value, setValue] = useState('')
  const [status, setStatus] = useState<QuestionStatus>('idle')
  const [attempts, setAttempts] = useState(0)
  const [hintShown, setHintShown] = useState(false)
  const [revealed, setRevealed] = useState(false)

  const check = (event?: FormEvent) => {
    event?.preventDefault()
    if (!value.trim()) {
      toast.info('اول پاسخ را وارد کنید.')
      return
    }
    if (isQuizAnswerCorrect(value, answer, accept)) {
      setStatus('correct')
      toast.success('آفرین! پاسخ شما درست است.')
    } else {
      setStatus('wrong')
      setAttempts((count) => count + 1)
      toast.error('پاسخ درست نیست؛ دوباره تلاش کنید.')
    }
  }

  const correct = status === 'correct'

  return (
    <div
      className={clsx(
        'quiz-question rounded-[var(--radius-sm)] border bg-[var(--surface)] p-3 transition-colors',
        correct && 'border-[var(--success)]',
        status === 'wrong' && 'border-[var(--danger)]',
        status === 'idle' && 'border-[var(--border-light)]',
      )}
      data-status={status}
    >
      <div className="quiz-question-prompt m-0 text-sm leading-7 text-[var(--text)]">{children}</div>

      <form onSubmit={check} className="mt-2 flex flex-wrap items-center gap-2">
        <label htmlFor={inputId} className="sr-only">
          پاسخ سؤال را وارد کنید
        </label>
        <input
          id={inputId}
          name={inputId}
          type="text"
          dir="auto"
          inputMode="text"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          value={value}
          readOnly={correct}
          aria-invalid={status === 'wrong'}
          aria-describedby={feedbackId}
          placeholder="پاسخ شما…"
          onChange={(event) => {
            setValue(event.target.value)
            if (status !== 'idle') setStatus('idle')
          }}
          className={clsx(
            'min-h-10 w-44 min-w-0 flex-1 rounded-[var(--radius-sm)] border bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] outline-none transition-colors placeholder:text-[var(--muted)]',
            'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--info)]',
            correct && 'border-[var(--success)] bg-[color-mix(in_srgb,var(--success)_8%,transparent)]',
            status === 'wrong' && 'border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_6%,transparent)]',
            status === 'idle' && 'border-[var(--border-light)]',
          )}
        />
        <button
          type="submit"
          className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--brand)] px-4 py-2 text-xs font-bold text-[var(--brand-contrast)] transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
        >
          بررسی پاسخ
        </button>
      </form>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
        {hint && !hintShown && (
          <button
            type="button"
            onClick={() => setHintShown(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)] underline-offset-2 transition hover:text-[var(--text)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--info)]"
          >
            <Lightbulb aria-hidden="true" className="size-3.5" />
            راهنمایی
          </button>
        )}
        {!revealed && !correct && (
          <button
            type="button"
            onClick={() => setRevealed(true)}
            className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)] underline-offset-2 transition hover:text-[var(--text)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--info)]"
          >
            <ScrollText aria-hidden="true" className="size-3.5" />
            نمایش پاسخ
          </button>
        )}
        {attempts >= 2 && !correct && (
          <span className="text-[var(--muted)]">تلاش‌های این سؤال: {attempts}</span>
        )}
      </div>

      {hintShown && hint && (
        <p className="mt-1.5 text-xs leading-6 text-[var(--text-secondary)]">
          راهنمایی: <InlineMathText text={hint} />
        </p>
      )}

      {revealed && (
        <p className="mt-1.5 text-xs leading-6 text-[var(--text-secondary)]">
          پاسخ درست: <span dir="auto" className="font-semibold text-[var(--text)]">{answer}</span>
        </p>
      )}

      <p id={feedbackId} role="status" aria-live="polite" className="sr-only">
        {correct ? 'آفرین! پاسخ شما درست است.' : status === 'wrong' ? 'پاسخ درست نیست؛ دوباره تلاش کنید.' : ''}
      </p>
      {correct && (
        <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-bold text-[var(--success)]">
          <CheckCircle2 aria-hidden="true" className="size-4" />
          پاسخ صحیح است
        </p>
      )}
      {status === 'wrong' && (
        <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-bold text-[var(--danger)]">
          <XCircle aria-hidden="true" className="size-4" />
          درست نیست؛ دوباره تلاش کنید
        </p>
      )}
    </div>
  )
}
