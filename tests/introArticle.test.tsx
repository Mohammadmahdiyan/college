// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MarkdownRenderer } from '../src/components/MarkdownRenderer'
import { AiSectionButtons } from '../src/components/AiSectionButtons'
import { buildContinuePrompt, buildSummarizePrompt } from '../src/lib/aiSection'
import { revealUnmountedLazy } from '../src/lib/lazyMount'

/**
 * Guards the basicMath/intro course: the hub article (intro/index.md) linking the
 * 49 topic articles (intro/<slug>/index.md; first «مفهوم مجهول و متغیر» … last «میانگین»).
 * Each topic article carries its own lessons, solved examples, exercises, the typed
 * fill-in quiz, the MCQ set (each question exactly 4 options, each valid) and, through
 * the `ai: true` frontmatter, the two AI section buttons shown under the article body.
 *
 * Spoiler panels mount lazily on first open (src/lib/lazyMount.ts), so `renderTopic`
 * reveals every block first — the same way a deep link does — before asserting content.
 */

vi.setConfig({ testTimeout: 60000 })

const TOPIC_SLUGS = [
  'unknown-variable',
  'number-line',
  'comparing-numbers',
  'natural-numbers',
  'integers',
  'multiplication-division',
  'order-of-operations',
  'parentheses-expressions',
  'divisibility',
  'multiples-divisors',
  'prime-composite',
  'gcd-lcm',
  'fraction-concept',
  'numerator-denominator',
  'equivalent-fractions',
  'simplifying-fractions',
  'comparing-fractions',
  'adding-subtracting-fractions',
  'multiplying-dividing-fractions',
  'decimals',
  'decimal-operations',
  'fraction-decimal-conversion',
  'ratio',
  'proportion',
  'proportion-problems',
  'percent',
  'percent-of-number',
  'percent-increase-decrease',
  'power-concept',
  'base-exponent',
  'squares-cubes',
  'exponent-laws',
  'square-root-concept',
  'perfect-squares',
  'square-cube-roots',
  'point-line-ray',
  'line-segment',
  'angle-types',
  'angle-measurement',
  'triangles',
  'square-rectangle',
  'polygons',
  'circle',
  'perimeter-area',
  'simple-volume',
  'data-information',
  'statistical-table',
  'charts',
  'mean',
  'rational-numbers',
  'irrational-numbers',
  'real-numbers',
  'absolute-value',
  'comparing-negative-positive',
  'integer-powers',
  'negative-zero-powers',
  'power-laws',
  'simplifying-radicals',
  'concept-of-variable',
  'concept-of-coefficient',
  'algebraic-term',
  'algebraic-expression',
  'like-terms',
  'simplifying-algebraic-expressions',
  'distributive-property',
  'multiplying-algebraic-expressions',
  'substituting-numbers',
  'evaluating-algebraic-expressions',
  'equality-concept',
  'equation-concept',
  'unknown-concept',
  'solving-one-unknown-equations',
  'multi-step-equations',
  'equations-with-parentheses',
  'equations-with-fractions',
  'checking-equation-solutions',
] as const

const HUB_FILE = 'content/sem1/basicMath/intro/index.md'

function bodyOf(file: string): string {
  return readFileSync(file, 'utf8').replace(/^---[\s\S]*?\n---\n/, '')
}

