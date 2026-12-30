import { describe, expect, it } from 'vitest'
import {
  mcqOutcome,
  parseMcqAnswerIndex,
  persianOptionNumber,
  resolveCorrectOptionIndex,
  summarizeMcq,
  type MultipleChoiceQuestion,
} from '../src/lib/mcq.ts'

describe('parseMcqAnswerIndex (1-based answer attribute)', () => {
  it('converts گزینه‌ی ۱..۴ to 0-based indexes', () => {
    expect(parseMcqAnswerIndex('1', 4)).toBe(0)
    expect(parseMcqAnswerIndex('2', 4)).toBe(1)
    expect(parseMcqAnswerIndex(' 4 ', 4)).toBe(3)
    expect(parseMcqAnswerIndex(3, 4)).toBe(2)
  })

  it('rejects missing, non-numeric and out-of-range values', () => {
    expect(parseMcqAnswerIndex(undefined, 4)).toBe(-1)
    expect(parseMcqAnswerIndex('x', 4)).toBe(-1)
    expect(parseMcqAnswerIndex('0', 4)).toBe(-1)
    expect(parseMcqAnswerIndex('5', 4)).toBe(-1)
    expect(parseMcqAnswerIndex('2.5', 4)).toBe(1) // parseInt-style tolerance for authored typos like "2"
  })
})

describe('resolveCorrectOptionIndex', () => {
  it('prefers the first {correct} marker over the answer attribute', () => {
    expect(resolveCorrectOptionIndex([false, true, false, false], '1')).toBe(1)
  })

  it('falls back to the answer attribute when nothing is marked', () => {
    expect(resolveCorrectOptionIndex([false, false, false, false], '3')).toBe(2)
  })

  it('returns -1 when no correct option is authored', () => {
    expect(resolveCorrectOptionIndex([false, false], undefined)).toBe(-1)
  })
})

describe('mcqOutcome', () => {
  it('classifies selections', () => {
    expect(mcqOutcome(1, 1)).toBe('correct')
    expect(mcqOutcome(0, 1)).toBe('wrong')
    expect(mcqOutcome(-1, 1)).toBe('unanswered')
    expect(mcqOutcome(0, -1)).toBe('unanswered')
  })
})

describe('summarizeMcq', () => {
  it('counts answered/correct/wrong and completion', () => {
    expect(summarizeMcq([])).toEqual({ total: 0, answered: 0, correct: 0, wrong: 0, complete: false })
    expect(summarizeMcq(['correct', 'unanswered', 'wrong'])).toEqual({
      total: 3,
      answered: 2,
      correct: 1,
      wrong: 1,
      complete: false,
    })
    expect(summarizeMcq(['correct', 'wrong'])).toEqual({ total: 2, answered: 2, correct: 1, wrong: 1, complete: true })
  })
})

describe('persianOptionNumber', () => {
  it('renders 1-based Persian digits', () => {
    expect(persianOptionNumber(0)).toBe('۱')
    expect(persianOptionNumber(3)).toBe('۴')
  })
})

describe('MultipleChoiceQuestion shape', () => {
  it('carries question, four options, correct index, explanation and review topic', () => {
    const question: MultipleChoiceQuestion = {
      id: 'eq1',
      question: 'اگر $2x+4=10$ باشد، مقدار x کدام است؟',
      options: ['عدد ۲', 'عدد ۳', 'عدد ۴', 'عدد ۵'],
      correctAnswer: 1,
      explanation: 'ابتدا ۴ را کم، سپس بر ۲ تقسیم می‌کنیم.',
      reviewTopic: 'حل معادله درجه اول',
    }
    expect(mcqOutcome(1, question.correctAnswer)).toBe('correct')
    expect(question.options).toHaveLength(4)
  })
})
