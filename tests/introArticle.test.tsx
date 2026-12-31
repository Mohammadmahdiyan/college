// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MarkdownRenderer } from '../src/components/MarkdownRenderer'
import { buildContinuePrompt, buildSummarizePrompt } from '../src/lib/aiSection'
import { revealUnmountedLazy } from '../src/lib/lazyMount'

/**
 * Guards the basicMath/Intro article (topics 6 «مفهوم مجهول و متغیر»,
 * 7 «محور اعداد», 8 «مقایسه و مرتب‌سازی اعداد», 9 «اعداد طبیعی», 10 «اعداد صحیح», 12 «ضرب و تقسیم», 13 «ترتیب انجام عملیات», 14 «پرانتز و عبارت‌های عددی», 15 «بخش‌پذیری», 16 «مضرب و مقسوم‌علیه», 17 «اعداد اول و مرکب», 18 «ب.م.م و ک.م.م», 19 «مفهوم کسر» and 20 «صورت و مخرج کسر» and 21 «کسرهای مساوی» and 22 «ساده‌کردن کسر» and 23 «مقایسه کسرها» and 24 «جمع و تفریق کسر» and 25 «ضرب و تقسیم کسر» and 26 «اعداد اعشاری» and 27 «عملیات اعداد اعشاری» and 28 «تبدیل کسر به اعشار و برعکس» and 29 «نسبت»): lessons, solved examples,
 * exercises, the typed fill-in quiz, the MCQ sets (each question exactly
 * 4 options, each valid), and the two automatic AI section buttons from
 * `:::accordion{ai}`.
 *
 * Panels mount lazily on first open (src/lib/lazyMount.ts), so `renderArticle` reveals every
 * block first — the same way a deep link does — before asserting content; the first test also
 * pins the initially-unmounted state (headers only, no questions/figures/inputs in the DOM).
 */

vi.setConfig({ testTimeout: 60000 })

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

async function renderShell(): Promise<void> {
  await act(async () => {
    // The article title heading renders a HeadingLink, which needs a Router.
    root.render(
      <MemoryRouter>
        <MarkdownRenderer markdown={MARKDOWN} />
      </MemoryRouter>,
    )
  })
}

/**
 * Accordion/spoiler panels mount lazily on first open (see src/lib/lazyMount.ts), so right after
 * the render only the topic headers are in the DOM. Mount everything the way a deep link does —
 * layer by layer, since blocks nested inside a just-mounted block enter the DOM a render later.
 */
async function mountAllLazyContent(): Promise<void> {
  await vi.waitFor(() => expect(container.querySelectorAll('.accordion-trigger').length).toBeGreaterThan(0), {
    timeout: 60000,
  })
  for (let depth = 0; depth < 10 && container.querySelector('[data-lazy-unmounted]'); depth++) {
    await act(async () => {
      revealUnmountedLazy(container)
    })
  }
}

