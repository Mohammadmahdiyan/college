// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MarkdownRenderer } from '../../src/components/MarkdownRenderer.tsx'
import { copyToClipboard } from '../../src/lib/clipboard.ts'
import { sanitizeSvg } from '../../src/lib/svgSanitize.ts'
import { accordionSnippet } from '../../src/lib/editorElements.ts'
import { parseDirective, buildDirective } from '../../src/editor/blocks/syntax.ts'
import { RichTextEditor } from '../../src/editor/ui/RichTextEditor.tsx'
import { createEditorSchema } from '../../src/editor/model/schema.ts'
import { parseMarkdownToDoc } from '../../src/editor/markdown/parse.ts'
import { serializeDoc } from '../../src/editor/markdown/serialize.ts'
import { exportEntries } from '../../src/lib/editorDoc.ts'

vi.mock('../../src/lib/clipboard.ts', () => ({
  copyToClipboard: vi.fn(async () => {}),
}))

/**
 * The two opt-in accordion capabilities: `:::item{copy}` (a copy button that copies exactly that item) and
 * the two authored SVG slots (fenced code blocks `svg-title` next to the chevron, `svg-foot` at the end of
 * the panel). Everything here is opt-in per item — accordions without the attribute/fences render as before.
 */

async function mount(markdown: string): Promise<HTMLDivElement> {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => {
    root?.render(createElement(MemoryRouter, null, createElement(MarkdownRenderer, { markdown })))
    await new Promise((resolve) => window.setTimeout(resolve, 100))
  })
  return container
}

/**
 * Panels mount lazily on first open (src/lib/lazyMount.ts), so panel contents (copy button,
 * foot SVG, close button) exist only after the item is opened — open it the way a reader would.
 */
async function openItem(view: HTMLDivElement, index = 0): Promise<void> {
  const trigger = view.querySelectorAll<HTMLButtonElement>('.accordion-trigger')[index]
  await act(async () => trigger?.click())
}

let container: HTMLDivElement | null = null
let root: Root | null = null

