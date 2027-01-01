// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MarkdownRenderer } from '../src/components/MarkdownRenderer'
import { applyMathLineCentering, isStandaloneMathLine } from '../src/lib/mathLine.ts'
import { revealUnmountedLazy } from '../src/lib/lazyMount'

const F = (latex = 'x') => `<span class="md-formula" data-latex="${latex}"></span>`
const EDGE_OP = `<span class="md-formula-edge-op"> = </span>`

function el(html: string): Element {
  const holder = document.createElement('div')
  holder.innerHTML = html
  return holder.firstElementChild!
}

describe('isStandaloneMathLine', () => {
  it('centres a paragraph that is only a formula', () => {
    expect(isStandaloneMathLine(el(`<p>${F('x+3=8')}</p>`))).toBe(true)
    expect(isStandaloneMathLine(el(`<p>${F('2+5=7')}</p>`))).toBe(true)
  })

  it('centres a formula with a short Persian label', () => {
    expect(isStandaloneMathLine(el(`<p>${F('x')} = قیمت هر کیلو سیب</p>`))).toBe(true)
    expect(isStandaloneMathLine(el(`<p>${F('P =')}${EDGE_OP}محیط شکل</p>`))).toBe(true)
    // The ZWNJ compound «سیب‌زمینی» / «دانش‌آموزان» is one word.
    expect(isStandaloneMathLine(el(`<p>${F('x =')}${EDGE_OP}قیمت هر کیلو سیب‌زمینی</p>`))).toBe(true)
    expect(isStandaloneMathLine(el(`<p>${F('y =')}${EDGE_OP}تعداد دانش‌آموزان کلاس</p>`))).toBe(true)
    expect(isStandaloneMathLine(el(`<p>${F()} تعداد دانش‌آموزان کلاسِ مدرسهٔ ما</p>`))).toBe(true)
  })

  it('centres a formula with a short English label', () => {
    expect(isStandaloneMathLine(el(`<p>${F('P =')}${EDGE_OP}perimeter of this shape</p>`))).toBe(true)
    expect(isStandaloneMathLine(el(`<p>${F('a =')}${EDGE_OP}length of the rectangle</p>`))).toBe(true)
  })

  it('does not centre a formula that is part of a sentence', () => {
    expect(isStandaloneMathLine(el(`<p>برای محاسبه قیمت، مقدار ${F()} را در رابطه قرار می‌دهیم.</p>`))).toBe(false)
    expect(isStandaloneMathLine(el(`<p>در این مثال، ${F('x+3=8')} یک معادله است که باید حل شود.</p>`))).toBe(false)
    expect(isStandaloneMathLine(el(`<p>${F()} ابتدا مقدار مجهول را پیدا می‌کنیم و سپس پاسخ را بررسی می‌کنیم.</p>`))).toBe(false)
  })

  it('does not centre short text without a formula, or a short sentence with a period', () => {
    expect(isStandaloneMathLine(el(`<p>قیمت هر کیلو سیب</p>`))).toBe(false)
    expect(isStandaloneMathLine(el(`<p>پس ${F()} است.</p>`))).toBe(false)
  })

  it('respects the word boundary (six-word labels stay put)', () => {
    expect(isStandaloneMathLine(el(`<p>${F()} قیمت هر کیلو از این سیب‌ها</p>`))).toBe(false)
    expect(isStandaloneMathLine(el(`<p>${F()} number of students in the class</p>`))).toBe(false)
  })

  it('skips elements with nested block structure (their inner lines are judged themselves)', () => {
    const holder = document.createElement('div')
    holder.innerHTML = `<table><tbody><tr><td><p>${F()}</p>متن کوتاه</td></tr></tbody></table>`
    const td = holder.querySelector('td')!
    expect(isStandaloneMathLine(td)).toBe(false)
    expect(isStandaloneMathLine(td.querySelector('p')!)).toBe(true)
    expect(isStandaloneMathLine(el(`<li>${F()} برچسب<ul><li>زیرمورد</li></ul></li>`))).toBe(false)
  })
})

describe('applyMathLineCentering', () => {
  it('marks only the standalone lines in a container', () => {
    const holder = document.createElement('div')
    holder.innerHTML = [
      `<p>${F('x+3=8')}</p>`,
      `<p>در این مثال، ${F('x+3=8')} یک معادله است که باید حل شود.</p>`,
      `<table><tbody><tr><td>${F('2+5=7')}</td><td>توضیح کامل و بلند در یک سلول</td></tr></tbody></table>`,
    ].join('')
    applyMathLineCentering(holder)
    const marked = [...holder.querySelectorAll('.md-math-line')]
    expect(marked).toHaveLength(1)
    expect(marked[0].tagName).toBe('P')
    // Table cells are never centred, even when they hold only a formula.
    expect(holder.querySelectorAll('table .md-math-line')).toHaveLength(0)
  })
})

