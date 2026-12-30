// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MarkdownRenderer } from '../src/components/MarkdownRenderer'
import { NumberLineFigure } from '../src/components/mdx/NumberLine'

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

function svgTexts(): string[] {
  // Persian tick labels carry invisible bidi marks (LRM); compare without them.
  return Array.from(container.querySelectorAll('text')).map((el) =>
    (el.textContent ?? '').replace(/[\u200e\u200f\u202a-\u202e]/g, ''),
  )
}

describe('NumberLineFigure', () => {
  it('draws labelled integer ticks, endpoints continuation arrows and a bold origin', async () => {
    await render(<NumberLineFigure min="-2" max="2" caption="محور نمونه" />)
    expect(container.querySelector('[data-numberline]')).not.toBeNull()
    const texts = svgTexts()
    expect(texts).toContain('۰')
    expect(texts).toContain('۲')
    expect(container.textContent).toContain('محور نمونه')
    // Both arrowheads present (two polygons) — the axis continues both ways.
    expect(container.querySelectorAll('polygon')).toHaveLength(2)
  })

  it('places marks with Persian labels and highlights', async () => {
    await render(
      <NumberLineFigure min="-6" max="1" marks="-5:-۵,-2:−۲" highlight="-2" caption="مقایسهٔ منفی ۲ و منفی ۵" />,
    )
    const texts = svgTexts()
    expect(texts).toContain('−۲')
    expect(texts).toContain('−۵')
    expect(container.querySelectorAll('circle').length).toBeGreaterThanOrEqual(2)
  })

  it('draws a distance span and a movement arrow with their labels', async () => {
    await render(
      <>
        <NumberLineFigure min="-4" max="5" span="-3..4" spanLabel="۷ واحد" caption="فاصله" />
        <NumberLineFigure min="-3" max="4" move="-2>3" moveLabel="۵ واحد به راست" caption="حرکت" />
      </>,
    )
    expect(svgTexts()).toContain('۷ واحد')
    expect(svgTexts()).toContain('۵ واحد به راست')
  })

  it('renders nothing for an invalid range', async () => {
    await render(<NumberLineFigure min="5" max="-5" caption="نامعتبر" />)
    expect(container.querySelector('[data-numberline]')).toBeNull()
  })
})

describe('::numberline directive in Markdown', () => {
  it('renders from a leaf directive with fractions labels', async () => {
    await render(
      <MarkdownRenderer markdown='::numberline{min="0" max="2" sub="4" marks="0.5:۰٫۵,1.5:۱٫۵" caption="کسرها و اعشار بین صفر و دو"}' />,
    )
    expect(container.querySelector('[data-numberline]')).not.toBeNull()
    expect(container.textContent).toContain('کسرها و اعشار بین صفر و دو')
    expect(svgTexts()).toContain('۱٫۵')
    expect(svgTexts()).toContain('۲')
  })
})