async function renderArticle(): Promise<void> {
  await renderShell()
  await mountAllLazyContent()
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
  it('contains the topics 6–29 structure with no leaked fences', async () => {
    await renderShell()
    // The 23 topic headers mount immediately, but their panels are lazy: no MCQ, figure or quiz
    // input exists in the DOM until its topic is opened (or a deep link reveals every block).
    await vi.waitFor(() => expect(container.querySelectorAll('.accordion-item')).toHaveLength(23), { timeout: 60000 })
    expect(mcqQuestions()).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('input')).toHaveLength(0)
    await mountAllLazyContent()
    await vi.waitFor(() => expect(mcqQuestions().length).toBeGreaterThan(0), { timeout: 60000 })
    expect(container.textContent).toContain('مفهوم مجهول و متغیر')
    expect(container.textContent).toContain('محور اعداد')
    expect(container.textContent).toContain('مقایسه و مرتب‌سازی اعداد')
    expect(container.textContent).toContain('اعداد طبیعی')
    expect(container.textContent).toContain('اعداد صحیح')
    expect(container.textContent).toContain('ضرب و تقسیم')
    expect(container.textContent).toContain('ترتیب انجام عملیات')
    expect(container.textContent).toContain('پرانتز و عبارت‌های عددی')
    expect(container.textContent).toContain('۱۵. بخش‌پذیری')
    expect(container.textContent).toContain('۱۶. مضرب و مقسوم‌علیه')
    expect(container.textContent).toContain('۱۷. اعداد اول و مرکب')
    expect(container.textContent).toContain('۱۸. ب.م.م و ک.م.م')
    expect(container.textContent).toContain('۱۹. مفهوم کسر')
    expect(container.textContent).toContain('۲۰. صورت و مخرج کسر')
    expect(container.textContent).toContain('۲۱. کسرهای مساوی')
    expect(container.textContent).toContain('۲۲. ساده‌کردن کسر')
    expect(container.textContent).toContain('۲۳. مقایسه کسرها')
    expect(container.textContent).toContain('۲۴. جمع و تفریق کسر')
    expect(container.textContent).toContain('۲۵. ضرب و تقسیم کسر')
    expect(container.textContent).toContain('۲۶. اعداد اعشاری')
    expect(container.textContent).toContain('۲۷. عملیات اعداد اعشاری')
    expect(container.textContent).toContain('۲۸. تبدیل کسر به اعشار و برعکس')
    expect(container.textContent).toContain('۲۹. نسبت')
    // Topic 6 is untouched: its sections and its own mcquiz are still there.
    expect(container.textContent).toContain('آزمون مفهوم مجهول و متغیر')
    expect(container.textContent).toContain('تفاوت مجهول و متغیر')
    expect(container.textContent).not.toContain(':::')
  })

  it('renders MathJax formulas and the typed fill-in quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(container.querySelector('[data-latex="3x+4"]')).not.toBeNull(), {
      timeout: 60000,
    })
    expect(container.querySelector('[data-latex="2x+7"]')).not.toBeNull()
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues).toContain('\\dfrac{x}{2}')
    // :::quiz renders one input per question: 5 (topic 6) + 5 (topic 7) + 6 (topic 8) + 6 (topic 9) + 6 (topic 10) + 6 (topic 12) + 6 (topic 13) + 6 (topic 14) + 6 (topic 15) + 6 (topic 16) + 6 (topic 17) + 6 (topic 18) + 6 (topic 19) + 6 (topic 20) + 6 (topic 21) + 6 (topic 22) + 6 (topic 23) + 6 (topic 24) + 6 (topic 25) + 7 (topic 26) + 8 (topic 27) + 8 (topic 28) + 8 (topic 29).
    expect(container.querySelectorAll('input').length).toBeGreaterThanOrEqual(143)
  })

  it('renders topic 6’s 12-question MCQ, every question valid with exactly 4 options, and answering really works', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })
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

  it('renders topic 7 (محور اعداد) with its 7 figures, distance formula and a working 14-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // Seven ::numberline figures in topic 7 (then 7 in topic 8, 8 in topic 9, 8 in topic 10, 6 in topic 12, 6 in topic 13, 6 in topic 14, 7 in topic 15, 7 in topic 16, 7 in topic 17, 7 in topic 18, 8 in topic 19, 8 in topic 20, 10 in topic 21, 10 in topic 22, 10 in topic 23, 8 in topic 24, 8 in topic 25, 10 in topic 26, 7 in topic 27, 8 in topic 28, 8 in topic 29).
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(171)
    // The distance formula reaches MathJax.
    expect(container.querySelector('[data-latex="d(a,b)=|a-b|"]')).not.toBeNull()

    // Topic-7 questions are the middle 14 and every one is valid (4 options, answerable).
    const topic7 = mcqQuestions().slice(12, 26)
    expect(topic7).toHaveLength(14)
    for (const question of topic7) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۴ سؤال')

    // The distance question (local index 9): wrong pick «۱ واحد» → wrong feedback with the review topic.
    const distance = topic7[9]
    click(optionsOf(distance)[0])
    expect(distance.dataset.status).toBe('wrong')
    expect(optionsOf(distance)[0].dataset.state).toBe('wrong')
    expect(optionsOf(distance)[1].dataset.state).toBe('correct')
    expect(distance.textContent).toContain('فاصلهٔ دو عدد روی محور')

    // The √2 question (local index 12): correct pick «بین ۱ و ۲» → correct feedback.
    const irrational = topic7[12]
    click(optionsOf(irrational)[1])
    expect(irrational.dataset.status).toBe('correct')
    expect(irrational.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 8 (مقایسه و مرتب‌سازی اعداد) with a working 15-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The fraction-comparison display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues).toContain('\\frac{2}{5}<\\frac{4}{5}')

    // Topic-8 questions are questions 27–41 and every one is valid (4 options, answerable).
    const topic8 = mcqQuestions().slice(26, 41)
    expect(topic8).toHaveLength(15)
    for (const question of topic8) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۵ سؤال')

    // Fraction comparison (local index 7): wrong pick → wrong feedback with the review topic.
    const fraction = topic8[7]
    click(optionsOf(fraction)[0])
    expect(fraction.dataset.status).toBe('wrong')
    expect(optionsOf(fraction)[0].dataset.state).toBe('wrong')
    expect(optionsOf(fraction)[1].dataset.state).toBe('correct')
    expect(fraction.textContent).toContain('مقایسه کسرها')

    // Radical question (local index 13): correct pick «√۵ بزرگ‌تر از ۲» → correct feedback.
    const radical = topic8[13]
    click(optionsOf(radical)[1])
    expect(radical.dataset.status).toBe('correct')
    expect(radical.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 9 (اعداد طبیعی) with a working 17-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The division-with-remainder display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('a=bq+r'))).toBe(true)

    // Topic-9 questions are questions 42–58 and every one is valid (4 options, answerable).
    const topic9 = mcqQuestions().slice(41, 58)
    expect(topic9).toHaveLength(17)
    for (const question of topic9) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۷ سؤال')

    // Zero-convention question (local index 0): wrong pick «۰» → wrong feedback with the review topic.
    const convention = topic9[0]
    click(optionsOf(convention)[0])
    expect(convention.dataset.status).toBe('wrong')
    expect(optionsOf(convention)[0].dataset.state).toBe('wrong')
    expect(optionsOf(convention)[1].dataset.state).toBe('correct')
    expect(convention.textContent).toContain('قرارداد صفر در اعداد طبیعی')

    // Parentheses question (local index 12): correct pick «۱۴» → correct feedback.
    const parentheses = topic9[12]
    click(optionsOf(parentheses)[1])
    expect(parentheses.dataset.status).toBe('correct')
    expect(parentheses.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 10 (اعداد صحیح) with a working 16-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The subtraction-as-adding-the-opposite display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('a-b=a+(-b)'))).toBe(true)

    // Topic-10 questions are questions 59–74 and every one is valid (4 options, answerable).
    const topic10 = mcqQuestions().slice(58, 74)
    expect(topic10).toHaveLength(16)
    for (const question of topic10) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۶ سؤال')

    // Integer-recognition question (local index 0): wrong pick «۲٫۵» → wrong feedback with the review topic.
    const recognition = topic10[0]
    click(optionsOf(recognition)[0])
    expect(recognition.dataset.status).toBe('wrong')
    expect(optionsOf(recognition)[0].dataset.state).toBe('wrong')
    expect(optionsOf(recognition)[1].dataset.state).toBe('correct')
    expect(recognition.textContent).toContain('تعریف اعداد صحیح')

    // Negative-times-negative question (local index 10): correct pick «‎+۱۲‎» → correct feedback.
    const product = topic10[10]
    click(optionsOf(product)[1])
    expect(product.dataset.status).toBe('correct')
    expect(product.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 12 (ضرب و تقسیم) with a working 16-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The fraction-multiplication display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('\\frac{ac}{bd}'))).toBe(true)

    // Topic-12 questions are questions 75–90 and every one is valid (4 options, answerable).
    const topic12 = mcqQuestions().slice(74, 90)
    expect(topic12).toHaveLength(16)
    for (const question of topic12) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۶ سؤال')

    // Repeated-addition question (local index 0): wrong pick «‎۴+۵‎» → wrong feedback with the review topic.
    const repeated = topic12[0]
    click(optionsOf(repeated)[0])
    expect(repeated.dataset.status).toBe('wrong')
    expect(optionsOf(repeated)[0].dataset.state).toBe('wrong')
    expect(optionsOf(repeated)[1].dataset.state).toBe('correct')
    expect(repeated.textContent).toContain('مفهوم ضرب')

    // Order-of-operations-with-power question (local index 14): correct pick «۱۴» → correct feedback.
    const order = topic12[14]
    click(optionsOf(order)[1])
    expect(order.dataset.status).toBe('correct')
    expect(order.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 13 (ترتیب انجام عملیات) with a working 16-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The parenthesised-vs-not display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('\\times4=14'))).toBe(true)

    // Topic-13 questions are questions 91–106 and every one is valid (4 options, answerable).
    const topic13 = mcqQuestions().slice(90, 106)
    expect(topic13).toHaveLength(16)
    for (const question of topic13) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۶ سؤال')

    // First-step question (local index 0): wrong pick «جمع» → wrong feedback with the review topic.
    const firstStep = topic13[0]
    click(optionsOf(firstStep)[0])
    expect(firstStep.dataset.status).toBe('wrong')
    expect(optionsOf(firstStep)[0].dataset.state).toBe('wrong')
    expect(optionsOf(firstStep)[1].dataset.state).toBe('correct')
    expect(firstStep.textContent).toContain('چرا ترتیب عملیات مهم است؟')

    // Nested-brackets question (local index 5): correct pick «۲۲» → correct feedback.
    const nested = topic13[5]
    click(optionsOf(nested)[1])
    expect(nested.dataset.status).toBe('correct')
    expect(nested.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 14 (پرانتز و عبارت‌های عددی) with a working 16-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The radical-grouping display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('\\sqrt{25}=5'))).toBe(true)

    // Topic-14 questions are questions 107–122 and every one is valid (4 options, answerable).
    const topic14 = mcqQuestions().slice(106, 122)
    expect(topic14).toHaveLength(16)
    for (const question of topic14) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۶ سؤال')

    // Definition question (local index 0): wrong pick «‎۳x+۲‎» → wrong feedback with the review topic.
    const definition = topic14[0]
    click(optionsOf(definition)[0])
    expect(definition.dataset.status).toBe('wrong')
    expect(optionsOf(definition)[0].dataset.state).toBe('wrong')
    expect(optionsOf(definition)[1].dataset.state).toBe('correct')
    expect(definition.textContent).toContain('عبارت عددی چیست؟')

    // Simple-brackets question (local index 2): correct pick «۳۰» → correct feedback.
    const simple = topic14[2]
    click(optionsOf(simple)[0])
    expect(simple.dataset.status).toBe('correct')
    expect(simple.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 15 (بخش‌پذیری) with a working 16-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The divisibility-notation display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('3\\mid12'))).toBe(true)

    // Topic-15 questions are questions 123–138 and every one is valid (4 options, answerable).
    const topic15 = mcqQuestions().slice(122, 138)
    expect(topic15).toHaveLength(16)
    for (const question of topic15) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۶ سؤال')

    // Symbol-meaning question (local index 0): wrong pick «۱۲ بر ۳ بخش‌پذیر است» is actually the
    // correct one, so pick a distractor instead: option 1 → wrong feedback with the review topic.
    const symbol = topic15[0]
    click(optionsOf(symbol)[1])
    expect(symbol.dataset.status).toBe('wrong')
    expect(optionsOf(symbol)[1].dataset.state).toBe('wrong')
    expect(optionsOf(symbol)[0].dataset.state).toBe('correct')
    expect(symbol.textContent).toContain('مفهوم بخش‌پذیری')

    // Rule-of-3 question (local index 5): correct pick «‎$213$‎» (option 3) → correct feedback.
    const rule3 = topic15[5]
    click(optionsOf(rule3)[2])
    expect(rule3.dataset.status).toBe('correct')
    expect(rule3.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 16 (مضرب و مقسوم‌علیه) with a working 16-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The gcd×lcm relation display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('\\gcd(a,b)'))).toBe(true)

    // Topic-16 questions are questions 139–154 and every one is valid (4 options, answerable).
    const topic16 = mcqQuestions().slice(138, 154)
    expect(topic16).toHaveLength(16)
    for (const question of topic16) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۶ سؤال')

    // Multiple-definition question (local index 0): wrong pick «‎$32$‎» → wrong feedback with the review topic.
    const definition = topic16[0]
    click(optionsOf(definition)[0])
    expect(definition.dataset.status).toBe('wrong')
    expect(optionsOf(definition)[0].dataset.state).toBe('wrong')
    expect(optionsOf(definition)[1].dataset.state).toBe('correct')
    expect(definition.textContent).toContain('تعریف مضرب')

    // Gcd/lcm-relation question (local index 11): correct pick «‎$72$‎» (option 3) → correct feedback.
    const relation = topic16[11]
    click(optionsOf(relation)[2])
    expect(relation.dataset.status).toBe('correct')
    expect(relation.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 17 (اعداد اول و مرکب) with a working 16-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The divisor-count display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('(a+1)\\cdot(b+1)\\cdot(c+1)'))).toBe(true)

    // Topic-17 questions are questions 155–170 and every one is valid (4 options, answerable).
    const topic17 = mcqQuestions().slice(154, 170)
    expect(topic17).toHaveLength(16)
    for (const question of topic17) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۶ سؤال')

    // Prime-definition question (local index 0): wrong pick «عدد اول…» (option 2) → wrong feedback with the review topic.
    const definition = topic17[0]
    click(optionsOf(definition)[1])
    expect(definition.dataset.status).toBe('wrong')
    expect(optionsOf(definition)[1].dataset.state).toBe('wrong')
    expect(optionsOf(definition)[0].dataset.state).toBe('correct')
    expect(definition.textContent).toContain('تعریف عدد اول')

    // The 91-trap question (local index 6): correct pick «مرکب است، چون ۹۱=۷×۱۳» → correct feedback.
    const trap91 = topic17[6]
    click(optionsOf(trap91)[0])
    expect(trap91.dataset.status).toBe('correct')
    expect(trap91.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 18 (ب.م.م و ک.م.م) with a working 16-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The gcd×lcm=a×b relation display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('operatorname{lcm}(a,b)=a'))).toBe(true)

    // Topic-18 questions are questions 171–186 and every one is valid (4 options, answerable).
    const topic18 = mcqQuestions().slice(170, 186)
    expect(topic18).toHaveLength(16)
    for (const question of topic18) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۶ سؤال')

    // Gcd-definition question (local index 0): wrong pick (option 2, the lcm definition) → wrong feedback with the review topic.
    const definition = topic18[0]
    click(optionsOf(definition)[1])
    expect(definition.dataset.status).toBe('wrong')
    expect(optionsOf(definition)[1].dataset.state).toBe('wrong')
    expect(optionsOf(definition)[0].dataset.state).toBe('correct')
    expect(definition.textContent).toContain('تعریف ب.م.م')

    // Applied-gcd rope question (local index 14): correct pick «‎$18$‎» (option 2) → correct feedback.
    const rope = topic18[14]
    click(optionsOf(rope)[1])
    expect(rope.dataset.status).toBe('correct')
    expect(rope.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 19 (مفهوم کسر) with a working 16-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The fraction-definition display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('frac{a}{b}'))).toBe(true)

    // Topic-19 questions are questions 187–202 and every one is valid (4 options, answerable).
    const topic19 = mcqQuestions().slice(186, 202)
    expect(topic19).toHaveLength(16)
    for (const question of topic19) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۶ سؤال')

    // Numerator/denominator question (local index 0): wrong pick (option 2, the numerator's meaning) → wrong feedback with the review topic.
    const definition = topic19[0]
    click(optionsOf(definition)[1])
    expect(definition.dataset.status).toBe('wrong')
    expect(optionsOf(definition)[1].dataset.state).toBe('wrong')
    expect(optionsOf(definition)[0].dataset.state).toBe('correct')
    expect(definition.textContent).toContain('صورت و مخرج')

    // Mixed-number question (local index 12): correct pick «‎$2\frac13$‎» (option 3) → correct feedback.
    const mixed = topic19[12]
    click(optionsOf(mixed)[2])
    expect(mixed.dataset.status).toBe('correct')
    expect(mixed.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 20 (صورت و مخرج کسر) with a working 16-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The fraction-structure display formula (with b≠0) reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('qquad'))).toBe(true)

    // Topic-20 questions are questions 203–218 and every one is valid (4 options, answerable).
    const topic20 = mcqQuestions().slice(202, 218)
    expect(topic20).toHaveLength(16)
    for (const question of topic20) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۶ سؤال')

    // Numerator-meaning question (local index 0): wrong pick (option 1, the denominator's meaning) → wrong feedback with the review topic.
    const definition = topic20[0]
    click(optionsOf(definition)[0])
    expect(definition.dataset.status).toBe('wrong')
    expect(optionsOf(definition)[0].dataset.state).toBe('wrong')
    expect(optionsOf(definition)[1].dataset.state).toBe('correct')
    expect(definition.textContent).toContain('معنای صورت')

    // Applied pizza question (local index 14): correct pick «‎$\frac35$‎ پیتزا» → correct feedback.
    const pizza = topic20[14]
    click(optionsOf(pizza)[0])
    expect(pizza.dataset.status).toBe('correct')
    expect(pizza.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 21 (کسرهای مساوی) with a working 16-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The multiplication-rule display formula (with b≠0, k≠0) reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('qquad'))).toBe(true)

    // Topic-21 questions are questions 219–234 and every one is valid (4 options, answerable).
    const topic21 = mcqQuestions().slice(218, 234)
    expect(topic21).toHaveLength(16)
    for (const question of topic21) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۶ سؤال')

    // Definition question (local index 0): wrong pick (option 1, identical numerator/denominator) → wrong feedback naming the key idea (equal value).
    const definition = topic21[0]
    click(optionsOf(definition)[0])
    expect(definition.dataset.status).toBe('wrong')
    expect(optionsOf(definition)[0].dataset.state).toBe('wrong')
    expect(optionsOf(definition)[1].dataset.state).toBe('correct')
    expect(definition.textContent).toContain('مقدار')

    // Applied pizza question (local index 14): correct pick «‎$\frac12$‎ پیتزا» → correct feedback.
    const pizza = topic21[14]
    click(optionsOf(pizza)[0])
    expect(pizza.dataset.status).toBe('correct')
    expect(pizza.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 22 (ساده‌کردن کسر) with a working 16-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The gcd display formula (with b≠0) reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('gcd'))).toBe(true)

    // Topic-22 questions are questions 235–250 and every one is valid (4 options, answerable).
    const topic22 = mcqQuestions().slice(234, 250)
    expect(topic22).toHaveLength(16)
    for (const question of topic22) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۶ سؤال')

    // Definition question (local index 0): wrong pick (option 1, shrinking the value) → wrong feedback with the review topic.
    const definition = topic22[0]
    click(optionsOf(definition)[0])
    expect(definition.dataset.status).toBe('wrong')
    expect(optionsOf(definition)[0].dataset.state).toBe('wrong')
    expect(optionsOf(definition)[1].dataset.state).toBe('correct')
    expect(definition.textContent).toContain('مقدار')

    // Applied bottle question (local index 14): correct pick «‎$\frac13$‎ بطری» → correct feedback.
    const bottle = topic22[14]
    click(optionsOf(bottle)[0])
    expect(bottle.dataset.status).toBe('correct')
    expect(bottle.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 23 (مقایسه کسرها) with a working 16-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The cross-multiplication display formula (with positive denominators) reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('qquad'))).toBe(true)

    // Topic-23 questions are the last 16 and every one is valid (4 options, answerable).
    const topic23 = mcqQuestions().slice(250, 266)
    expect(topic23).toHaveLength(16)
    for (const question of topic23) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۶ سؤال')

    // Sign-reading question (local index 0): wrong pick (option 1, reversed meaning) → wrong feedback, correct option is index 1.
    const definition = topic23[0]
    click(optionsOf(definition)[0])
    expect(definition.dataset.status).toBe('wrong')
    expect(optionsOf(definition)[0].dataset.state).toBe('wrong')
    expect(optionsOf(definition)[1].dataset.state).toBe('correct')
    expect(definition.textContent).toContain('بزرگ‌تر')

    // Applied score question (local index 14): correct pick «علی» → correct feedback.
    const score = topic23[14]
    click(optionsOf(score)[0])
    expect(score.dataset.status).toBe('correct')
    expect(score.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 24 (جمع و تفریق کسر) with a working 16-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The same-denominator addition display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('\\frac{2+3}{7}'))).toBe(true)

    // Topic-24 questions are the last 16 and every one is valid (4 options, answerable).
    const topic24 = mcqQuestions().slice(266, 282)
    expect(topic24).toHaveLength(16)
    for (const question of topic24) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۶ سؤال')

    // Same-denominator addition (local index 0): wrong pick (option 0, denominators added) → wrong feedback, correct option is index 1.
    const definition = topic24[0]
    click(optionsOf(definition)[0])
    expect(definition.dataset.status).toBe('wrong')
    expect(optionsOf(definition)[0].dataset.state).toBe('wrong')
    expect(optionsOf(definition)[1].dataset.state).toBe('correct')
    expect(definition.textContent).toContain('هفتم')

    // Final simplification question (local index 15): correct pick «۱ و ۱/۶» → correct feedback.
    const finalQ = topic24[15]
    click(optionsOf(finalQ)[2])
    expect(finalQ.dataset.status).toBe('correct')
    expect(finalQ.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 25 (ضرب و تقسیم کسر) with a working 16-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The multiplication-rule display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('\\frac{a}{b}'))).toBe(true)

    // Topic-25 questions are the last 16 and every one is valid (4 options, answerable).
    const topic25 = mcqQuestions().slice(282, 298)
    expect(topic25).toHaveLength(16)
    for (const question of topic25) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۶ سؤال')

    // Basic multiplication (local index 0): wrong pick (option 0, added denominators) → wrong feedback, correct option is index 1.
    const definition = topic25[0]
    click(optionsOf(definition)[0])
    expect(definition.dataset.status).toBe('wrong')
    expect(optionsOf(definition)[0].dataset.state).toBe('wrong')
    expect(optionsOf(definition)[1].dataset.state).toBe('correct')
    expect(definition.textContent).toContain('صورت‌ها در هم')

    // Inverse-of-zero question (local index 15): correct pick «۰/۵» → correct feedback.
    const inverseQ = topic25[15]
    click(optionsOf(inverseQ)[1])
    expect(inverseQ.dataset.status).toBe('correct')
    expect(inverseQ.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 26 (اعداد اعشاری) with a working 18-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The multiplication-rule justification (decimal denominators multiply) reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('360}{1000}'))).toBe(true)

    // Topic-26 questions are the last 18 and every one is valid (4 options, answerable).
    const topic26 = mcqQuestions().slice(298, 316)
    expect(topic26).toHaveLength(18)
    for (const question of topic26) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۸ سؤال')

    // Decimal-meaning question (local index 0): wrong pick (option 0, one decimal place) → wrong feedback, correct option is index 1.
    const definition = topic26[0]
    click(optionsOf(definition)[0])
    expect(definition.dataset.status).toBe('wrong')
    expect(optionsOf(definition)[0].dataset.state).toBe('wrong')
    expect(optionsOf(definition)[1].dataset.state).toBe('correct')
    expect(definition.textContent).toContain('هفت‌صدم')

    // Applied shopping question (local index 17): correct pick «۷٫۱» → correct feedback.
    const shopping = topic26[17]
    click(optionsOf(shopping)[2])
    expect(shopping.dataset.status).toBe('correct')
    expect(shopping.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 27 (عملیات اعداد اعشاری) with a working 20-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The subtraction-check formula (reverse operation) reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('6.27+3.75'))).toBe(true)

    // Topic-27 questions are the last 20 and every one is valid (4 options, answerable).
    const topic27 = mcqQuestions().slice(316, 336)
    expect(topic27).toHaveLength(20)
    for (const question of topic27) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۲۰ سؤال')

    // Column-addition question (local index 0): wrong pick → wrong feedback, correct option is index 1.
    const definition = topic27[0]
    click(optionsOf(definition)[0])
    expect(definition.dataset.status).toBe('wrong')
    expect(optionsOf(definition)[0].dataset.state).toBe('wrong')
    expect(optionsOf(definition)[1].dataset.state).toBe('correct')
    expect(definition.textContent).toContain('ستونی از راست')

    // Early-rounding question (local index 19): correct pick «۸» → correct feedback.
    const roundingQ = topic27[19]
    click(optionsOf(roundingQ)[2])
    expect(roundingQ.dataset.status).toBe('correct')
    expect(roundingQ.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 28 (تبدیل کسر به اعشار و برعکس) with a working 20-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The general recurring-decimal formula check reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('525'))).toBe(true)

    // Topic-28 questions are the last 20 and every one is valid (4 options, answerable).
    const topic28 = mcqQuestions().slice(336, 356)
    expect(topic28).toHaveLength(20)
    for (const question of topic28) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۲۰ سؤال')

    // Denominator-ten question (local index 0): wrong pick → wrong feedback, correct option is index 1.
    const definition = topic28[0]
    click(optionsOf(definition)[0])
    expect(definition.dataset.status).toBe('wrong')
    expect(optionsOf(definition)[0].dataset.state).toBe('wrong')
    expect(optionsOf(definition)[1].dataset.state).toBe('correct')
    expect(definition.textContent).toContain('یک رقمِ اعشار داریم')

    // Prime-factor-law question (local index 19): correct pick → correct feedback.
    const lawQ = topic28[19]
    click(optionsOf(lawQ)[2])
    expect(lawQ.dataset.status).toBe('correct')
    expect(lawQ.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 29 (نسبت) with a working 20-question quiz', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(376), { timeout: 60000 })

    // The map-scale multiplication reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('150000'))).toBe(true)

    // Topic-29 questions are the last 20 and every one is valid (4 options, answerable).
    const topic29 = mcqQuestions().slice(356)
    expect(topic29).toHaveLength(20)
    for (const question of topic29) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۲۰ سؤال')

    // Ratio-definition question (local index 0): wrong pick → wrong feedback, correct option is index 1.
    const definition = topic29[0]
    click(optionsOf(definition)[0])
    expect(definition.dataset.status).toBe('wrong')
    expect(optionsOf(definition)[0].dataset.state).toBe('wrong')
    expect(optionsOf(definition)[1].dataset.state).toBe('correct')
    expect(definition.textContent).toContain('پیش‌رو ۵ و پیرو ۸ است')

    // Ages-challenge question (local index 19): correct pick → correct feedback.
    const agesQ = topic29[19]
    click(optionsOf(agesQ)[2])
    expect(agesQ.dataset.status).toBe('correct')
    expect(agesQ.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders the two AI section buttons provided by the {ai} accordion', async () => {
    await renderArticle()
    await vi.waitFor(() => expect(container.textContent).toContain('هنوز متوجه نشدم؛ ادامه آموزش با هوش مصنوعی'), {
      timeout: 60000,
    })
    expect(container.textContent).toContain('خلاصه این مبحث')
    // Every accordion carries the pair: twenty-three of each label in the article now (topics 6, 7, 8, 9, 10, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29).
    const buttons = Array.from(container.querySelectorAll('button'))
    const countLabel = (label: string) => buttons.filter((b) => b.textContent?.includes(label)).length
    expect(countLabel('هنوز متوجه نشدم؛ ادامه آموزش با هوش مصنوعی')).toBe(23)
    expect(countLabel('خلاصه این مبحث')).toBe(23)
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