beforeEach(() => {
  vi.clearAllMocks()
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterEach(async () => {
  if (root) await act(async () => root?.unmount())
  container?.remove()
  container = null
  root = null
})

const plain = [
  ':::accordion',
  ':::item{title="عنوان یکی"}',
  'متن آیتم اول',
  ':::',
  ':::item{title="عنوان دو"}',
  'متن آیتم دوم',
  ':::',
  ':::',
].join('\n')

const withCopy = [
  ':::accordion',
  ':::item{title="قابل کپی" copy}',
  'متن قابل کپی اینجا است',
  ':::',
  ':::',
].join('\n')

const withSvgs = [
  ':::accordion',
  ':::item{title="با SVG"}',
  'محتوای طولانی آیتم',
  '',
  '```svg-title',
  '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M4 12h16" stroke="currentColor"/></svg>',
  '```',
  '',
  '```svg-foot',
  '<svg viewBox="0 0 100 20" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="100" height="20"/></svg>',
  '```',
  ':::',
  ':::',
].join('\n')

describe('the plain accordion (no new attributes/fences) is untouched', () => {
  it('renders title, panel and chevron; no copy button, no icon slot', async () => {
    const view = await mount(plain)
    const items = view.querySelectorAll('.accordion-item')
    expect(items).toHaveLength(2)
    expect(view.textContent).toContain('عنوان یکی')
    // exactly the two toggle triggers: the standard «بستن این بخش» button lives inside the
    // panel, which mounts lazily, so while both items are closed there are no other buttons.
    expect(view.querySelectorAll('.accordion-trigger')).toHaveLength(2)
    expect(view.querySelectorAll('button')).toHaveLength(2)
    await openItem(view, 0)
    // opening mounts the panel, including its close button
    expect(view.querySelectorAll('button')).toHaveLength(3)
    expect(view.querySelector('[data-accordion-svg]')).toBeNull()
    expect(view.querySelector('.accordion-trigger svg.luna, .accordion-trigger svg')!.classList.contains('size-4')).toBe(true)
  })

  it('toggles each item independently', async () => {
    const view = await mount(plain)
    const triggers = [...view.querySelectorAll<HTMLButtonElement>('.accordion-trigger')]
    expect(triggers).toHaveLength(2)
    expect(triggers[0].getAttribute('aria-expanded')).toBe('false')
    await act(async () => triggers[0].click())
    expect(view.querySelectorAll('.accordion-trigger')[0].getAttribute('aria-expanded')).toBe('true')
    expect(view.querySelectorAll('.accordion-trigger')[1].getAttribute('aria-expanded')).toBe('false')
  })
})

describe(':::item{copy} — the «کپی محتوا» button', () => {
  it('shows the copy button only on items that ask for it', async () => {
    const withButton = await mount(withCopy)
    // the button sits in the lazily-mounted panel: absent while closed, present once opened
    expect(withButton.textContent).not.toContain('کپی محتوا')
    await openItem(withButton)
    expect(withButton.textContent).toContain('کپی محتوا')
    const legacy = await mount(plain)
    await openItem(legacy)
    expect(legacy.textContent).not.toContain('کپی محتوا')
  })

  it('copies only this item’s content, not the article and not siblings', async () => {
    const view = await mount(withCopy)
    await openItem(view)
    const button = [...view.querySelectorAll<HTMLButtonElement>('button')].find((entry) => entry.textContent?.includes('کپی محتوا'))
    expect(button).toBeTruthy()
    await act(async () => button!.click())
    expect(copyToClipboard).toHaveBeenCalledTimes(1)
    const payload = vi.mocked(copyToClipboard).mock.calls[0][0]
    expect(payload.text).toContain('متن قابل کپی اینجا است')
    expect(payload.text).not.toContain('svg-')
    expect(payload.text).not.toContain('<svg')
  })

  it('does not toggle the accordion when the copy button is clicked', async () => {
    const view = await mount(withCopy)
    await openItem(view)
    const trigger = view.querySelector('.accordion-trigger')!
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    const button = [...view.querySelectorAll<HTMLButtonElement>('button')].find((entry) => entry.textContent?.includes('کپی محتوا'))!
    await act(async () => button.click())
    expect(view.querySelector('.accordion-trigger')!.getAttribute('aria-expanded')).toBe('true')
  })

  it('reports success and failure through the toast system without throwing', async () => {
    const view = await mount(withCopy)
    await openItem(view)
    const button = [...view.querySelectorAll<HTMLButtonElement>('button')].find((entry) => entry.textContent?.includes('کپی محتوا'))!
    await act(async () => button.click())
    vi.mocked(copyToClipboard).mockRejectedValueOnce(new Error('denied'))
    await act(async () => button.click())
    expect(copyToClipboard).toHaveBeenCalledTimes(2)
  })
})

describe('authored accordion SVG slots', () => {
  it('renders the title SVG next to the chevron (chevron stays) and hoists it out of the content', async () => {
    const view = await mount(withSvgs)
    const trigger = view.querySelector('.accordion-trigger')!
    expect(trigger.querySelector('[data-accordion-svg="title"]')).toBeTruthy()
    expect(trigger.querySelector('svg path[d="M4 12h16"]')).toBeTruthy()
    // chevron still present, and not replaced by the authored icon
    expect(trigger.querySelectorAll('svg').length).toBeGreaterThanOrEqual(2)
    // the fence source is not shown as text anywhere
    expect(view.textContent).not.toContain('svg-title')
    expect(view.textContent).not.toContain('<svg')
  })

  it('renders the foot SVG at the end of the panel content, only when defined', async () => {
    const view = await mount(withSvgs)
    await openItem(view)
    const panel = view.querySelector('.accordion-panel')!
    const foot = panel.querySelector('[data-accordion-svg="foot"]')
    expect(foot).toBeTruthy()
    expect(foot?.querySelector('rect')).toBeTruthy()
    expect(panel.textContent ?? '').not.toContain('svg-foot')
    const withoutFoot = await mount(plain)
    expect(withoutFoot.querySelector('data-accordion-svg')).toBeNull()
    expect(withoutFoot.querySelector('[data-accordion-svg]')).toBeNull()
  })

  it('supports the two SVGs independently of each other', async () => {
    const onlyTitle = await mount([':::accordion', ':::item{title="ف"}', 'x', '', '```svg-title', '<svg viewBox="0 0 8 8"><circle cx="4" cy="4" r="4"/></svg>', '```', ':::', ':::'].join('\n'))
    expect(onlyTitle.querySelector('[data-accordion-svg="title"]')).toBeTruthy()
    await openItem(onlyTitle)
    expect(onlyTitle.querySelector('[data-accordion-svg="foot"]')).toBeNull()
    const onlyFoot = await mount([':::accordion', ':::item{title="ف"}', 'x', '', '```svg-foot', '<svg viewBox="0 0 8 8"><circle cx="4" cy="4" r="4"/></svg>', '```', ':::', ':::'].join('\n'))
    await openItem(onlyFoot)
    expect(onlyFoot.querySelector('[data-accordion-svg="foot"]')).toBeTruthy()
    expect(onlyFoot.querySelector('[data-accordion-svg="title"]')).toBeNull()
  })

  it('sanitizes: scripts, event handlers, foreignObject and external references are removed', () => {
    expect(sanitizeSvg('<svg viewBox="0 0 8 8"><script>alert(1)</script><path d="M0 0h8"/></svg>')).not.toContain('script')
    expect(sanitizeSvg('<svg viewBox="0 0 8 8"><path onload="alert(1)" d="M0 0h8"/></svg>')).not.toContain('onload')
    expect(sanitizeSvg('<svg viewBox="0 0 8 8"><foreignObject><div>x</div></foreignObject><circle cx="4" cy="4" r="4"/></svg>')).not.toContain('foreignObject')
    expect(sanitizeSvg('<svg viewBox="0 0 8 8"><use href="https://evil.example/x.svg#a"/><circle cx="4" cy="4" r="4"/></svg>')).not.toContain('use')
    expect(sanitizeSvg('<svg viewBox="0 0 8 8"><a href="javascript:alert(1)"><circle cx="4" cy="4" r="4"/></a></svg>')).toContain('circle')
    expect(sanitizeSvg('<svg viewBox="0 0 8 8"><image href="https://evil.example/x.png"/></svg>')).toBeNull()
    expect(sanitizeSvg('not an svg at all')).toBeNull()
    expect(sanitizeSvg('<svg viewBox="0 0 8 8"><path d="M0 0h8"/></svg>')).toContain('<path')
  })

  it('does not leak the authored fence source as visible text', async () => {
    const view = await mount(withSvgs)
    expect(view.textContent).not.toContain('M4 12h16')
    expect(view.textContent).not.toContain('viewBox')
  })
})

describe('the editor toolbar buttons insert the scaffolds', () => {
  const noop = () => {}
  async function mountEditor(onChange: (markdown: string) => void) {
    const target = document.createElement('div')
    document.body.append(target)
    const current = createRoot(target)
    await act(async () => {
      current.render(
        createElement(
          MemoryRouter,
          null,
          createElement(RichTextEditor, {
            value: '',
            onChange,
            articles: [],
            registerFile: () => './file.png',
            registerSticker: () => ({ fileName: 'a.png', url: 'blob:x' }),
            replaceSticker: () => ({ fileName: 'a.png', url: 'blob:x' }),
            unregisterSticker: noop,
          }),
        ),
      )
    })
    return current
  }

  it('shows both buttons with labels and tooltips', async () => {
    let markdown = ''
    const editorRoot = await mountEditor((value) => { markdown += value })
    expect(document.body.querySelector('button[aria-label^="آکاردئون"]')).toBeTruthy()
    expect(document.body.querySelector('button[aria-label^="آکاردئون + کپی"]')).toBeTruthy()
    await act(async () => editorRoot.unmount())
    expect(markdown).toBe('')
  })

  it('inserts the standard scaffold and the copy scaffold at the caret', async () => {
    const emitted: string[] = []
    const target = document.createElement('div')
    document.body.append(target)
    const editorRoot = createRoot(target)
    await act(async () => {
      editorRoot.render(
        createElement(
          MemoryRouter,
          null,
          createElement(RichTextEditor, {
            value: '',
            onChange: (value: string) => emitted.push(value),
            articles: [],
            registerFile: () => './file.png',
            registerSticker: () => ({ fileName: 'a.png', url: 'blob:x' }),
            replaceSticker: () => ({ fileName: 'a.png', url: 'blob:x' }),
            unregisterSticker: noop,
          }),
        ),
      )
    })
    const standard = [...document.body.querySelectorAll<HTMLButtonElement>('button')].find((entry) => entry.getAttribute('aria-label')?.startsWith('آکاردئون '))!
    await act(async () => standard.click())
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 450))
    })
    expect(emitted.at(-1)).toContain(':::accordion')
    expect(emitted.at(-1)).toContain('{title="عنوان آکاردئون"}')
    expect(emitted.at(-1)).not.toContain(' copy}')
    const withCopyButton = [...document.body.querySelectorAll<HTMLButtonElement>('button')].find((entry) => entry.getAttribute('aria-label')?.startsWith('آکاردئون + کپی'))!
    await act(async () => withCopyButton.click())
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 450))
    })
    expect(emitted.at(-1)).toContain('copy}')
    await act(async () => editorRoot.unmount())
    target.remove()
  })
})

