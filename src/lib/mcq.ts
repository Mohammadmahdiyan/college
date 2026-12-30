/**
 * Pure logic for the multiple-choice quiz (`:::mcquiz` / `:::mcq` directives).
 * Components in `src/components/mdx/McqBlocks.tsx` own the interactive state;
 * everything decidable without React lives here so it can be unit-tested.
 *
 * Authoring contract (Markdown):
 *
 *   ::::mcquiz{title="آزمون کوتاه"}
 *   :::mcq{topic="حل معادله درجه اول"}
 *   اگر $2x+4=10$ باشد، مقدار $x$ کدام است؟
 *   :::option
 *   عدد ۲
 *   :::
 *   :::option{correct}
 *   عدد ۳
 *   :::
 *   :::option
 *   عدد ۴
 *   :::
 *   :::option
 *   عدد ۵
 *   :::
 *   :::explain
 *   ابتدا ۴ را از دو طرف کم می‌کنیم؛ سپس بر ۲ تقسیم می‌کنیم.
 *   :::
 *   :::
 *   ::::
 *
 * The correct option is marked with `{correct}` on its `:::option`, or with
 * `mcq{answer="2"}` ("گزینه‌ی دوم", 1-based) — exactly one of them must be
 * present and valid, and `:::mcq` must hold exactly {@link MCQ_OPTION_COUNT}
 * options. {@link validateMcqQuestion} enforces this contract; an invalid
 * question renders a content error and is not answerable.
 * `mcq{explanation="…"}` is a plain-text alternative to the `:::explain`
 * block (which renders full Markdown, formulas included). `topic` (also
 * accepted as `reviewTopic`) names the section to re-study after a wrong pick.
 */

/** A multiple-choice question as data — the shape the editor/programmatic use builds, and the directives render. */
export interface MultipleChoiceQuestion {
  id: string
  question: string
  options: string[]
  /** 0-based index of the correct option. */
  correctAnswer: number
  explanation: string
  /** Section suggested for review after a wrong answer (may be empty). */
  reviewTopic: string
}

export type McqOutcome = 'unanswered' | 'correct' | 'wrong'

/** Every `:::mcq` question must have exactly this many options. */
export const MCQ_OPTION_COUNT = 4

export type McqAnswerParse =
  { status: 'absent' } | { status: 'valid'; index: number } | { status: 'invalid'; value: string }

/**
 * Strictly parses the 1-based `answer="…"` attribute.
 *
 * `absent` (`undefined`/`null`/blank) stays distinct from `invalid`: only a
 * single digit 1–4 is valid (ASCII, Persian ۱۲۳۴ and Arabic-Indic ١٢٣٤ digits
 * are accepted and normalized). Anything else — `0`, `5`, `2.5`, `12`, `x` —
 * is invalid, so an authoring typo surfaces as a content error instead of
 * silently pointing at some other option.
 */
export function parseMcqAnswer(raw: unknown): McqAnswerParse {
  if (raw === undefined || raw === null) return { status: 'absent' }
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 1 && raw <= MCQ_OPTION_COUNT
      ? { status: 'valid', index: raw - 1 }
      : { status: 'invalid', value: String(raw) }
  }
  if (typeof raw !== 'string') return { status: 'invalid', value: String(raw) }
  const trimmed = raw.trim()
  if (trimmed === '') return { status: 'absent' }
  const normalized = trimmed
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
  return /^[1-4]$/.test(normalized)
    ? { status: 'valid', index: Number(normalized) - 1 }
    : { status: 'invalid', value: trimmed }
}

/** 0-based index for a valid `answer` value, or -1 when absent/invalid. See {@link parseMcqAnswer}. */
export function parseMcqAnswerIndex(raw: unknown): number {
  const parsed = parseMcqAnswer(raw)
  return parsed.status === 'valid' ? parsed.index : -1
}

/** One authoring problem found in a `:::mcq` question. */
export type McqValidationIssue =
  | { code: 'option-count'; actual: number }
  | { code: 'no-correct-answer' }
  | { code: 'multiple-correct-answers'; indexes: number[] }
  | { code: 'invalid-answer'; value: string }
  | { code: 'conflicting-answer'; markedIndex: number; answerIndex: number }

export interface McqQuestionValidationInput {
  optionCount: number
  /** 0-based indexes of the options carrying the `{correct}` marker. */
  markedCorrectIndexes: readonly number[]
  /** Raw `answer` attribute (usually a string; absent when not written). */
  answer?: unknown
}

export interface McqValidationResult {
  valid: boolean
  /** 0-based correct option when the question is valid; -1 otherwise (not answerable). */
  correctIndex: number
  issues: McqValidationIssue[]
}

