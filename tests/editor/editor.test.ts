// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import { createEditorExtensions } from '../../src/editor/ui/extensions'
import { markdownToDocJson } from '../../src/editor/markdown/parse'
import { serializeDoc } from '../../src/editor/markdown/serialize'
import { parseClipboardPayload } from '../../src/editor/clipboard/paste'
import { actionLatex, QUICK_MATH_ACTIONS } from '../../src/editor/math/quick'
import { deleteNodeAt, updateNodeAt } from '../../src/editor/ui/transactions'

/**
 * The whole editor, mounted the way the page mounts it: the Markdown is read into the document, typed commands act on
 * the selection, formulas and images are real atoms, and the result is written back as Markdown. This is the check that
 * the toolbar's commands actually exist in the schema (a missing extension surfaces here, not in the browser).
 */

const editors: Editor[] = []

function mount(markdown: string): Editor {
  const element = document.createElement('div')
  document.body.append(element)
  const editor = new Editor({
    element,
    extensions: createEditorExtensions(),
    content: markdownToDocJson(markdown),
  })
  editors.push(editor)
  return editor
}

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy()
  document.body.replaceChildren()
})

describe('the editor document', () => {
  it('opens the article as real content, not as Markdown source', () => {
    const editor = mount('## عنوان\n\nمتن **پررنگ** و $x^2$ و (ص) و ||سانسور||\n\n- یک\n- دو\n')
    const types: string[] = []
    editor.state.doc.forEach((node) => types.push(node.type.name))
    expect(types).toEqual(['heading', 'paragraph', 'bulletList'])
    expect(editor.getText()).toContain('پررنگ')
    // No Markdown delimiter is left in the text the author types into.
    expect(editor.getText()).not.toContain('**')
    expect(editor.getText()).not.toContain('$')
  })

  it('writes the same Markdown back that it read', () => {
    const source = '## عنوان\n\nمتن **پررنگ** و $x^2$ و (ص)\n\n- یک\n- دو\n'
    const editor = mount(source)
    expect(serializeDoc(editor.state.doc).trim()).toBe(source.trim())
  })
})

describe('the toolbar commands', () => {
  it('makes text bold without showing a delimiter', () => {
    const editor = mount('سلام دنیا')
    editor.commands.selectAll()
    editor.chain().focus().toggleBold().run()
    expect(editor.getText()).toBe('سلام دنیا')
    expect(serializeDoc(editor.state.doc)).toBe('**سلام دنیا**')
  })

  it('applies colour, underline, size and lists with real marks the serializer understands', () => {
    const editor = mount('سلام')
    editor.commands.selectAll()
    editor.chain().focus().toggleUnderline().setColor('#b91c1c').setFontSize('1.2em').run()
    const markdown = serializeDoc(editor.state.doc)
    expect(markdown).toContain('<u>')
    expect(markdown).toContain('color: #b91c1c')
    expect(markdown).toContain('font-size: 1.2em')
    editor.chain().focus().setTextSelection(1).toggleBulletList().run()
    expect(serializeDoc(editor.state.doc)).toContain('- ')
  })

  it('inserts a table with a header row and a link on the selected words', () => {
    const editor = mount('سلام')
    editor.chain().focus().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run()
    expect(serializeDoc(editor.state.doc)).toContain('| --- | --- |')
    editor.commands.setContent(markdownToDocJson('سلام دنیا'))
    editor.commands.selectAll()
    editor.chain().focus().setLink({ href: 'https://example.com' }).run()
    expect(serializeDoc(editor.state.doc)).toBe('[سلام دنیا](https://example.com)')
  })
})

