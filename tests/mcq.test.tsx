// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MarkdownRenderer } from '../src/components/MarkdownRenderer'
import { McqExplain, McqOption, McqQuestion, Mcquiz } from '../src/components/mdx/McqBlocks'

/**
 * Multiple-choice quiz behavior: immediate feedback, locked answers,
 * explanations and review topics, group score + restart, and real Markdown
 * rendering (directives, nesting inside accordions, formulas).
 */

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

async function render(node: React.ReactNode): Promise<void> {
  await act(async () => {
    root.render(node)
  })
}

function questions(): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-mcq-question]'))
}

function optionButtons(question: HTMLElement): HTMLButtonElement[] {
  return Array.from(question.querySelectorAll<HTMLButtonElement>('[data-mcq-option]'))
}

function click(button: HTMLElement): void {
  act(() => {
    button.click()
  })
}

const twoQuestions = (
  <Mcquiz title="آزمون نمونه">
    <McqQuestion topic="حل معادله درجه اول">
      <p>اگر $2x+4=10$ باشد، مقدار x کدام است؟</p>
      <McqOption>عدد ۲</McqOption>
      <McqOption correct>عدد ۳</McqOption>
      <McqOption>عدد ۴</McqOption>
      <McqOption>عدد ۵</McqOption>
      <McqExplain>
        <p>ابتدا ۴ را از دو طرف کم می‌کنیم؛ سپس دو طرف را بر ۲ تقسیم می‌کنیم.</p>
      </McqExplain>
    </McqQuestion>
    <McqQuestion topic="مجموع زوایای مثلث">
      <p>مجموع زوایای داخلی مثلث چند درجه است؟</p>
      <McqOption>۹۰</McqOption>
      <McqOption correct>۱۸۰</McqOption>
      <McqOption>۲۷۰</McqOption>
      <McqOption>۳۶۰</McqOption>
      <McqExplain>
        <p>هر سه زاویه روی هم یک خط راست (۱۸۰ درجه) می‌سازند.</p>
      </McqExplain>
    </McqQuestion>
  </Mcquiz>
)

describe('Mcquiz group', () => {
  it('shows four options per question and keeps questions independent', async () => {
    await render(twoQuestions)
    const [first, second] = questions()
    expect(optionButtons(first)).toHaveLength(4)
    expect(optionButtons(second)).toHaveLength(4)

    click(optionButtons(first)[1])
    expect(first.dataset.status).toBe('correct')
    expect(first.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
    expect(first.textContent).toContain('ابتدا ۴ را از دو طرف کم می‌کنیم')
    expect(optionButtons(first)[1].dataset.state).toBe('correct')
    expect(optionButtons(first)[1].disabled).toBe(true)
    // The other question is untouched.
    expect(second.dataset.status).toBe('unanswered')
    expect(optionButtons(second)[0].disabled).toBe(false)
  })

  it('gives supportive wrong-answer feedback with the correct answer, explanation and review topic', async () => {
    await render(twoQuestions)
    const [first, second] = questions()
    click(optionButtons(first)[1])
    click(optionButtons(second)[0])

    expect(second.dataset.status).toBe('wrong')
    expect(optionButtons(second)[0].dataset.state).toBe('wrong')
    expect(optionButtons(second)[1].dataset.state).toBe('correct')
    expect(second.textContent).toContain('این پاسخ صحیح نیست. اشکالی ندارد')
    expect(second.textContent).toContain('پاسخ صحیح: گزینه‌ی')
    expect(second.textContent).toContain('۱۸۰')
    expect(second.textContent).toContain('روش صحیح حل')
    expect(second.textContent).toContain('مجموع زوایای مثلث')
    expect(second.textContent).toContain('۱۸۰ درجه')

    // Locked: clicking another option changes nothing.
    click(optionButtons(second)[2])
    expect(second.dataset.status).toBe('wrong')
  })

  it('shows the group summary and restarts cleanly', async () => {
    await render(twoQuestions)
    const [first, second] = questions()
    click(optionButtons(first)[1])
    click(optionButtons(second)[0])

    expect(container.textContent).toContain('۱ پاسخ صحیح')
    expect(container.textContent).toContain('۱ پاسخ نادرست')
    expect(container.textContent).toContain('آزمون کامل شد')

    const restart = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('شروع مجدد آزمون'),
    )
    expect(restart).toBeDefined()
    click(restart as HTMLElement)

    const [firstAgain, secondAgain] = questions()
    expect(firstAgain.dataset.status).toBe('unanswered')
    expect(secondAgain.dataset.status).toBe('unanswered')
    expect(optionButtons(firstAgain)[0].disabled).toBe(false)
    expect(firstAgain.textContent).not.toContain('آفرین')
    expect(container.textContent).toContain('۰ پاسخ صحیح')
  })
})

