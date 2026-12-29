import { describe, expect, it } from 'vitest'
import { isQuizAnswerCorrect, normalizeQuizAnswer, quizAnswerVariants } from '../src/lib/quiz.ts'

describe('normalizeQuizAnswer', () => {
  it('maps Persian and Arabic digits to ASCII', () => {
    expect(normalizeQuizAnswer('۱۲۳')).toBe('123')
    expect(normalizeQuizAnswer('٤٥٦')).toBe('456')
  })
  it('ignores extra whitespace, including pasted junk spacing', () => {
    expect(normalizeQuizAnswer('  ۴۲  ')).toBe('42')
    expect(normalizeQuizAnswer('4\u20092')).toBe('42')
  })
  it('folds the Persian decimal separator and comma-decimal to a dot', () => {
    expect(normalizeQuizAnswer('3٫75')).toBe('3.75')
    expect(normalizeQuizAnswer('۱،۵')).toBe('1.5')
    expect(normalizeQuizAnswer('3.75')).toBe('3.75')
  })
  it('removes thousands separators between digits', () => {
    expect(normalizeQuizAnswer('۱٬۲۳۴٬۵۶۷')).toBe('1234567')
    expect(normalizeQuizAnswer('1,234,567')).toBe('1234567')
    expect(normalizeQuizAnswer('1_000_000')).toBe('1000000')
  })
  it('unifies minus signs and drops a leading plus', () => {
    expect(normalizeQuizAnswer('−5')).toBe('-5')
    expect(normalizeQuizAnswer('–8')).toBe('-8')
    expect(normalizeQuizAnswer('+9')).toBe('9')
  })
  it('strips diacritics, folds Arabic ي/ك, and is case-insensitive', () => {
    expect(normalizeQuizAnswer('يَکي')).toBe('یکی'.replace('ي', 'ی'))
    expect(normalizeQuizAnswer('ABC')).toBe('abc')
  })
  it('treats a trailing percent sign as noise', () => {
    expect(normalizeQuizAnswer('۲۰٪')).toBe('20')
    expect(normalizeQuizAnswer('20%')).toBe('20')
  })
})

describe('quizAnswerVariants', () => {
  it('splits the accept list and normalizes all entries', () => {
    expect(quizAnswerVariants('3/5', '۳/۵|۰٫۶')).toEqual(['3/5', '0.6'])
  })
  it('skips empty alternatives', () => {
    expect(quizAnswerVariants('42', '| |43')).toEqual(['42', '43'])
  })
})

describe('isQuizAnswerCorrect', () => {
  it('accepts the canonical answer with either digit system', () => {
    expect(isQuizAnswerCorrect('42', '۴۲')).toBe(true)
    expect(isQuizAnswerCorrect('۴۲', '42')).toBe(true)
  })
  it('accepts the accept-list alternatives', () => {
    expect(isQuizAnswerCorrect('0.6', '3/5', '۰٫۶|0.6')).toBe(true)
  })
  it('rejects wrong and empty answers', () => {
    expect(isQuizAnswerCorrect('43', '42')).toBe(false)
    expect(isQuizAnswerCorrect('   ', '42')).toBe(false)
    expect(isQuizAnswerCorrect('', '42')).toBe(false)
  })
  it('matches Persian text answers regardless of spacing', () => {
    expect(isQuizAnswerCorrect('هیچ کدام', 'هیچ‌کدام')).toBe(true)
  })
  it('does not confuse prefixes with values', () => {
    expect(isQuizAnswerCorrect('4', '42')).toBe(false)
    expect(isQuizAnswerCorrect('420', '42')).toBe(false)
  })
})
