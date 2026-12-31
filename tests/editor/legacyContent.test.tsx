// @vitest-environment jsdom
import { readFile, readdir, stat } from 'node:fs/promises'
import { renderToStaticMarkup } from 'react-dom/server'
import { createMarkdownProcessor } from '../../src/lib/markdown.ts'
import path from 'node:path'
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { RichTextEditor } from '../../src/editor/ui/RichTextEditor.tsx'
import { parseMarkdownFile } from '../../src/lib/editorDoc.ts'
import { revealUnmountedLazy } from '../../src/lib/lazyMount.ts'

/**
 * Real article bodies open in the writing shell: nothing in them may stay visible as Markdown/HTML/LaTeX source, and
 * the editor must not drop the text. `content/` is the repository's own corpus; `LEGACY_EXTRA_ROOT` can point at a
 * checkout of the old Weblogs content for the same check (`LEGACY_EXTRA_ROOT=/path/to/Weblogs/content npx vitest run
 * tests/editor/legacyContent.test.tsx`).
 */

async function markdownFiles(root: string): Promise<string[]> {
  const files: string[] = []
  const walk = async (directory: string) => {
    for (const entry of await readdir(directory)) {
      const full = path.join(directory, entry)
      if ((await stat(full)).isDirectory()) await walk(full)
      else if (entry.endsWith('.md')) files.push(full)
    }
  }
  await walk(root)
  return files.sort()
}

beforeAll(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

const noop = () => {}
const processor = createMarkdownProcessor({})
let container: HTMLDivElement | null = null
let root: Root | null = null

afterEach(async () => {
  if (root) await act(async () => root?.unmount())
  container?.remove()
  root = null
  container = null
})

async function mount(markdown: string): Promise<HTMLDivElement> {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => {
    root?.render(
      createElement(
        MemoryRouter,
        null,
        createElement(RichTextEditor, {
          value: markdown,
          onChange: noop,
          articles: [],
          registerFile: () => './file.png',
          registerSticker: () => ({ fileName: 'a.png', url: 'blob:x' }),
          replaceSticker: () => ({ fileName: 'a.png', url: 'blob:x' }),
          unregisterSticker: noop,
        }),
      ),
    )
  })
  return container
}

async function checkRoot(label: string, directory: string) {
  for (const file of await markdownFiles(directory)) {
    const parsed = parseMarkdownFile(await readFile(file, 'utf8'))
    const view = await mount(parsed.body)
    // Accordion/spoiler panels mount lazily on first open (src/lib/lazyMount.ts), including in the
    // editor's block previews: mount them the way a deep link does (still closed) layer by layer,
    // so the text comparison below sees the full body and still catches anything truly dropped.
    for (let depth = 0; depth < 10 && view.querySelector('[data-lazy-unmounted]'); depth++) {
      await act(async () => {
        revealUnmountedLazy(view)
      })
    }
    // MathLive renders its own canvas/keyboard markup; jsdom has no MathLive, so formula internals are excluded here
    // (the browser scenarios check that formulas display and are editable). Formulas inside special blocks (accordions,
    // alerts, ...) are rendered by the public renderer for the same reason, so their jsdom fallback (.md-formula) is
    // excluded the same way as the ProseMirror formula atoms (.md-node-math).
    const visible = view.cloneNode(true) as HTMLElement
    visible.querySelectorAll('[role="toolbar"], math-field, mjx-container, .md-node-math, .md-mathfield, .md-formula, pre, code').forEach((element) => element.remove())
    const text = (visible.textContent ?? '').replace(/\s+/g, '')
    // A bare `:::` line can survive in one malformed legacy template; the public renderer shows it too, so it is not
    // the editor leaking source. A named directive (`:::alert`) or Markdown syntax would be the editor's fault.
    const source = text.match(/\$\$|\)\(|!\[|<span|<div|::[a-z-]+/g)
    expect(view.querySelector('[role="toolbar"]'), `${label}: ${file} has no toolbar`).not.toBeNull()
    expect(source, `${label}: ${file} shows source (${source?.join(', ')})`).toBeNull()
    // The reference is what the public page prints for the same body (formulas and code excluded, since jsdom has no
    // MathLive and code is deliberately shown as code).
    const rendered = renderToStaticMarkup((await processor.process(parsed.body)).result as ReactElement)
    const reference = rendered
      .replace(/<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>|<mjx-container[\s\S]*?<\/mjx-container>|<math-field[\s\S]*?<\/math-field>/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, '')
    expect(text.length, `${label}: ${file} lost text`).toBeGreaterThan(Math.max(10, reference.length * 0.6))
    await act(async () => root?.unmount())
    root = null
    container?.remove()
    container = null
  }
}

describe('real article bodies in the editor', () => {
  // The basicMath/Intro article tripled in size (package 2); mounting every repository article in jsdom needs more than 5s.
  it('opens every article of this repository without showing source or losing text', async () => {
    await checkRoot('content', path.resolve('content'))
  }, 60_000)

  const extra = process.env.LEGACY_EXTRA_ROOT
  it.runIf(Boolean(extra))('opens the old Weblogs corpus the same way', async () => {
    await checkRoot('legacy', path.resolve(String(extra)))
  }, 60_000)
})
