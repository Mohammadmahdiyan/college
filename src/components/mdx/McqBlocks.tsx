import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import { clsx } from 'clsx'
import { BookOpen, Check, ClipboardList, RotateCcw, TriangleAlert, Trophy, X } from 'lucide-react'
import {
  describeMcqIssue,
  mcqOutcome,
  persianOptionNumber,
  summarizeMcq,
  validateMcqQuestion,
  type McqOutcome,
  type McqValidationIssue,
  type McqValidationResult,
} from '../../lib/mcq'

/**
 * Multiple-choice quiz blocks (`:::mcquiz` / `:::mcq` / `:::option` / `:::explain`).
 *
 * ```md
 * ::::mcquiz{title="آزمون کوتاه"}
 * :::mcq{topic="حل معادله درجه اول"}
 * اگر $2x+4=10$ باشد، مقدار $x$ کدام است؟
 * :::option
 * عدد ۲
 * :::
 * :::option{correct}
 * عدد ۳
 * :::
 * :::option
 * عدد ۴
 * :::
 * :::option
 * عدد ۵
 * :::
 * :::explain
 * ابتدا ۴ را از دو طرف کم می‌کنیم؛ سپس دو طرف را بر ۲ تقسیم می‌کنیم.
 * :::
 * :::
 * ::::
 * ```
 *
 * Every question is independent: answering one never touches another.
 * Inside `:::mcquiz` a context collects outcomes for the live score summary
 * and the restart button; a lone `:::mcq` works without a group too.
 * The typed-answer quiz (`:::quiz`, see QuizBlocks.tsx) is untouched.
 */

interface McqGroupContextValue {
  index: number
  onResult: (index: number, correct: boolean) => void
}

const McqGroupContext = createContext<McqGroupContextValue | null>(null)

/** Marker element for one choice. Only meaningful inside `:::mcq`, where the
 * question component extracts it and renders it as a selectable option. */
export function McqOption({ children, correct }: { children?: ReactNode; correct?: boolean | string }) {
  void correct
  return <div>{children}</div>
}

/** Marker element for the worked explanation. Only meaningful inside `:::mcq`. */
export function McqExplain({ children }: { children?: ReactNode }) {
  return <div>{children}</div>
}

function isMcqPart(child: ReactNode, name: string, component: (props: never) => ReactNode): boolean {
  return (
    isValidElement(child) &&
    ((child.props as { directiveName?: unknown }).directiveName === name ||
      (child.type as unknown) === (component as unknown))
  )
}

function nodeText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(nodeText).join(' ')
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeText(node.props.children)
  return ''
}

function flagOn(value: unknown): boolean {
  return value === true || value === '' || value === 'true'
}

/** Splits `:::mcq` children into prompt blocks, `:::option` elements and the `:::explain` content. */
function splitMcqChildren(children: ReactNode): {
  prompt: ReactNode[]
  options: ReactElement[]
  explainNode: ReactNode
} {
  const prompt: ReactNode[] = []
  const options: ReactElement[] = []
  let explainNode: ReactNode = null
  for (const child of Children.toArray(children)) {
    if (isMcqPart(child, 'option', McqOption as never)) options.push(child as ReactElement)
    else if (isMcqPart(child, 'explain', McqExplain as never)) explainNode = (child as ReactElement).props.children
    else prompt.push(child)
  }
  return { prompt, options, explainNode }
}

function markedCorrectIndexesOf(options: readonly ReactElement[]): number[] {
  const indexes: number[] = []
  options.forEach((option, index) => {
    if (flagOn((option.props as { correct?: unknown }).correct)) indexes.push(index)
  })
  return indexes
}

/** Validates a `:::mcq` element without rendering it, so `Mcquiz` can count only answerable questions. */
function analyzeMcqElement(element: ReactElement): McqValidationResult {
  const props = element.props as McqQuestionProps
  const { options } = splitMcqChildren(props.children)
  return validateMcqQuestion({
    optionCount: options.length,
    markedCorrectIndexes: markedCorrectIndexesOf(options),
    answer: props.answer,
  })
}