/** Every directive fence in the file must open and close in balance (no leaked or missing closer). */
function expectBalancedFences(text: string, label: string): void {
  const OPEN = /^(\s{0,3})(:{3,})(?=[A-Za-z])/
  const CLOSE = /^(\s{0,3})(:{3,})[ \t]*\r?$/
  const CODE_FENCE = /^\s{0,3}(`{3,}|~{3,})/
  let depth = 0
  let codeFence: string | null = null
  for (const line of text.split('\n')) {
    const marker = line.match(CODE_FENCE)?.[1]
    if (marker) {
      if (codeFence === null) codeFence = marker
      else if (marker[0] === codeFence[0] && marker.length >= codeFence.length && line.trim() === codeFence) codeFence = null
      continue
    }
    if (codeFence !== null) continue
    if (OPEN.test(line)) depth += 1
    else if (CLOSE.test(line)) depth -= 1
    expect(depth, label).toBeGreaterThanOrEqual(0)
  }
  expect(depth, `${label}: unclosed directive fence`).toBe(0)
}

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

async function renderShell(markdown: string): Promise<void> {
  await act(async () => {
    // The article title heading renders a HeadingLink, which needs a Router.
    root.render(
      <MemoryRouter>
        <MarkdownRenderer markdown={markdown} />
      </MemoryRouter>,
    )
  })
}

/**
 * Spoiler panels mount lazily on first open (see src/lib/lazyMount.ts), so right after
 * the render only the eager blocks are in the DOM. Mount everything the way a deep link does —
 * layer by layer, since blocks nested inside a just-mounted block enter the DOM a render later.
 */
async function mountAllLazyContent(): Promise<void> {
  await vi.waitFor(
    () =>
      expect(
        container.querySelector('[data-mcq-question]') ??
          container.querySelector('[data-latex]') ??
          container.querySelector('input'),
      ).not.toBeNull(),
    { timeout: 60000 },
  )
  for (let depth = 0; depth < 10 && container.querySelector('[data-lazy-unmounted]'); depth++) {
    await act(async () => {
      revealUnmountedLazy(container)
    })
  }
}

async function renderMarkdown(markdown: string): Promise<void> {
  await renderShell(markdown)
  await mountAllLazyContent()
}

async function renderTopic(slug: (typeof TOPIC_SLUGS)[number]): Promise<void> {
  await renderMarkdown(bodyOf(`content/sem1/basicMath/intro/${slug}/index.md`))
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

describe('basicMath/intro course articles', () => {
  it('has a hub article linking every topic in course order and carrying no heavy content', async () => {
    await renderShell(bodyOf(HUB_FILE))
    // The hub has no lazy blocks: its links are the whole page.
    await vi.waitFor(
      () =>
        expect(container.querySelectorAll('a[href^="/media/sem1/basicMath/intro/"]')).toHaveLength(TOPIC_SLUGS.length),
      { timeout: 60000 },
    )
    const hrefs = Array.from(container.querySelectorAll<HTMLAnchorElement>('a[href^="/media/sem1/basicMath/intro/"]')).map(
      (anchor) => anchor.getAttribute('href'),
    )
    expect(hrefs).toEqual(TOPIC_SLUGS.map((slug) => `/media/sem1/basicMath/intro/${slug}`))
    // The hub is only a table of contents: the migration's whole point is that none of the
    // course weight (questions, figures, formulas, quiz inputs) loads here.
    expect(mcqQuestions()).toHaveLength(0)
    expect(container.querySelectorAll('input')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelector('[data-latex]')).toBeNull()
    expect(container.textContent).not.toContain(':::')
  })

  it('gives every topic its own article file: ai flag, title heading, hub back-link, balanced fences', () => {
    for (const slug of TOPIC_SLUGS) {
      const text = readFileSync(`content/sem1/basicMath/intro/${slug}/index.md`, 'utf8')
      expect(text, slug).toContain('\nai: true\n')
      expect(text, slug).toMatch(/^# /m)
      expect(text, slug).not.toContain(':::item')
      expect(text, slug).not.toContain(':::accordion')
      expect(text, slug).toContain('](/media/sem1/basicMath/intro)')
      // Topic 6 keeps its own teaching sections and mcquiz.
      if (slug === 'unknown-variable') {
        expect(text, slug).toContain('آزمون مفهوم مجهول و متغیر')
        expect(text, slug).toContain('تفاوت مجهول و متغیر')
      }
      expectBalancedFences(text, slug)
    }
    expectBalancedFences(readFileSync(HUB_FILE, 'utf8'), 'hub')
  })

  it('renders MathJax formulas and the typed fill-in quiz', async () => {
    await renderTopic('unknown-variable')
    await vi.waitFor(() => expect(container.querySelector('[data-latex="3x+4"]')).not.toBeNull(), {
      timeout: 60000,
    })
    expect(container.querySelector('[data-latex="2x+7"]')).not.toBeNull()
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues).toContain('\\dfrac{x}{2}')
    // :::quiz renders one input per question: 5 in topic 6 (143 across the whole course;
    // each topic article pins its own count in its test below).
    expect(container.querySelectorAll('input')).toHaveLength(5)
  })

  it('renders topic 6’s 12-question MCQ, every question valid with exactly 4 options, and answering really works', async () => {
    await renderTopic('unknown-variable')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')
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
    await renderTopic('number-line')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(14), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Seven ::numberline figures in this topic article.
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(7)
    // The distance formula reaches MathJax.
    expect(container.querySelector('[data-latex="d(a,b)=|a-b|"]')).not.toBeNull()

    // Every question of this article is valid (4 options, answerable).
    const topic7 = mcqQuestions()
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
    await renderTopic('comparing-numbers')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(15), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The fraction-comparison display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues).toContain('\\frac{2}{5}<\\frac{4}{5}')

    // Every question of this article is valid (4 options, answerable).
    const topic8 = mcqQuestions()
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
    await renderTopic('natural-numbers')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(17), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The division-with-remainder display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('a=bq+r'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic9 = mcqQuestions()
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
    await renderTopic('integers')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(16), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The subtraction-as-adding-the-opposite display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('a-b=a+(-b)'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic10 = mcqQuestions()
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
    await renderTopic('multiplication-division')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(16), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The fraction-multiplication display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('\\frac{ac}{bd}'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic12 = mcqQuestions()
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
    await renderTopic('order-of-operations')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(16), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The parenthesised-vs-not display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('\\times4=14'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic13 = mcqQuestions()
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
    await renderTopic('parentheses-expressions')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(16), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The radical-grouping display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('\\sqrt{25}=5'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic14 = mcqQuestions()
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
    await renderTopic('divisibility')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(16), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The divisibility-notation display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('3\\mid12'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic15 = mcqQuestions()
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
    await renderTopic('multiples-divisors')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(16), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The gcd×lcm relation display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('\\gcd(a,b)'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic16 = mcqQuestions()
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
    await renderTopic('prime-composite')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(16), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The divisor-count display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('(a+1)\\cdot(b+1)\\cdot(c+1)'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic17 = mcqQuestions()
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
    await renderTopic('gcd-lcm')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(16), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The gcd×lcm=a×b relation display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('operatorname{lcm}(a,b)=a'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic18 = mcqQuestions()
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
    await renderTopic('fraction-concept')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(16), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The fraction-definition display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('frac{a}{b}'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic19 = mcqQuestions()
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
    await renderTopic('numerator-denominator')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(16), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The fraction-structure display formula (with b≠0) reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('qquad'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic20 = mcqQuestions()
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
    await renderTopic('equivalent-fractions')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(16), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The multiplication-rule display formula (with b≠0, k≠0) reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('qquad'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic21 = mcqQuestions()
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
    await renderTopic('simplifying-fractions')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(16), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The gcd display formula (with b≠0) reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('gcd'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic22 = mcqQuestions()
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
    await renderTopic('comparing-fractions')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(16), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The cross-multiplication display formula (with positive denominators) reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('qquad'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic23 = mcqQuestions()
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
    await renderTopic('adding-subtracting-fractions')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(16), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The same-denominator addition display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('\\frac{2+3}{7}'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic24 = mcqQuestions()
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
    await renderTopic('multiplying-dividing-fractions')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(16), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The multiplication-rule display formula reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('\\frac{a}{b}'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic25 = mcqQuestions()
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
    await renderTopic('decimals')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(18), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The multiplication-rule justification (decimal denominators multiply) reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('360}{1000}'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic26 = mcqQuestions()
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
    await renderTopic('decimal-operations')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(20), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The subtraction-check formula (reverse operation) reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('6.27+3.75'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic27 = mcqQuestions()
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
    await renderTopic('fraction-decimal-conversion')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(20), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The general recurring-decimal formula check reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('525'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic28 = mcqQuestions()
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
    await renderTopic('ratio')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(20), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // The map-scale multiplication reached MathJax.
    const latexValues = Array.from(container.querySelectorAll('[data-latex]')).map((el) =>
      el.getAttribute('data-latex'),
    )
    expect(latexValues.some((value) => value?.includes('150000'))).toBe(true)

    // Every question of this article is valid (4 options, answerable).
    const topic29 = mcqQuestions()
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

  it('renders topic 30 (تناسب) with a working 20-question quiz', async () => {
    await renderTopic('proportion')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(20), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۲۰ سؤال')

    // The typed fill-in quiz renders its 8 inputs; the two number-line figures and the
    // three cartesian charts (direct, inverse, comparison) mount.
    expect(container.querySelectorAll('input')).toHaveLength(8)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(2)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(3)

    // Definition question (local index 0): wrong pick «جمعِ دو نسبت» → wrong feedback, correct is index 0.
    const definition = mcqQuestions()[0]
    click(optionsOf(definition)[1])
    expect(definition.dataset.status).toBe('wrong')
    expect(optionsOf(definition)[1].dataset.state).toBe('wrong')
    expect(optionsOf(definition)[0].dataset.state).toBe('correct')

    // Unknown-term question $x:8=3:12$ (local index 4): correct pick «۲» (index 1) → correct feedback.
    const unknown = mcqQuestions()[4]
    click(optionsOf(unknown)[1])
    expect(unknown.dataset.status).toBe('correct')
    expect(unknown.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
  })

  it('renders topic 31 (حل مسائل تناسب) with a working 20-question quiz', async () => {
    await renderTopic('proportion-problems')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(20), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۲۰ سؤال')

    // The typed fill-in quiz renders its 8 inputs; the map-scale and division
    // number lines and the direct/inverse comparison chart mount.
    expect(container.querySelectorAll('input')).toHaveLength(8)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(2)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(1)

    // Diagnosis question (local index 0): correct pick is the third option («معکوس»).
    const diagnosis = mcqQuestions()[0]
    click(optionsOf(diagnosis)[2])
    expect(diagnosis.dataset.status).toBe('correct')
    expect(diagnosis.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')

    // Inverse-trap question (local index 2): wrong pick is the direct-proportion trap «۳۷٫۵»;
    // the correct answer «۶» is the fourth option.
    const trap = mcqQuestions()[2]
    click(optionsOf(trap)[0])
    expect(trap.dataset.status).toBe('wrong')
    expect(optionsOf(trap)[0].dataset.state).toBe('wrong')
    expect(optionsOf(trap)[3].dataset.state).toBe('correct')
  })

  it('renders topic 32 (درصد) with a working 21-question quiz', async () => {
    await renderTopic('percent')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(21), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۲۱ سؤال')

    // The typed fill-in quiz renders its 8 inputs; the four number lines and the
    // three Cartesian figures (25% square, comparison bars, successive-discount bars) mount.
    expect(container.querySelectorAll('input')).toHaveLength(8)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(4)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(3)

    // Concept question (local index 0): correct pick is the second option («۴۰ قسمت از هر ۱۰۰ قسمت»).
    const concept = mcqQuestions()[0]
    click(optionsOf(concept)[1])
    expect(concept.dataset.status).toBe('correct')
    expect(concept.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')

    // Successive-discount trap (local index 15): wrong pick is the summed-discount trap «۷۰۰»;
    // the correct answer «۷۲۰» is the fourth option.
    const trap = mcqQuestions()[15]
    click(optionsOf(trap)[0])
    expect(trap.dataset.status).toBe('wrong')
    expect(optionsOf(trap)[0].dataset.state).toBe('wrong')
    expect(optionsOf(trap)[3].dataset.state).toBe('correct')
  })

  it('renders topic 33 (محاسبه درصد یک عدد) with a working 20-question quiz', async () => {
    await renderTopic('percent-of-number')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(20), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۲۰ سؤال')

    // The typed fill-in quiz renders its 8 inputs; the three number lines and the
    // two Cartesian figures (20% strip, mental-breakdown stacked bar) mount.
    expect(container.querySelectorAll('input')).toHaveLength(8)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(3)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(2)

    // Formula question (local index 0): correct pick is the second option (why we divide by 100).
    const formula = mcqQuestions()[0]
    click(optionsOf(formula)[1])
    expect(formula.dataset.status).toBe('correct')
    expect(formula.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')

    // Percent-of-percent trap (local index 18): wrong pick is the summed-percent trap «۶۳۰»;
    // the correct answer «۹۰» is the fourth option.
    const trap = mcqQuestions()[18]
    click(optionsOf(trap)[0])
    expect(trap.dataset.status).toBe('wrong')
    expect(optionsOf(trap)[0].dataset.state).toBe('wrong')
    expect(optionsOf(trap)[3].dataset.state).toBe('correct')
  })

  it('renders topic 34 (افزایش و کاهش درصدی) with a working 20-question quiz', async () => {
    await renderTopic('percent-increase-decrease')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(20), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۲۰ سؤال')

    // The typed fill-in quiz renders its 8 inputs; the two move number lines and the
    // four Cartesian figures (anatomy strip, discount bars, growth bars, step chart) mount.
    expect(container.querySelectorAll('input')).toHaveLength(8)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(2)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(4)

    // Numeric-vs-percent question (local index 0): correct pick is the second option («۶۰ هزار تومان و ۳۰٪»).
    const concept = mcqQuestions()[0]
    click(optionsOf(concept)[1])
    expect(concept.dataset.status).toBe('correct')
    expect(concept.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')

    // Cancel-out trap (local index 12): wrong pick is the «back to start» trap «۱۰۰۰»;
    // the correct answer «۹۶۰» is the third option.
    const trap = mcqQuestions()[12]
    click(optionsOf(trap)[0])
    expect(trap.dataset.status).toBe('wrong')
    expect(optionsOf(trap)[0].dataset.state).toBe('wrong')
    expect(optionsOf(trap)[2].dataset.state).toBe('correct')
  })

  it('renders topic 35 (مفهوم توان) with a working 20-question quiz', async () => {
    await renderTopic('power-concept')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(20), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۲۰ سؤال')

    // The typed fill-in quiz renders its 8 inputs; the sign number line and the four
    // Cartesian figures (3x3 square grid, cube sketch, doubling pattern, sign zigzag) mount.
    expect(container.querySelectorAll('input')).toHaveLength(8)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(1)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(4)

    // Definition question (local index 0): correct pick is the second option («2^3»).
    const definition = mcqQuestions()[0]
    click(optionsOf(definition)[1])
    expect(definition.dataset.status).toBe('correct')
    expect(definition.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')

    // Parenthesis trap (local index 14, −2^2): wrong pick is the «(−2)^2» value «۴»;
    // the correct answer «−۴» is the first option.
    const trap = mcqQuestions()[14]
    click(optionsOf(trap)[1])
    expect(trap.dataset.status).toBe('wrong')
    expect(optionsOf(trap)[1].dataset.state).toBe('wrong')
    expect(optionsOf(trap)[0].dataset.state).toBe('correct')
  })

it('renders topic 36 (پایه و نما) with a working 12-question quiz', async () => {
    await renderTopic('base-exponent')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; this article carries no figures.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)

    // Definition question (local index 0): correct pick is the second option («۶ و ۴»); the trap (index 2, 4^2) wrong-picks «۸».
    const definition = mcqQuestions()[0]
    click(optionsOf(definition)[1])
    expect(definition.dataset.status).toBe('correct')
    expect(definition.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')

    const trap = mcqQuestions()[2]
    click(optionsOf(trap)[0])
    expect(trap.dataset.status).toBe('wrong')
    expect(optionsOf(trap)[0].dataset.state).toBe('wrong')
    expect(optionsOf(trap)[1].dataset.state).toBe('correct')
  })

  it('renders topic 37 (توان دوم و سوم) with a working 12-question quiz', async () => {
    await renderTopic('squares-cubes')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; this article carries no figures.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)

    // Definition question (local index 0): correct pick is the second option («۳۶»); the trap (index 1, 2^3) wrong-picks «۴».
    const definition = mcqQuestions()[0]
    click(optionsOf(definition)[1])
    expect(definition.dataset.status).toBe('correct')
    expect(definition.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')

    const trap = mcqQuestions()[1]
    click(optionsOf(trap)[0])
    expect(trap.dataset.status).toBe('wrong')
    expect(optionsOf(trap)[0].dataset.state).toBe('wrong')
    expect(optionsOf(trap)[2].dataset.state).toBe('correct')
  })

  it('renders topic 38 (قوانین ابتدایی توان) with a working 12-question quiz', async () => {
    await renderTopic('exponent-laws')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; this article carries no figures.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)

    // Definition question (local index 0): correct pick is the second option (2^7); the trap (index 4, 2^3+2^2) wrong-picks «۳۲» (the «add exponents» trap).
    const definition = mcqQuestions()[0]
    click(optionsOf(definition)[1])
    expect(definition.dataset.status).toBe('correct')
    expect(definition.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')

    const trap = mcqQuestions()[4]
    click(optionsOf(trap)[0])
    expect(trap.dataset.status).toBe('wrong')
    expect(optionsOf(trap)[0].dataset.state).toBe('wrong')
    expect(optionsOf(trap)[1].dataset.state).toBe('correct')
  })

  it('renders topic 39 (مفهوم جذر) with a working 12-question quiz', async () => {
    await renderTopic('square-root-concept')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; this article carries no figures.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)

    // Definition question (local index 0): correct pick is the second option («۵»); the trap (index 1, √36) wrong-picks «۱۸» (the «divide by two» trap).
    const definition = mcqQuestions()[0]
    click(optionsOf(definition)[1])
    expect(definition.dataset.status).toBe('correct')
    expect(definition.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')

    const trap = mcqQuestions()[1]
    click(optionsOf(trap)[0])
    expect(trap.dataset.status).toBe('wrong')
    expect(optionsOf(trap)[0].dataset.state).toBe('wrong')
    expect(optionsOf(trap)[2].dataset.state).toBe('correct')
  })

  it('renders topic 40 (مربع کامل) with a working 12-question quiz', async () => {
    await renderTopic('perfect-squares')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; this article carries no figures.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)

    // Definition question (local index 0): correct pick is the third option («۱۲۱»); the trap (index 4, neighbours of 50) wrong-picks «بین ۳۶ و ۴۹».
    const definition = mcqQuestions()[0]
    click(optionsOf(definition)[2])
    expect(definition.dataset.status).toBe('correct')
    expect(definition.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')

    const trap = mcqQuestions()[4]
    click(optionsOf(trap)[0])
    expect(trap.dataset.status).toBe('wrong')
    expect(optionsOf(trap)[0].dataset.state).toBe('wrong')
    expect(optionsOf(trap)[2].dataset.state).toBe('correct')
  })

  it('renders topic 41 (ریشه دوم و سوم) with a working 12-question quiz', async () => {
    await renderTopic('square-cube-roots')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; this article carries no figures.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)

    // Definition question (local index 0): correct pick is the second option («۳»); the trap (index 3, √−25) wrong-picks «−۵».
    const definition = mcqQuestions()[0]
    click(optionsOf(definition)[1])
    expect(definition.dataset.status).toBe('correct')
    expect(definition.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')

    const trap = mcqQuestions()[3]
    click(optionsOf(trap)[0])
    expect(trap.dataset.status).toBe('wrong')
    expect(optionsOf(trap)[0].dataset.state).toBe('wrong')
    expect(optionsOf(trap)[3].dataset.state).toBe('correct')
  })

  it('renders topic 42 (نقطه، خط و نیم‌خط) with a working 12-question quiz and 3 geometry figure(s)', async () => {
    await renderTopic('point-line-ray')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(3)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 43 (پاره‌خط) with a working 12-question quiz and 1 geometry figure(s)', async () => {
    await renderTopic('line-segment')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(1)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 44 (انواع زاویه) with a working 12-question quiz and 4 geometry figure(s)', async () => {
    await renderTopic('angle-types')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(4)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 45 (اندازه‌گیری زاویه) with a working 12-question quiz and 1 geometry figure(s)', async () => {
    await renderTopic('angle-measurement')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(1)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 46 (مثلث و انواع آن) with a working 12-question quiz and 5 geometry figure(s)', async () => {
    await renderTopic('triangles')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(5)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 47 (مربع و مستطیل) with a working 12-question quiz and 2 geometry figure(s)', async () => {
    await renderTopic('square-rectangle')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(2)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 48 (چندضلعی‌ها) with a working 12-question quiz and 3 geometry figure(s)', async () => {
    await renderTopic('polygons')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(3)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 49 (دایره) with a working 12-question quiz and 3 geometry figure(s)', async () => {
    await renderTopic('circle')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(3)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 50 (محیط و مساحت) with a working 12-question quiz and 6 geometry figure(s)', async () => {
    await renderTopic('perimeter-area')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(6)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 51 (حجم اجسام ساده) with a working 12-question quiz and 3 geometry figure(s)', async () => {
    await renderTopic('simple-volume')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(3)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 52 (داده و اطلاعات) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('data-information')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 53 (جدول آماری) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('statistical-table')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 54 (نمودار) with a working 12-question quiz and 3 geometry figure(s)', async () => {
    await renderTopic('charts')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(3)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 55 (میانگین) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('mean')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 56 (اعداد گویا) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('rational-numbers')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(1)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 57 (اعداد گنگ) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('irrational-numbers')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(1)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 58 (اعداد حقیقی) with a working 12-question quiz and 1 geometry figure(s)', async () => {
    await renderTopic('real-numbers')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(1)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(1)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 59 (قدر مطلق) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('absolute-value')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(2)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 60 (مقایسه اعداد منفی و مثبت) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('comparing-negative-positive')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(2)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 61 (توان‌های صحیح) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('integer-powers')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 62 (توان منفی و توان صفر) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('negative-zero-powers')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 63 (قوانین توان‌ها) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('power-laws')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 64 (ساده‌سازی رادیکال) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('simplifying-radicals')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 65 (مفهوم متغیر) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('concept-of-variable')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 66 (مفهوم ضریب) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('concept-of-coefficient')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 67 (جمله جبری) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('algebraic-term')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 68 (عبارت جبری) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('algebraic-expression')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 69 (جمله‌های متشابه) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('like-terms')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 70 (ساده‌سازی عبارت جبری) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('simplifying-algebraic-expressions')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 71 (خاصیت توزیعی) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('distributive-property')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 72 (ضرب عبارت‌های جبری) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('multiplying-algebraic-expressions')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 73 (جای‌گذاری عدد در عبارت جبری) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('substituting-numbers')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 74 (محاسبه مقدار عددی عبارت) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('evaluating-algebraic-expressions')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 75 (مفهوم تساوی) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('equality-concept')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 76 (مفهوم معادله) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('equation-concept')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 77 (مفهوم مجهول) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('unknown-concept')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 78 (حل معادله یک‌مجهولی) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('solving-one-unknown-equations')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 79 (معادلات چندمرحله‌ای) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('multi-step-equations')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 80 (معادلات دارای پرانتز) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('equations-with-parentheses')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 81 (معادلات دارای کسر) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('equations-with-fractions')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders topic 82 (بررسی جواب معادله) with a working 12-question quiz and 0 geometry figure(s)', async () => {
    await renderTopic('checking-equation-solutions')
    await vi.waitFor(() => expect(mcqQuestions()).toHaveLength(12), { timeout: 60000 })
    expect(container.textContent).not.toContain(':::')

    // Every question of this article is valid (4 options, answerable).
    for (const question of mcqQuestions()) {
      expect(question.dataset.status).toBe('unanswered')
      expect(question.hasAttribute('data-mcq-invalid')).toBe(false)
      expect(optionsOf(question)).toHaveLength(4)
    }
    expect(container.textContent).toContain('از ۱۲ سؤال')

    // The typed fill-in quiz renders its 7 inputs; the article's geometry figures render publicly.
    expect(container.querySelectorAll('input')).toHaveLength(7)
    expect(container.querySelectorAll('[data-geometry-public]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-numberline]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-cartesian-public]')).toHaveLength(0)
  })

  it('renders the two AI section buttons shown under an ai:true topic article', async () => {
    // ArticlePage renders AiSectionButtons under the body of every `ai: true` article;
    // the component itself is what carries the pair.
    await act(async () => {
      root.render(
        <MemoryRouter>
          <AiSectionButtons title="۲۹. نسبت" text="متن نمونهٔ درس نسبت" />
        </MemoryRouter>,
      )
    })
    const buttons = Array.from(container.querySelectorAll('button'))
    const countLabel = (label: string) => buttons.filter((b) => b.textContent?.includes(label)).length
    expect(countLabel('هنوز متوجه نشدم؛ ادامه آموزش با هوش مصنوعی')).toBe(1)
    expect(countLabel('خلاصه این مبحث')).toBe(1)
    // With no assistant chosen yet, clicking opens the shared picker.
    const continueButton = buttons.find((b) => b.textContent?.includes('هنوز متوجه نشدم'))
    expect(continueButton).toBeDefined()
    click(continueButton as HTMLButtonElement)
    // The picker renders through a portal at the document root.
    expect(document.body.textContent).toContain('کدوم هوش مصنوعی رو ترجیح میدی؟')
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
