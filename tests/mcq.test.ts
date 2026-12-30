import { describe, expect, it } from 'vitest'
import {
  MCQ_OPTION_COUNT,
  describeMcqIssue,
  mcqOutcome,
  parseMcqAnswer,
  parseMcqAnswerIndex,
  persianOptionNumber,
  resolveCorrectOptionIndex,
  summarizeMcq,
  validateMcqQuestion,
  type MultipleChoiceQuestion,
} from '../src/lib/mcq.ts'

describe('parseMcqAnswer (strict 1-based answer attribute)', () => {
  it('accepts a single digit 1–4, ignoring surrounding whitespace', () => {
    expect(parseMcqAnswer('1')).toEqual({ status: 'valid', index: 0 })
    expect(parseMcqAnswer('2')).toEqual({ status: 'valid', index: 1 })
    expect(parseMcqAnswer(' 4 ')).toEqual({ status: 'valid', index: 3 })
    expect(parseMcqAnswer(3)).toEqual({ status: 'valid', index: 2 })
  })

  it('accepts Persian and Arabic-Indic digits', () => {
    expect(parseMcqAnswer('۲')).toEqual({ status: 'valid', index: 1 })
    expect(parseMcqAnswer('٤')).toEqual({ status: 'valid', index: 3 })
  })

  it('treats missing or blank values as absent, not invalid', () => {
    expect(parseMcqAnswer(undefined)).toEqual({ status: 'absent' })
    expect(parseMcqAnswer(null)).toEqual({ status: 'absent' })
    expect(parseMcqAnswer('')).toEqual({ status: 'absent' })
    expect(parseMcqAnswer('  ')).toEqual({ status: 'absent' })
  })

  it('rejects anything that is not exactly one digit 1–4', () => {
    for (const bad of ['0', '5', '2.5', '12', '-1', 'x', 'a2', '۲.۵']) {
      expect(parseMcqAnswer(bad)).toEqual({ status: 'invalid', value: bad })
    }
    expect(parseMcqAnswer(0)).toEqual({ status: 'invalid', value: '0' })
    expect(parseMcqAnswer(5)).toEqual({ status: 'invalid', value: '5' })
    expect(parseMcqAnswer(2.5)).toEqual({ status: 'invalid', value: '2.5' })
  })
})

describe('parseMcqAnswerIndex', () => {
  it('returns the 0-based index for valid values and -1 otherwise', () => {
    expect(parseMcqAnswerIndex('1')).toBe(0)
    expect(parseMcqAnswerIndex('۴')).toBe(3)
    expect(parseMcqAnswerIndex('5')).toBe(-1)
    expect(parseMcqAnswerIndex('2.5')).toBe(-1)
    expect(parseMcqAnswerIndex(undefined)).toBe(-1)
  })
})