describe('Markdown integration', () => {
  it('renders :::mcquiz/:::mcq from Markdown with formulas and immediate feedback', async () => {
    const markdown = [
      '::::mcquiz{title="آزمون کوتاه"}',
      ':::mcq{topic="حل معادله درجه اول"}',
      'اگر $2x+4=10$ باشد، مقدار $x$ کدام است؟',
      ':::option',
      'عدد ۲',
      ':::',
      ':::option{correct}',
      'عدد ۳',
      ':::',
      ':::option',
      'عدد ۴',
      ':::',
      ':::option',
      'عدد ۵',
      ':::',
      ':::explain',
      'ابتدا ۴ را از دو طرف کم می‌کنیم؛ سپس بر ۲ تقسیم می‌کنیم تا $x=3$ شود.',
      ':::',
      ':::',
      '::::',
    ].join('\n')

    await render(<MarkdownRenderer markdown={markdown} />)
    await vi.waitFor(() => expect(optionButtons(questions()[0] ?? container).length).toBe(4))

    const question = questions()[0]
    // The formula in the prompt reached the shared MathJax renderer.
    expect(question.querySelector('[data-latex="2x+4=10"]')).not.toBeNull()

    click(optionButtons(question)[1])
    expect(question.dataset.status).toBe('correct')
    expect(question.textContent).toContain('آفرین! پاسخ شما کاملاً صحیح است.')
    expect(question.textContent).toContain('را از دو طرف کم می‌کنیم')
  })

  it('renders the template sample with deeply nested fences and both authoring modes', async () => {
    // Mirrors scripts/templates/example-article/index.md: 6>5>4>3 fences,
    // one question marked with {correct}, the other with answer="2".
    const markdown = [
      '::::::accordion{faq}',
      ':::::item{title="آزمون چهارگزینه‌ای نمونه" open}',
      '::::mcquiz{title="آزمون کوتاه پایان درس"}',
      ':::mcq{topic="حل معادله درجه اول"}',
      'اگر $2x+4=10$ باشد، مقدار $x$ کدام است؟',
      ':::option',
      'عدد ۲',
      ':::',
      ':::option{correct}',
      'عدد ۳',
      ':::',
      ':::option',
      'عدد ۴',
      ':::',
      ':::option',
      'عدد ۵',
      ':::',
      ':::explain',
      'ابتدا ۴ را از دو طرف کم می‌کنیم؛ سپس دو طرف را بر ۲ تقسیم می‌کنیم تا $x=3$ به دست آید.',
      ':::',
      ':::',
      ':::mcq{answer="2" topic="قرینه عددها" explanation="قرینه یعنی همان فاصله، در سمت دیگر صفر؛ پس قرینهٔ عدد ۳- برابر ۳ است."}',
      'قرینهٔ $-3$ کدام است؟',
      ':::option',
      '$-3$',
      ':::',
      ':::option',
      '$3$',
      ':::',
      ':::option',
      '$0$',
      ':::',
      ':::option',
      '$\\frac{1}{3}$',
      ':::',
      ':::',
      '::::',
      ':::::',
      '::::::',
    ].join('\n')

    await render(<MarkdownRenderer markdown={markdown} />)
    await vi.waitFor(() => expect(questions()).toHaveLength(2))

    const [first, second] = questions()
    expect(optionButtons(first)).toHaveLength(4)
    expect(optionButtons(second)).toHaveLength(4)

    click(optionButtons(first)[1])
    expect(first.dataset.status).toBe('correct')

    click(optionButtons(second)[0])
    expect(second.dataset.status).toBe('wrong')
    expect(optionButtons(second)[1].dataset.state).toBe('correct')
    expect(second.textContent).toContain('قرینه یعنی همان فاصله')
    expect(second.textContent).toContain('قرینه عددها')
  })

  it('works inside an accordion item (end-of-lesson placement)', async () => {
    const markdown = [
      '::::accordion',
      ':::item{title="تمرین چهارگزینه‌ای" open}',
      ':::mcquiz',
      ':::mcq{answer="1" topic="قرینه"}',
      'قرینه‌ی $-3$ کدام است؟',
      ':::option',
      '$3$',
      ':::',
      ':::option',
      '$-3$',
      ':::',
      ':::option',
      '$0$',
      ':::',
      ':::option',
      '$\\frac{1}{3}$',
      ':::',
      ':::explain',
      'قرینه یعنی همان فاصله در سمت دیگر صفر.',
      ':::',
      ':::',
      ':::',
      ':::',
      '::::',
    ].join('\n')

    await render(<MarkdownRenderer markdown={markdown} />)
    await vi.waitFor(() => expect(optionButtons(questions()[0] ?? container).length).toBe(4))

    const question = questions()[0]
    click(optionButtons(question)[1])
    expect(question.dataset.status).toBe('wrong')
    expect(question.textContent).toContain('قرینه')
    expect(optionButtons(question)[0].dataset.state).toBe('correct')
  })
})
