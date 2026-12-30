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
 * The correct option is normally marked with `{correct}` on its `:::option`.
 * As a fallback, `mcq{answer="2"}` means "گزینه‌ی دوم" (1-based), and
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

/**
 * Parses the human-friendly 1-based `answer="2"` attribute into a 0-based
 * option index. Returns -1 for anything unusable (missing, non-numeric,
 * out of range), so callers can fall back to the `{correct}` marker.
 */
export function parseMcqAnswerIndex(raw: unknown, optionCount: number): number {
  if (typeof raw !== 'string' && typeof raw !== 'number') return -1
  const parsed = typeof raw === 'number' ? raw : Number.parseInt(raw.trim(), 10)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > optionCount) return -1
  return parsed - 1
}

/**
 * Decides the correct option: the first option marked `correct`, else the
 * 1-based `answer` attribute, else -1 (no usable correct option authored).
 */
export function resolveCorrectOptionIndex(marked: readonly boolean[], answerAttribute: unknown): number {
  const markedIndex = marked.findIndex(Boolean)
  if (markedIndex >= 0) return markedIndex
  return parseMcqAnswerIndex(answerAttribute, marked.length)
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