describe('applyMathLineCentering inside quizzes', () => {
  it('never marks quiz prompts, options or explanations, whatever they contain', () => {
    const holder = document.createElement('div')
    holder.innerHTML = [
      `<p>${F('x+3=8')}</p>`,
      '<div data-mcq-question>',
      `<div class="mcq-prompt"><p>${F('x+3=8')}</p></div>`,
      '<div role="radiogroup">',
      `<button data-mcq-option><span>۱</span><span><p>${F('x+3=8')}</p></span></button>`,
      `<button data-mcq-option><span>۲</span><span><p>فقط متن فارسی</p></span></button>`,
      `<button data-mcq-option><span>۳</span><span><p>گزینهٔ ${F('y')} همراه متن</p></span></button>`,
      `<button data-mcq-option><span>4</span><span><p>English option ${F('z=5')}</p></span></button>`,
      '</div>',
      `<div class="mcq-explanation"><p>توضیح با ${F('x')}</p></div>`,
      '</div>',
      '<section class="quiz-block">',
      `<div class="quiz-question-prompt"><p>${F('2+5=7')}</p></div>`,
      `<p>راهنمایی: ${F('x')}</p>`,
      '</section>',
    ].join('')
    // The classifier alone would centre these; the quiz exclusion must win.
    const formulaOnly = holder.querySelector('button[data-mcq-option] p')!
    expect(isStandaloneMathLine(formulaOnly)).toBe(true)

    applyMathLineCentering(holder)
    expect(holder.querySelectorAll('[data-mcq-question] .md-math-line')).toHaveLength(0)
    expect(holder.querySelectorAll('.quiz-block .md-math-line')).toHaveLength(0)
    expect(holder.querySelectorAll('.md-math-line')).toHaveLength(1)
    expect([...holder.querySelectorAll('.md-math-line')][0].querySelector('[data-latex]')?.getAttribute('data-latex')).toBe('x+3=8')
  })
})

describe('applyMathLineCentering inside tables and chat', () => {
  it('never marks table headers, cells or their inner paragraphs', () => {
    const holder = document.createElement('div')
    holder.innerHTML = [
      `<p>${F('x+3=8')}</p>`,
      '<table><thead><tr>',
      `<th>${F('sign')}</th><th>علامت عدد</th>`,
      '</tr></thead><tbody><tr>',
      `<td>منفی (${F('-')}</td>`,
      `<td>${F('2+5=7')}</td>`,
      `<td><p>${F('x')}</p>سه خانه چپِ صفر است</td>`,
      `<td>English ${F('z=5')}</td>`,
      '</tr></tbody></table>',
      `<div class="md-chat"><div class="md-chat-bubble"><div class="md-chat-text"><p>${F('x=5')}</p></div></div></div>`,
    ].join('')
    // The classifier alone would centre these cells; the exclusion must win.
    const signCell = [...holder.querySelectorAll('td')][0]
    expect(isStandaloneMathLine(signCell)).toBe(true)

    applyMathLineCentering(holder)
    expect(holder.querySelectorAll('table .md-math-line')).toHaveLength(0)
    expect(holder.querySelectorAll('.md-chat .md-math-line')).toHaveLength(0)
    expect(holder.querySelectorAll('.md-math-line')).toHaveLength(1)
  })
})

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

async function render(markdown: string): Promise<void> {
  await act(async () => {
    root.render(<MarkdownRenderer markdown={markdown} />)
  })
  for (let depth = 0; depth < 10 && container.querySelector('[data-lazy-unmounted]'); depth++) {
    await act(async () => {
      revealUnmountedLazy(container)
    })
  }
}

describe('MarkdownRenderer standalone math lines', () => {
  it('centres independent math lines but not formulas inside sentences', { timeout: 60000 }, async () => {
    await render(
      [
        '$x =$ قیمت هر کیلو سیب‌زمینی',
        '',
        '$y =$ تعداد دانش‌آموزان کلاس',
        '',
        '$x + 3 = 8$',
        '',
        'برای محاسبه قیمت، مقدار $x$ را در رابطه قرار می‌دهیم.',
        '',
        'در این مثال، $x + 3 = 8$ یک معادله است که باید حل شود.',
        '',
        '| عبارت | توضیح |',
        '| --- | --- |',
        '| $2 + 5 = 7$ | در این مثال، $x + 3 = 8$ یک معادله است. |',
      ].join('\n'),
    )

    await vi.waitFor(() => expect(container.querySelectorAll('p.md-math-line').length).toBe(3), { timeout: 30000 })
    const centred = [...container.querySelectorAll('p.md-math-line')].map((p) => p.textContent ?? '')
    expect(centred[0]).toContain('قیمت هر کیلو سیب‌زمینی')
    expect(centred[1]).toContain('تعداد دانش‌آموزان کلاس')
    expect([...container.querySelectorAll('p')].filter((p) => !p.classList.contains('md-math-line')).map((p) => p.textContent ?? '')).toEqual([
      expect.stringContaining('برای محاسبه قیمت'),
      expect.stringContaining('در این مثال'),
    ])

    // The formula-only table cell stays start-aligned like every other cell.
    expect(container.querySelectorAll('table .md-math-line')).toHaveLength(0)
  })
})

describe('MarkdownRenderer quizzes keep start alignment', () => {
  it('does not centre mcquiz options or explanations, but still centres educational lines', { timeout: 60000 }, async () => {
    await render(
      [
        '$x + 3 = 8$',
        '',
        '::::mcquiz{title="آزمون نمونه"}',
        '',
        ':::mcq{topic="موضوع نمونه"}',
        'حاصل $x+3=8$ چیست؟',
        ':::option{correct}',
        '$x + 3 = 8$',
        ':::',
        ':::option',
        'فقط متن فارسی است',
        ':::',
        ':::option',
        'گزینهٔ $y$ همراه متن',
        ':::',
        ':::option',
        'English option $z = 5$',
        ':::',
        ':::explain',
        'توضیح کوتاه با $x$',
        ':::',
        ':::',
        '',
        '::::',
      ].join('\n'),
    )

    await vi.waitFor(() => expect(container.querySelectorAll('[data-mcq-option]').length).toBe(4), { timeout: 30000 })
    expect(container.querySelectorAll('[data-mcq-question] .md-math-line')).toHaveLength(0)
    const educational = [...container.querySelectorAll('p')].find(
      (p) => p.querySelector('[data-latex="x + 3 = 8"]') && !p.closest('[data-mcq-question]'),
    )
    expect(educational?.classList.contains('md-math-line')).toBe(true)
  })
})