interface McqQuestionProps {
  /** 1-based correct option (`answer="2"` = گزینه‌ی دوم), strictly 1–4 when present; must agree with any `{correct}` marker. See `validateMcqQuestion`. */
  answer?: string
  /** Plain-text explanation fallback when there is no `:::explain` block. */
  explanation?: string
  /** Section to re-study after a wrong answer (`topic` / `reviewTopic`). */
  topic?: string
  reviewTopic?: string
  children?: ReactNode
}

export function McqQuestion({ answer, explanation: explanationText, topic, reviewTopic, children }: McqQuestionProps) {
  const group = useContext(McqGroupContext)
  const [selected, setSelected] = useState(-1)

  const { prompt, options, explainNode } = splitMcqChildren(children)
  const validation = validateMcqQuestion({
    optionCount: options.length,
    markedCorrectIndexes: markedCorrectIndexesOf(options),
    answer,
  })
  const correctIndex = validation.correctIndex
  const outcome: McqOutcome = mcqOutcome(selected, correctIndex)
  const answered = selected >= 0
  const review = (topic ?? reviewTopic ?? '').trim()
  const rawCorrectLabel = correctIndex >= 0 ? nodeText(options[correctIndex]?.props.children).trim() : ''
  // Formula-only options would surface raw LaTeX source here; the option
  // number alone reads better than "(\\frac{1}{3})".
  const correctLabel = /[\\$]/.test(rawCorrectLabel) ? '' : rawCorrectLabel

  function choose(index: number) {
    if (answered) return
    setSelected(index)
    if (group) group.onResult(group.index, index === correctIndex)
  }

  function onOptionKeys(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-mcq-option]:not([disabled])'),
    )
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (current < 0) return
    const forward = event.key === 'ArrowDown' || event.key === 'ArrowLeft'
    const next = buttons[(current + (forward ? 1 : -1) + buttons.length) % buttons.length]
    next?.focus()
    event.preventDefault()
  }

  if (!validation.valid) {
    return (
      <div
        data-mcq-question=""
        data-status="invalid"
        data-mcq-invalid=""
        className="rounded-[var(--radius-sm)] border border-dashed border-[var(--danger)] bg-[var(--surface)] p-3 sm:p-4"
      >
        <div className="mcq-prompt text-sm leading-7 text-[var(--text)]">{prompt}</div>
        <McqContentError issues={validation.issues} />
      </div>
    )
  }

  return (
    <div
      data-mcq-question=""
      data-status={outcome}
      className={clsx(
        'rounded-[var(--radius-sm)] border bg-[var(--surface)] p-3 transition-colors sm:p-4',
        outcome === 'correct' && 'border-[var(--success)]',
        outcome === 'wrong' && 'border-[var(--danger)]',
        outcome === 'unanswered' && 'border-[var(--border-light)]',
      )}
    >
      <div className="mcq-prompt text-sm leading-7 text-[var(--text)]">{prompt}</div>

      <div role="radiogroup" aria-label="گزینه‌های پاسخ" className="mt-3 grid gap-2" onKeyDown={onOptionKeys}>
        {options.map((option, index) => {
          const isCorrect = index === correctIndex
          const isSelected = index === selected
          const showCorrect = answered && isCorrect
          const showWrong = answered && isSelected && !isCorrect
          return (
            <button
              key={index}
              type="button"
              role="radio"
              aria-checked={isSelected}
              data-mcq-option=""
              data-state={showCorrect ? 'correct' : showWrong ? 'wrong' : isSelected ? 'selected' : 'idle'}
              disabled={answered}
              onClick={() => choose(index)}
              className={clsx(
                'flex min-h-11 items-center gap-2.5 rounded-[var(--radius-sm)] border bg-[var(--surface)] px-3 py-2 text-start text-sm text-[var(--text)] transition-colors',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--info)]',
                !answered &&
                  'cursor-pointer border-[var(--border-light)] hover:border-[var(--brand)] hover:bg-[var(--surface-alt)]',
                answered && 'cursor-default',
                showCorrect &&
                  'border-[var(--success)] bg-[color-mix(in_srgb,var(--success)_10%,transparent)] font-semibold',
                showWrong && 'border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_8%,transparent)]',
                answered && !isCorrect && !isSelected && 'opacity-55',
              )}
            >
              <span
                aria-hidden="true"
                className={clsx(
                  'grid size-6 shrink-0 place-items-center rounded-full border text-[11px] font-bold transition-colors',
                  showCorrect && 'border-[var(--success)] bg-[var(--success)] text-white',
                  showWrong && 'border-[var(--danger)] bg-[var(--danger)] text-white',
                  !showCorrect && !showWrong && 'border-[var(--border-strong)] text-[var(--text-secondary)]',
                )}
              >
                {showCorrect ? (
                  <Check aria-hidden="true" className="size-3.5" />
                ) : showWrong ? (
                  <X aria-hidden="true" className="size-3.5" />
                ) : (
                  persianOptionNumber(index)
                )}
              </span>
              <span className="min-w-0 flex-1 [&>p]:m-0 [&>p]:leading-6">{option.props.children}</span>
              {showCorrect && (
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[var(--success)]">
                  <Check aria-hidden="true" className="size-4" />
                  پاسخ صحیح
                </span>
              )}
              {showWrong && (
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-[var(--danger)]">
                  <X aria-hidden="true" className="size-4" />
                  پاسخ شما
                </span>
              )}
            </button>
          )
        })}
      </div>

      {answered && (
        <div
          role="status"
          aria-live="polite"
          className={clsx(
            'mcq-feedback-in mt-3 rounded-[var(--radius-sm)] border p-3 text-sm leading-7',
            outcome === 'correct'
              ? 'border-[var(--success)] bg-[color-mix(in_srgb,var(--success)_8%,transparent)] text-[var(--text)]'
              : 'border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_6%,transparent)] text-[var(--text)]',
          )}
        >
          {outcome === 'correct' ? (
            <>
              <p className="m-0 inline-flex items-center gap-1.5 font-bold text-[var(--success)]">
                <Check aria-hidden="true" className="size-4 shrink-0" />
                آفرین! پاسخ شما کاملاً صحیح است. 👏
              </p>
              {(explainNode ?? explanationText) && (
                <div className="mt-1.5">
                  <p className="m-0 font-semibold">توضیح پاسخ:</p>
                  {explainNode ? (
                    <div className="mcq-explanation">{explainNode}</div>
                  ) : (
                    <p className="m-0">{explanationText}</p>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              <p className="m-0 font-semibold text-[var(--danger)]">
                این پاسخ صحیح نیست. اشکالی ندارد؛ با کمی مرور دوباره می‌توانی این سؤال را حل کنی.
              </p>
              <p className="m-0 mt-1.5">
                پاسخ صحیح:{' '}
                <span className="font-bold text-[var(--success)]">گزینه‌ی {persianOptionNumber(correctIndex)}</span>
                {correctLabel && <> ({correctLabel})</>}
              </p>
              {(explainNode ?? explanationText) && (
                <div className="mt-1">
                  <p className="m-0 font-semibold">روش صحیح حل:</p>
                  {explainNode ? (
                    <div className="mcq-explanation">{explainNode}</div>
                  ) : (
                    <p className="m-0">{explanationText}</p>
                  )}
                </div>
              )}
              {review && (
                <p className="m-0 mt-1.5 inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                  <BookOpen aria-hidden="true" className="size-4 shrink-0 text-[var(--brand)]" />
                  <span>
                    پیشنهاد می‌کنیم مبحث <strong className="text-[var(--text)]">«{review}»</strong> را دوباره مرور کنی.
                  </span>
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** Explicit authoring-error panel: an invalid question is shown, but never answerable. */
function McqContentError({ issues }: { issues: McqValidationIssue[] }) {
  return (
    <div
      role="alert"
      data-mcq-error=""
      className="mt-3 rounded-[var(--radius-sm)] border border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_6%,transparent)] p-3 text-sm leading-7"
    >
      <p className="m-0 inline-flex items-center gap-1.5 font-bold text-[var(--danger)]">
        <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
        خطای محتوا در سؤال چهارگزینه‌ای
      </p>
      <p className="m-0 mt-1">این سؤال به دلیل خطای محتوا قابل پاسخ‌دادن نیست:</p>
      <ul className="m-0 mt-1 list-disc ps-5">
        {issues.map((issue, index) => (
          <li key={index} data-mcq-issue={issue.code}>
            {describeMcqIssue(issue)}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Mcquiz({ title, children }: { title?: string; children?: ReactNode }) {
  const [outcomes, setOutcomes] = useState<McqOutcome[]>([])
  const [resetNonce, setResetNonce] = useState(0)

  const items = Children.toArray(children)
  // Ordinal of each child among the :::mcq children (-1 for non-questions),
  // computed up front so the map below stays pure.
  // Only valid questions take part in scoring; an invalid one renders its
  // content error (see McqQuestion) and is excluded from the summary.
  const questionIndexes: number[] = []
  let nextQuestionIndex = 0
  for (const child of items) {
    if (isMcqPart(child, 'mcq', McqQuestion as never) && analyzeMcqElement(child as ReactElement).valid) {
      questionIndexes.push(nextQuestionIndex)
      nextQuestionIndex += 1
    } else {
      questionIndexes.push(-1)
    }
  }
  const total = questionIndexes.filter((index) => index >= 0).length
  const padded: McqOutcome[] = Array.from({ length: total }, (_unused, index) => outcomes[index] ?? 'unanswered')
  const summary = summarizeMcq(padded)

  function recordResult(index: number, correct: boolean) {
    setOutcomes((previous) => {
      if (previous[index] && previous[index] !== 'unanswered') return previous
      const next = [...previous]
      next[index] = correct ? 'correct' : 'wrong'
      return next
    })
  }

  const rendered = items.map((child, position) => {
    const index = questionIndexes[position]
    if (index < 0) return child
    return (
      <McqGroupContext.Provider key={`${baseKeyOf(child)}-${resetNonce}`} value={{ index, onResult: recordResult }}>
        {child}
      </McqGroupContext.Provider>
    )
  })

  return (
    <section className="mcq-block not-prose my-5 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-light)] bg-[var(--surface-alt)]">
      <header className="flex items-center gap-2 border-b border-[var(--border-light)] bg-[var(--surface-strong)] px-4 py-2.5">
        <ClipboardList aria-hidden="true" className="size-4 shrink-0 text-[var(--brand)]" />
        <h3 className="m-0 text-sm font-bold text-[var(--text)]">{title?.trim() ? title : 'آزمون چهارگزینه‌ای'}</h3>
      </header>
      <div className="grid gap-3 p-3 sm:p-4">{rendered}</div>
      {total > 0 && (
        <footer className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--border-light)] px-4 py-3 text-sm text-[var(--text-secondary)]">
          <p className="m-0 inline-flex items-center gap-1.5" role="status" aria-live="polite">
            {summary.complete && <Trophy aria-hidden="true" className="size-4 text-[var(--brand)]" />}
            <span>
              <strong className="text-[var(--success)]">{summary.correct.toLocaleString('fa-IR')} پاسخ صحیح</strong>
              {' • '}
              <strong className="text-[var(--danger)]">{summary.wrong.toLocaleString('fa-IR')} پاسخ نادرست</strong>
              {' • '}از {total.toLocaleString('fa-IR')} سؤال
              {summary.complete
                ? ' — آزمون کامل شد 🎉'
                : !summary.answered
                  ? ''
                  : ` (${summary.answered.toLocaleString('fa-IR')} پاسخ‌داده‌شده)`}
            </span>
          </p>
          <button
            type="button"
            onClick={() => {
              setOutcomes([])
              setResetNonce((nonce) => nonce + 1)
            }}
            disabled={summary.answered === 0}
            className="ms-auto inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs font-bold text-[var(--text)] transition hover:border-[var(--brand)] hover:text-[var(--brand)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--info)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            شروع مجدد آزمون
          </button>
        </footer>
      )}
    </section>
  )
}

function baseKeyOf(child: ReactNode): string {
  return isValidElement(child) && child.key !== null ? String(child.key) : 'q'
}