describe('the editor round-trip keeps the new attribute and fences', () => {
  it('parseDirective reads item copy and buildDirective writes it back', () => {
    const source = ':::accordion\n:::item{title="یکی" copy}\nمتن\n```svg-title\n<svg viewBox="0 0 8 8"><circle cx="4" cy="4" r="4"/></svg>\n```\n:::\n:::'
    const parsed = parseDirective(source)!
    expect(parsed.items).toHaveLength(1)
    expect(parsed.items[0].copy).toBe(true)
    expect(parsed.items[0].content).toContain('svg-title')
    const rebuilt = buildDirective(parsed)
    expect(rebuilt).toContain('{title="یکی" copy}')
    expect(rebuilt).toContain('```svg-title')
    expect(parseDirective(rebuilt)!.items[0].copy).toBe(true)
  })

  it('accordionSnippet inserts the standard scaffold and the copy scaffold', () => {
    expect(accordionSnippet({})).toBe('\n:::accordion\n:::item{title="عنوان آکاردئون"}\nمتن داخل آکاردئون را اینجا بنویسید.\n:::\n:::\n')
    expect(accordionSnippet({ copy: true })).toContain('{title="عنوان آکاردئون" copy}')
    expect(accordionSnippet({ title: 'پرسش', text: 'پاسخ', open: true, copy: true })).toBe(
      '\n:::accordion\n:::item{title="پرسش" open copy}\nپاسخ\n:::\n:::\n',
    )
  })
})


