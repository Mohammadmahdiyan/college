// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MarkdownRenderer } from '../src/components/MarkdownRenderer'
import { buildContinuePrompt, buildSummarizePrompt } from '../src/lib/aiSection'

/**
 * Guards the rebuilt basicMath/Intro article: it must contain ONLY topic 6
 * («مفهوم مجهول و متغیر») — lesson, solved examples, exercises, the typed
 * fill-in quiz, the 12-question MCQ (each exactly 4 options, each valid),
 * and the two automatic AI section buttons from `:::accordion{ai}`.
 */

const MARKDOWN = readFileSync('content/sem1/basicMath/Intro/index.md', 'utf8').replace(/^---[\s\S]*?\n---\n/, '')

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  document.body.replaceChildren()
})

async function renderArticle(): Promise<void> {
  await act(async () => {
    // The article title heading renders a HeadingLink, which needs a Router.
    root.render(
      <MemoryRouter>
        <MarkdownRenderer markdown={MARKDOWN} />
      </MemoryRouter>,
    )
  })
}

function mcqQuestions(): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-mcq-question]'))
}

function optionsOf(question: HTMLElement): HTMLButtonElement[] {
  return Array.from(question.querySelectorAll<HTMLButtonElement>('[data-mcq-option]'))
}

function click(element: HTMLElement): void {
  act(() => {
    element.click()
  })
}

describe('basicMath/Intro article (topic 6)', () => {
  it('contains only the new structure: topic 6, no leaked fences, none of the old program', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions().length).toBeGreaterThan(0), { timeout: 5000 })
    expect(container.textContent).toContain('مفهوم مجهول و متغیر')
    expect(container.textContent).not.toContain(':::')
    expect(container.textContent).not.toContain('عددهای گنگ و حقیقی')
    expect(container.textContent).not.toContain('اعداد صحیح و اعداد طبیعی')
    expect(container.textContent).not.toContain('اعداد گویا')
  })

  it('renders MathJax formulas and the typed fill-in quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(container.querySelector('[data-latex="3x+4"]')).not.toBeNull(), {
      timeout: 5000,
    })
    expect(container.querySelector('[data-latex="2x+7"]')).not.toBeNull()
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues).toContain('\\dfrac{x}{2}')
    // :::quiz renders one input per question; this lesson carries five.
    expect(container.querySelectorAll('input').length).toBeGreaterThanOrEqual(5)
  })

  it('renders a 12-question MCQ, every question valid with exactly 4 options, and answering really works', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 5000 })
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(question.querySelector('[data-mcq-error]')).toBeNull()
      expect(optionsOf(question)).toHaveLength(4)
    }

    // Q1: the symbol-meaning question — correct option is پاسخ قراردادی (index 1).
    click(optionsOf(mcqQuestions()[0])[1])
    expect(mcqQuestions()[0].dataset.status).toBe('correct')
    expect(mcqQuestions()[0].textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')

    // Q7 (substitution): wrong pick «۹» → red pick, green correct «۱۰», review-topic hint.
    const seventh = mcqQuestions()[6]
    click(optionsOf(seventh)[0])
    expect(seventh.dataset.status).toBe('wrong')
    expect(optionsOf(seventh)[0].dataset.state).toBe('wrong')
    expect(optionsOf(seventh)[1].dataset.state).toBe('correct')
    expect(seventh.textContent).toContain('جای‌گذاری مقدار در متغیر')

    // Group summary reflects the two graded questions out of twelve.
    expect(container.textContent).toContain('از ۱۲ سؤال')
    expect(container.textContent).toContain('۱ پاسخ صحیح')
    expect(container.textContent).toContain('۱ پاسخ نادرست')
  })

  it('renders the two AI section buttons provided by the {ai} accordion', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(container.textContent).toContain('هنوز متوجه نشدم؛ ادامه آموزش با هوش مصنوعی'), {
      timeout: 5000,
    })
    expect(container.textContent).toContain('خلاصه این مبحث')
  })
})

describe('AI section prompts for this lesson', () => {
  const title = '۶. مفهوم مجهول و متغیر'
  const text = 'متن نمونهٔ همین آکاردئون'

  it('the continue prompt reteaches the stuck part Socratically and carries the section text', () => {
    const prompt = buildContinuePrompt(title, text)
    expect(prompt).toContain(title)
    expect(prompt).toContain('which part they did not understand')
    expect(prompt).toContain('from the very basics')
    expect(prompt).toContain('even simpler example')
    expect(prompt).toContain('Do not move to any next topic')
    expect(prompt).toContain(text)
  })

  it('the summarize prompt covers concept differences and exam-review depth, with the section text', () => {
    const prompt = buildSummarizePrompt(title, text)
    expect(prompt).toContain(title)
    expect(prompt).toContain('تفاوت مفاهیم کلیدی')
    expect(prompt).toContain('اشتباهات رایج')
    expect(prompt).toContain('WITHOUT rereading the full text')
    expect(prompt).toContain(text)
  })
})