describe('formulas as atoms of the document', () => {
  it('inserts the toolbar formula with the selected number as its base', () => {
    const editor = mount('مساحت ۲ است.')
    // select the digit
    let from = -1
    let to = -1
    editor.state.doc.descendants((node, pos) => {
      if (!node.isText || !node.text) return
      const index = node.text.indexOf('۲')
      if (index >= 0) {
        from = pos + index
        to = from + 1
      }
    })
    expect(from).toBeGreaterThan(0)
    const power = QUICK_MATH_ACTIONS.find((item) => item.id === 'power')
    if (!power) throw new Error('missing action')
    editor.chain().focus().setTextSelection({ from, to }).run()
    const latex = actionLatex(power, editor.state.doc.textBetween(from, to, ' '))
    editor.chain().focus().insertContent({ type: 'mathInline', attrs: { latex } }).run()

    const markdown = serializeDoc(editor.state.doc)
    // The empty exponent slot is an instruction for the visual field, never part of the saved file.
    expect(markdown).toBe('مساحت $۲$ است.')
    // The formula is one atom between the two text runs; the author sees the typeset number, not `$…$`.
    const paragraph = editor.state.doc.firstChild
    const names: string[] = []
    paragraph?.forEach((node) => names.push(node.type.name))
    expect(names).toEqual(['text', 'mathInline', 'text'])
    expect(editor.getText()).not.toContain('$')

    // Updating the formula (what the visual field does when it commits) replaces only that formula.
    let mathPos = -1
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'mathInline') mathPos = pos
    })
    expect(mathPos).toBeGreaterThan(0)
    const node = editor.state.doc.nodeAt(mathPos)
    if (!node) throw new Error('formula disappeared')
    editor.view.dispatch(editor.state.tr.setNodeMarkup(mathPos, undefined, { ...node.attrs, latex: '۲^{2}=۴' }))
    expect(serializeDoc(editor.state.doc)).toBe('مساحت $۲^{2}=۴$ است.')
  })

  it('keeps a display formula on its own line', () => {
    const editor = mount('پیش از فرمول\n\nپس از فرمول')
    editor.commands.setTextSelection(editor.state.doc.content.size - 1)
    editor.chain().focus().insertContent({ type: 'mathBlock', attrs: { latex: '\\frac{1}{2}' } }).run()
    const markdown = serializeDoc(editor.state.doc)
    expect(markdown).toContain('$$\n\\frac{1}{2}\n$$')
  })
})

describe('changing a formula from its node view', () => {
  it('replaces the LaTeX in place and keeps the rest of the paragraph', () => {
    const editor = mount('قبل $x$ بعد')
    let pos = -1
    editor.state.doc.descendants((node, at) => {
      if (node.type.name === 'mathInline') pos = at
    })
    expect(updateNodeAt(editor, pos, { latex: '\\frac{1}{2}' })).toBe(true)
    expect(serializeDoc(editor.state.doc)).toBe('قبل $\\frac{1}{2}$ بعد')
  })

  it('never leaves an invalid document when the only block is removed', () => {
    const editor = mount('متن')
    editor.view.dispatch(
      editor.state.tr.replaceWith(0, editor.state.doc.content.size, editor.schema.nodes.mathBlock.create({ latex: '1' })),
    )
    expect(editor.state.doc.firstChild?.type.name).toBe('mathBlock')
    expect(deleteNodeAt(editor, 0)).toBe(true)
    const after: string[] = []
    editor.state.doc.forEach((node) => after.push(node.type.name))
    expect(after).not.toContain('mathBlock')
    // A document is `block+`: whatever the guard chose, the document must still be valid.
    expect(() => editor.state.doc.check()).not.toThrow()
    expect(after.length).toBeGreaterThan(0)
  })
})

describe('pasting into the editor', () => {
  it('turns the clipboard into the same blocks the paste layer produces', () => {
    const editor = mount('')
    const payload = parseClipboardPayload(
      { html: '<h2>عنوان</h2><p>متن <strong>پررنگ</strong> و <span class="katex"><span class="katex-mathml"><math><semantics><mrow><mi>x</mi></mrow><annotation encoding="application/x-tex">x^2</annotation></semantics></math></span></span></p>' },
      editor.schema,
    )
    expect(payload).not.toBeNull()
    editor.chain().focus().insertContent(payload?.blocks ?? []).run()
    const types: string[] = []
    editor.state.doc.forEach((node) => types.push(node.type.name))
    expect(types).toEqual(['heading', 'paragraph'])
    expect(serializeDoc(editor.state.doc).trim()).toBe('## عنوان\n\nمتن **پررنگ** و $x^2$')
  })

  it('never loses text that carries no formatting at all', () => {
    const editor = mount('')
    const payload = parseClipboardPayload({ text: 'خط اول\nخط دوم' }, editor.schema)
    editor.chain().focus().insertContent(payload?.blocks ?? []).run()
    expect(editor.getText()).toContain('خط اول')
    expect(editor.getText()).toContain('خط دوم')
  })
})