/**
 * Validates one `:::mcq` question against the authoring contract: exactly
 * {@link MCQ_OPTION_COUNT} options, exactly one correct answer — a single
 * `{correct}` marker or a valid 1-based `answer`, never both disagreeing —
 * and a strictly valid `answer` whenever one is written. Every problem found
 * is reported; an invalid question must not be answerable.
 */
export function validateMcqQuestion(input: McqQuestionValidationInput): McqValidationResult {
  const issues: McqValidationIssue[] = []
  const { optionCount } = input
  if (optionCount !== MCQ_OPTION_COUNT) issues.push({ code: 'option-count', actual: optionCount })

  const marked = [...new Set(input.markedCorrectIndexes)].sort((a, b) => a - b)
  if (marked.length > 1) issues.push({ code: 'multiple-correct-answers', indexes: marked })

  const parsed = parseMcqAnswer(input.answer)
  if (parsed.status === 'invalid') issues.push({ code: 'invalid-answer', value: parsed.value })

  let correctIndex = -1
  if (marked.length === 1 && parsed.status === 'valid' && parsed.index !== marked[0]) {
    issues.push({ code: 'conflicting-answer', markedIndex: marked[0], answerIndex: parsed.index })
  } else if (marked.length === 1) {
    correctIndex = marked[0]
  } else if (marked.length === 0 && parsed.status === 'valid') {
    correctIndex = parsed.index
  }
  if (marked.length === 0 && parsed.status === 'absent') issues.push({ code: 'no-correct-answer' })

  const valid = issues.length === 0 && correctIndex >= 0 && correctIndex < optionCount
  if (issues.length === 0 && !valid) issues.push({ code: 'no-correct-answer' })
  return { valid, correctIndex: valid ? correctIndex : -1, issues }
}

/**
 * The uniquely determined correct option, or -1 when the question is invalid
 * (see {@link validateMcqQuestion}). Retained for callers that only need the
 * index; prefer the validator when the issues themselves are needed.
 */
export function resolveCorrectOptionIndex(
  marked: readonly boolean[],
  answerAttribute?: unknown,
  optionCount: number = marked.length,
): number {
  const markedIndexes: number[] = []
  marked.forEach((flag, index) => {
    if (flag) markedIndexes.push(index)
  })
  return validateMcqQuestion({ optionCount, markedCorrectIndexes: markedIndexes, answer: answerAttribute }).correctIndex
}

/** Author-facing Persian explanation of one validation issue. */
export function describeMcqIssue(issue: McqValidationIssue): string {
  switch (issue.code) {
    case 'option-count':
      return `این سؤال باید دقیقاً ${MCQ_OPTION_COUNT.toLocaleString('fa-IR')} گزینه داشته باشد، اما ${issue.actual.toLocaleString('fa-IR')} گزینه دارد.`
    case 'no-correct-answer':
      return 'پاسخ صحیح برای این سؤال مشخص نشده است؛ یکی از گزینه‌ها را با {correct} علامت بزنید یا مقدار answer را بین ۱ تا ۴ تنظیم کنید.'
    case 'multiple-correct-answers': {
      const labels = issue.indexes.map(persianOptionNumber).join('، ')
      return `بیش از یک گزینه به‌عنوان پاسخ صحیح علامت خورده است (گزینه‌های ${labels})؛ فقط یکی از آن‌ها باید {correct} داشته باشد.`
    }
    case 'invalid-answer':
      return `مقدار answer نامعتبر است («${issue.value}»)؛ باید عددی صحیح بین ۱ تا ۴ باشد.`
    case 'conflicting-answer':
      return `بین گزینه‌ی علامت‌خورده با {correct} (گزینه‌ی ${persianOptionNumber(issue.markedIndex)}) و مقدار answer (گزینه‌ی ${persianOptionNumber(issue.answerIndex)}) تعارض وجود دارد؛ فقط یکی از این دو روش را به کار ببرید.`
  }
}

/** Outcome of one selection; an out-of-range selection counts as unanswered. */
export function mcqOutcome(selected: number, correctIndex: number): McqOutcome {
  if (selected < 0 || correctIndex < 0) return 'unanswered'
  return selected === correctIndex ? 'correct' : 'wrong'
}

export interface McqSummary {
  total: number
  answered: number
  correct: number
  wrong: number
  complete: boolean
}

/** Folds per-question outcomes (undefined = not answered yet) into group totals. */
export function summarizeMcq(outcomes: readonly McqOutcome[]): McqSummary {
  const total = outcomes.length
  const answered = outcomes.filter((outcome) => outcome !== 'unanswered').length
  const correct = outcomes.filter((outcome) => outcome === 'correct').length
  const wrong = outcomes.filter((outcome) => outcome === 'wrong').length
  return { total, answered, correct, wrong, complete: total > 0 && answered === total }
}

/** Persian label for an option position: ۰، ۱، ۲، … using `fa-IR` digits. */
export function persianOptionNumber(index: number): string {
  return (index + 1).toLocaleString('fa-IR')
}