describe('validateMcqQuestion', () => {
  it('requires exactly 4 options', () => {
    expect(MCQ_OPTION_COUNT).toBe(4)
  })

  it('accepts exactly 4 options with one {correct} marker', () => {
    expect(validateMcqQuestion({ optionCount: 4, markedCorrectIndexes: [1], answer: undefined })).toEqual({
      valid: true,
      correctIndex: 1,
      issues: [],
    })
  })

  it('accepts exactly 4 options with a valid answer and no marker', () => {
    expect(validateMcqQuestion({ optionCount: 4, markedCorrectIndexes: [], answer: '3' })).toEqual({
      valid: true,
      correctIndex: 2,
      issues: [],
    })
  })

  it('accepts a marker and an answer that agree', () => {
    expect(validateMcqQuestion({ optionCount: 4, markedCorrectIndexes: [1], answer: '۲' })).toEqual({
      valid: true,
      correctIndex: 1,
      issues: [],
    })
  })

  it('rejects fewer than 4 options', () => {
    const result = validateMcqQuestion({ optionCount: 3, markedCorrectIndexes: [1], answer: undefined })
    expect(result.valid).toBe(false)
    expect(result.correctIndex).toBe(-1)
    expect(result.issues).toContainEqual({ code: 'option-count', actual: 3 })
  })

  it('rejects more than 4 options', () => {
    const result = validateMcqQuestion({ optionCount: 5, markedCorrectIndexes: [0], answer: undefined })
    expect(result.valid).toBe(false)
    expect(result.correctIndex).toBe(-1)
    expect(result.issues).toContainEqual({ code: 'option-count', actual: 5 })
  })

  it('rejects zero options', () => {
    const result = validateMcqQuestion({ optionCount: 0, markedCorrectIndexes: [], answer: '1' })
    expect(result.valid).toBe(false)
    expect(result.issues).toContainEqual({ code: 'option-count', actual: 0 })
  })

  it('rejects a question with no correct answer at all', () => {
    const result = validateMcqQuestion({ optionCount: 4, markedCorrectIndexes: [], answer: undefined })
    expect(result.valid).toBe(false)
    expect(result.correctIndex).toBe(-1)
    expect(result.issues).toContainEqual({ code: 'no-correct-answer' })
  })

  it('rejects more than one {correct} marker and names their indexes', () => {
    const result = validateMcqQuestion({ optionCount: 4, markedCorrectIndexes: [2, 0], answer: undefined })
    expect(result.valid).toBe(false)
    expect(result.correctIndex).toBe(-1)
    expect(result.issues).toContainEqual({ code: 'multiple-correct-answers', indexes: [0, 2] })
  })

  it('rejects multiple markers even when answer is valid', () => {
    const result = validateMcqQuestion({ optionCount: 4, markedCorrectIndexes: [0, 2], answer: '1' })
    expect(result.valid).toBe(false)
    expect(result.issues).toContainEqual({ code: 'multiple-correct-answers', indexes: [0, 2] })
  })

  it('rejects an out-of-range answer', () => {
    const result = validateMcqQuestion({ optionCount: 4, markedCorrectIndexes: [], answer: '5' })
    expect(result.valid).toBe(false)
    expect(result.correctIndex).toBe(-1)
    expect(result.issues).toContainEqual({ code: 'invalid-answer', value: '5' })
  })

  it('rejects a non-numeric answer even when a marker exists', () => {
    const result = validateMcqQuestion({ optionCount: 4, markedCorrectIndexes: [1], answer: 'x' })
    expect(result.valid).toBe(false)
    expect(result.issues).toContainEqual({ code: 'invalid-answer', value: 'x' })
  })

  it('reports a conflict between the marker and answer', () => {
    const result = validateMcqQuestion({ optionCount: 4, markedCorrectIndexes: [0], answer: '3' })
    expect(result.valid).toBe(false)
    expect(result.correctIndex).toBe(-1)
    expect(result.issues).toContainEqual({ code: 'conflicting-answer', markedIndex: 0, answerIndex: 2 })
  })

  it('collects every issue at once', () => {
    const result = validateMcqQuestion({ optionCount: 2, markedCorrectIndexes: [0, 1], answer: 'x' })
    expect(result.valid).toBe(false)
    expect(result.issues.map((issue) => issue.code)).toEqual([
      'option-count',
      'multiple-correct-answers',
      'invalid-answer',
    ])
  })
})

describe('resolveCorrectOptionIndex', () => {
  it('uses the single {correct} marker', () => {
    expect(resolveCorrectOptionIndex([false, true, false, false], undefined)).toBe(1)
  })

  it('uses a valid answer attribute when nothing is marked', () => {
    expect(resolveCorrectOptionIndex([false, false, false, false], '3')).toBe(2)
  })

  it('accepts marker and answer when they agree', () => {
    expect(resolveCorrectOptionIndex([false, true, false, false], '2')).toBe(1)
  })

  it('returns -1 for a conflicting marker and answer', () => {
    expect(resolveCorrectOptionIndex([true, false, false, false], '2')).toBe(-1)
  })

  it('returns -1 when more than one option is marked', () => {
    expect(resolveCorrectOptionIndex([true, false, true, false], undefined)).toBe(-1)
  })

  it('returns -1 for an invalid answer even with a marker', () => {
    expect(resolveCorrectOptionIndex([false, true, false, false], '9')).toBe(-1)
  })

  it('returns -1 for a wrong option count', () => {
    expect(resolveCorrectOptionIndex([false, true, false], undefined, 3)).toBe(-1)
    expect(resolveCorrectOptionIndex([true, false, false, false, false], undefined, 5)).toBe(-1)
  })
})

describe('describeMcqIssue', () => {
  it('explains the option count with Persian digits', () => {
    expect(describeMcqIssue({ code: 'option-count', actual: 3 })).toContain('دقیقاً ۴ گزینه')
    expect(describeMcqIssue({ code: 'option-count', actual: 3 })).toContain('۳ گزینه دارد')
    expect(describeMcqIssue({ code: 'option-count', actual: 5 })).toContain('۵ گزینه دارد')
  })

  it('explains a missing correct answer', () => {
    expect(describeMcqIssue({ code: 'no-correct-answer' })).toContain('پاسخ صحیح برای این سؤال مشخص نشده است')
  })

  it('names the multiply-marked options', () => {
    expect(describeMcqIssue({ code: 'multiple-correct-answers', indexes: [0, 2] })).toContain('گزینه‌های ۱، ۳')
  })

  it('quotes the invalid answer value', () => {
    expect(describeMcqIssue({ code: 'invalid-answer', value: '9' })).toContain('«9»')
    expect(describeMcqIssue({ code: 'invalid-answer', value: '9' })).toContain('بین ۱ تا ۴')
  })

  it('explains a conflict with both option numbers', () => {
    const message = describeMcqIssue({ code: 'conflicting-answer', markedIndex: 0, answerIndex: 2 })
    expect(message).toContain('گزینه‌ی ۱')
    expect(message).toContain('گزینه‌ی ۳')
    expect(message).toContain('تعارض')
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
