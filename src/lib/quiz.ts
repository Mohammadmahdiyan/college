/**
 * Answer checking for the article "آزمون و سنجش یادگیری" blocks.
 *
 * The comparison is intentionally forgiving about *how* a learner types the same answer — Persian or Arabic
 * digits, Arabic keyboards (ي/ك), extra whitespace, «٬» thousands separators, the −/–/— minus family, the ٫
 * decimal separator, a trailing ٪/% sign, diacritics and case — but never about the value itself.
 * Anything stricter belongs in the article, not here.
 */

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'
const FA_MINUS = /[\u2212\u2013\u2014\u2010\u2011\u2012\u2015\u2043]/g
const ARABIC_FOLD: Record<string, string> = { ي: 'ی', ك: 'ک', ۀ: 'ه', ى: 'ی' }
const DIACRITICS = /[ً-ٰٟـ]/g

/** Canonical form of an answer for comparison: digits to ASCII, spacing/punctuation folded, case-insensitive. */
export function normalizeQuizAnswer(raw: string): string {
  let s = raw.normalize('NFKC')
  s = s.replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
  s = s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
  s = s.replace(FA_MINUS, '-')
  s = s.replace(/[٫⸲．]/g, '.') // decimal separators (Persian, Greek, fullwidth)
  s = s.replace(DIACRITICS, '')
  for (const [from, to] of Object.entries(ARABIC_FOLD)) s = s.replaceAll(from, to)
  // Comma-decimal answers («۱،۵») are a common Persian way of writing 1.5 — apply before thousands folding.
  s = s.replace(/(\d)،(\d)/g, '$1.$2')
  // Remove every kind of space (users paste answers with stray spacing); word identity is preserved otherwise.
  s = s.replace(/[\s\u200b\u200c\u200d\u202f\u00a0]/g, '')
  // Remove thousands separators only between digits (repeatedly, for long numbers like ۱٬۲۳۴٬۵۶۷).
  let previous = ''
  while (previous !== s) {
    previous = s
    s = s.replace(/(\d)[٬,_](\d{3})/g, '$1$2')
  }
  // A leading plus sign and a trailing percent sign carry no information here («۲۰٪» == «20»).
  s = s.replace(/^\+/, '')
  s = s.replace(/[٪%]$/, '')
  return s.toLowerCase()
}

/** Accepts the canonical `answer` plus every `accept` alternative (pipe-separated). */
export function quizAnswerVariants(answer: string, accept?: string): string[] {
  const parts = [answer, ...(accept ? accept.split('|') : [])]
  const seen = new Set<string>()
  for (const part of parts) {
    const normalized = normalizeQuizAnswer(part)
    if (normalized) seen.add(normalized)
  }
  return [...seen]
}

export function isQuizAnswerCorrect(input: string, answer: string, accept?: string): boolean {
  const value = normalizeQuizAnswer(input)
  if (!value) return false
  return quizAnswerVariants(answer, accept).some((variant) => variant === value)
}
