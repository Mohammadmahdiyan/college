// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { createEditorSchema } from '../../src/editor/model/schema.ts'
import { parseClipboardPayload, normalizeClipboardMath } from '../../src/editor/clipboard/paste.ts'
import type { NodeJson } from '../../src/editor/model/types.ts'

const schema = createEditorSchema()
const paste = (payload: { html?: string; text?: string }) => parseClipboardPayload(payload, schema)

function types(nodes: readonly NodeJson[]): string[] {
  return nodes.flatMap((node) => [
    node.type,
    ...(node.marks ?? []).map((item) => item.type),
    ...types(node.content ?? []),
  ])
}

function mathOf(nodes: readonly NodeJson[]): string[] {
  return nodes.flatMap((node) => [
    ...(node.type === 'mathInline' || node.type === 'mathBlock' ? [String(node.attrs?.latex ?? '')] : []),
    ...mathOf(node.content ?? []),
  ])
}

describe('clipboard paste', () => {
  it('reads ChatGPT/KaTeX HTML with a TeX annotation as a formula', () => {
    const html = `<p>بنابراین <span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow><msup><mi>x</mi><mn>2</mn></msup></mrow><annotation encoding="application/x-tex">x^{2}</annotation></semantics></math></span><span class="katex-html" aria-hidden="true"><span class="base">x2</span></span></span> است.</p>`
    const result = paste({ html })
    expect(result?.source).toBe('html')
    expect(mathOf(result?.blocks ?? [])).toEqual(['x^{2}'])
    const text = (result?.blocks ?? []).map((block) => (block.content ?? []).filter((node) => node.type === 'text').map((node) => node.text).join('')).join(' ')
    expect(text).toContain('است.')
    expect(text).not.toContain('x2')
  })

  it('reads MathML without an annotation (fraction and matrix)', () => {
    const fraction = '<math><mfrac><mn>1</mn><mn>2</mn></mfrac></math>'
    const matrix = '<math><mrow><mo>[</mo><mtable><mtr><mtd><mn>1</mn></mtd><mtd><mn>2</mn></mtd></mtr><mtr><mtd><mn>3</mn></mtd><mtd><mn>4</mn></mtd></mtr></mtable><mo>]</mo></mrow></math>'
    expect(mathOf(paste({ html: `<p>${fraction}</p>` })?.blocks ?? [])).toEqual(['\\frac{1}{2}'])
    expect(mathOf(paste({ html: `<p>${matrix}</p>` })?.blocks ?? [])[0]).toContain('\\begin{bmatrix}')
  })

  it('keeps our own copied formula HTML', () => {
    const html = '<p>توان <span data-math="inline" data-latex="2^{3}" dir="ltr">$2^{3}$</span> است</p>'
    expect(mathOf(paste({ html })?.blocks ?? [])).toEqual(['2^{3}'])
  })

  it('reads HTML formatting, lists and tables', () => {
    const html = '<h2>عنوان</h2><ul><li><strong>یک</strong></li><li><span style="color: #e11d48">دو</span></li></ul><table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>'
    const result = paste({ html })
    const found = types(result?.blocks ?? [])
    expect(found).toContain('heading')
    expect(found).toContain('bulletList')
    expect(found).toContain('table')
    expect(found).toContain('bold')
    expect(found).toContain('textStyle')
  })

  it('reads Markdown plain text into formatting', () => {
    const text = '## عنوان\n\nمتن **پررنگ** و *کج* و $x^2$'
    const result = paste({ text })
    expect(result?.source).toBe('markdown')
    const found = types(result?.blocks ?? [])
    expect(found).toContain('heading')
    expect(found).toContain('bold')
    expect(found).toContain('italic')
    expect(mathOf(result?.blocks ?? [])).toEqual(['x^2'])
  })

  it('reads LaTeX delimiters that Markdown does not understand', () => {
    expect(normalizeClipboardMath('a \\(x+1\\) b')).toBe('a $x+1$ b')
    expect(normalizeClipboardMath('\\[\n\\frac{1}{2}\n\\]')).toBe('$$\n\\frac{1}{2}\n$$')
    const result = paste({ text: 'فرمول \\(a^2+b^2\\) و \\[c^2\\]' })
    expect(mathOf(result?.blocks ?? [])).toEqual(['a^2+b^2', 'c^2'])
  })

  it('never drops plain text', () => {
    const text = 'خط اول\nخط دوم\n\nپاراگراف دوم'
    const result = paste({ text })
    expect(result?.source).toBe('text')
    expect(result?.blocks).toHaveLength(2)
    expect(result?.blocks[0]?.content?.some((node) => node.type === 'hardBreak')).toBe(true)
  })

  it('keeps a bare formula as a formula', () => {
    const result = paste({ text: '\\frac{\\sqrt{x}}{2}' })
    expect(result?.source).toBe('math')
    expect(mathOf(result?.blocks ?? [])).toEqual(['\\frac{\\sqrt{x}}{2}'])
  })

  it('falls back to text when HTML carries nothing usable', () => {
    const result = paste({ html: '', text: 'سلام' })
    expect(result?.source).toBe('text')
    expect(result?.blocks[0]?.type).toBe('paragraph')
  })
})