const newFeaturesAccordion = [
  ':::accordion',
  ':::item{title="سؤال" copy}',
  'متن قابل کپی',
  '',
  '```svg-title',
  '<svg viewBox="0 0 8 8"><circle cx="4" cy="4" r="4"/></svg>',
  '```',
  '',
  '```svg-foot',
  '<svg viewBox="0 0 16 6"><rect width="16" height="6"/></svg>',
  '```',
  ':::',
  ':::',
].join('\n')

describe('save / reload / ZIP round-trip keeps the new constructs verbatim', () => {
  const schema = createEditorSchema()
  const round = (markdown: string): string => serializeDoc(parseMarkdownToDoc(markdown, schema))

  it('the editor writes back the exact source it read (copy flag and both fences)', () => {
    const once = round(newFeaturesAccordion)
    expect(once).toBe(newFeaturesAccordion)
    expect(round(once)).toBe(once)
  })

  it('the ZIP export carries the same Markdown in content/<folder>/index.md', () => {
    const entries = exportEntries({ collection: 'media', path: [], folder: 'demo', markdown: round(newFeaturesAccordion), assets: [] })
    const index = entries.find((entry) => entry.path === 'content/demo/index.md')
    expect(index).toBeTruthy()
    const written = new TextDecoder().decode(index!.data)
    expect(written).toBe(newFeaturesAccordion)
    // and that file reads back through the editor the same way (full save/reload loop)
    expect(round(written)).toBe(newFeaturesAccordion)
  })
})
