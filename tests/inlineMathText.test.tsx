// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MarkdownRenderer } from '../src/components/MarkdownRenderer'
import { revealUnmountedLazy } from '../src/lib/lazyMount'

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

async function mountAllLazyContent(): Promise<void> {
  // Spoiler/lazy blocks mount on visibility (src/lib/lazyMount.ts); jsdom has no viewport.
  // Blocks nested inside a just-mounted block enter the DOM a render later, so reveal layer by layer.
  for (let depth = 0; depth < 10 && container.querySelector('[data-lazy-unmounted]'); depth++) {
    await act(async () => {
      revealUnmountedLazy(container)
    })
  }
}

async function render(markdown: string): Promise<void> {
  await act(async () => {
    root.render(<MarkdownRenderer markdown={markdown} />)
  })
  await mountAllLazyContent()
}

function latexValues(): string[] {
  return [...container.querySelectorAll('[data-latex]')].map((el) => el.getAttribute('data-latex') ?? '')
}

function clickButton(text: string): void {
  const button = [...container.querySelectorAll('button')].find((b) => b.textContent?.includes(text))
  expect(button, `button «${text}»`).toBeTruthy()
  act(() => {
    button!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

describe('InlineMathText (string props with inline math)', () => {
  it('typesets $…$ inside a quiz hint instead of showing raw LaTeX', { timeout: 60000 }, async () => {
    await render(
      [
        ':::quiz',
        ':::question{answer="۵" hint="‏$\\frac12=\\frac4{8}$‎ (ضربِ هر دو جزء در ۴)."}',
        'نصفِ چهار هشتم چقدر است؟',
        ':::',
        ':::',
      ].join('\n'),
    )
    await vi.waitFor(() => expect(container.querySelector('input')).toBeTruthy(), { timeout: 30000 })

    clickButton('راهنمایی')

    await vi.waitFor(() => expect(latexValues()).toContain('\\frac12=\\frac4{8}'), { timeout: 30000 })
    const paragraph = [...container.querySelectorAll('p')].find((p) => p.textContent?.includes('راهنمایی:'))
    expect(paragraph).toBeTruthy()
    // No raw `$…$` source (the pre-typeset `\(…\)` fallback text is replaced by MathJax
    // in the browser) and no leftover invisible bidi workaround marks.
    expect(paragraph!.textContent).not.toContain('$\\frac')
    expect(paragraph!.textContent).not.toContain('$')
    expect(paragraph!.textContent).not.toContain('‏')
    expect(paragraph!.textContent).toContain('ضربِ هر دو جزء در ۴')
  })

  it('typesets $…$ inside a number-line caption', { timeout: 60000 }, async () => {
    await render('::numberline{min="0" max="2" marks="0.5:۰٫۵" caption="نصف یعنی $\\frac12$ واحد"}')
    await vi.waitFor(() => expect(latexValues()).toContain('\\frac12'), { timeout: 30000 })
    const caption = container.querySelector('figcaption')
    expect(caption).toBeTruthy()
    expect(caption!.textContent).not.toContain('$')
    expect(caption!.textContent).toContain('نصف یعنی')
  })
})

// Persian/Arabic-script words must never be typeset inside math mode: MathJax CHTML lays
// \text{…} out character by character in LTR order, which reverses word order and breaks
// letter joining. The words belong in the surrounding RTL prose.
const ARABIC_SCRIPT_LETTER = /[\u0627-\u064A\u066E-\u06D3\uFB50-\uFEFF]/
const TEXT_MACRO = /\\(?:text|operatorname)(?:rm|sf|tt)?\{([^{}]*)\}/g

function markdownFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...markdownFiles(full))
    else if (full.endsWith('.md')) out.push(full)
  }
  return out
}

describe('content guard: no Arabic-script text inside math mode', () => {
  it('finds no \\text{…} / \\operatorname{…} with Persian or Arabic letters in content/', () => {
    const offenders: string[] = []
    for (const file of markdownFiles(join(process.cwd(), 'content'))) {
      const source = readFileSync(file, 'utf8')
      for (const match of source.matchAll(TEXT_MACRO)) {
        if (ARABIC_SCRIPT_LETTER.test(match[1])) offenders.push(`${file}: ${match[0]}`)
      }
    }
    expect(offenders).toEqual([])
  })
})
