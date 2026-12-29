// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { RichTextEditor } from '../../src/editor/ui/RichTextEditor'

/**
 * The writing shell itself: it has to mount, show the article and the toolbar, and give the text back as Markdown.
 * (MathJax and MathLive load from the network in the browser; the editor must render without them.)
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

const noop = () => {}

async function render(value: string, onChange: (markdown: string) => void = noop) {
  await act(async () => {
    root.render(
      <RichTextEditor
        value={value}
        onChange={onChange}
        articles={[]}
        registerFile={() => './file.png'}
        registerSticker={() => ({ fileName: 'a.png', url: 'blob:x' })}
        replaceSticker={() => ({ fileName: 'a.png', url: 'blob:x' })}
        unregisterSticker={noop}
      />,
    )
  })
}

describe('the editor shell', () => {
  it('shows the article as typeset content with a toolbar of labelled tools', async () => {
    await render('## عنوان\n\nمتن **پررنگ** و $x^2$\n')
    const surface = container.querySelector('.md-editor-prose')
    expect(surface).toBeTruthy()
    expect(surface?.textContent).toContain('عنوان')
    expect(surface?.textContent).toContain('پررنگ')
    expect(surface?.textContent).not.toContain('**')
    expect(surface?.querySelector('h2')?.textContent).toBe('عنوان')
    expect(surface?.querySelector('strong')?.textContent).toBe('پررنگ')

    const toolbar = container.querySelector('[role="toolbar"]')
    expect(toolbar).toBeTruthy()
    expect(toolbar?.querySelector('button[aria-label^="پررنگ"]')).toBeTruthy()
    expect(toolbar?.querySelector('button[aria-label^="توان"]')).toBeTruthy()
    expect(toolbar?.querySelector('button[aria-label^="فرمول‌ساز"]')).toBeTruthy()
    expect(container.querySelector('[role="textbox"]')?.getAttribute('aria-label')).toBe('متن نوشته')
  })

  it('renders a formula as a formula, with its LaTeX kept for later', async () => {
    await render('مساحت $x^2$ است.\n')
    const formula = container.querySelector('.md-node-math')
    expect(formula).toBeTruthy()
    expect(formula?.getAttribute('data-latex')).toBe('x^2')
    // Without MathJax the formula is shown as its typesetting source, never as a broken "$…$" run.
    expect(container.querySelector('.md-formula')?.textContent).toContain('x^2')
  })

  it('shows an empty draft with a hint instead of Markdown syntax', async () => {
    await render('')
    expect(container.querySelector('.md-editor-prose')?.textContent?.trim()).toBe('')
    expect(container.textContent).toContain('واژه')
  })
})
