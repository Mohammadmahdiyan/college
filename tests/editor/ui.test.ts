import { describe, expect, it } from 'vitest'
import { getSchema } from '@tiptap/core'
import { actionLatex, QUICK_MATH_ACTIONS, selectionToLatex } from '../../src/editor/math/quick'
import { cleanEditableLatex, latexProblem, normalizeLatex } from '../../src/editor/math/latex'
import { createEditorExtensions } from '../../src/editor/ui/extensions'

const action = (id: string) => {
  const found = QUICK_MATH_ACTIONS.find((item) => item.id === id)
  if (!found) throw new Error(`unknown action ${id}`)
  return found
}

describe('the one-click mathematics of the toolbar', () => {
  it('puts the selected number into the template and leaves a slot for the exponent', () => {
    expect(actionLatex(action('power'), '2')).toBe('2^{#?}')
    expect(actionLatex(action('fraction'), 'a')).toBe('\\frac{a}{#?}')
    expect(actionLatex(action('integral'), 'f(x)')).toBe('\\int f(x) \\, dx')
    expect(actionLatex(action('sqrt'), 'x+1')).toBe('\\sqrt{x+1}')
  })

  it('turns a non-mathematical selection into text instead of breaking the formula', () => {
    expect(selectionToLatex('نیروی وارد بر جسم')).toBe('\\text{نیروی وارد بر جسم}')
    expect(actionLatex(action('power'), 'سرعت')).toBe('\\text{سرعت}^{#?}')
  })

  it('keeps every slot empty when nothing is selected', () => {
    expect(actionLatex(action('power'), '')).toBe('#?^{#?}')
    expect(actionLatex(action('fraction'), '   ')).toBe('\\frac{#?}{#?}')
    expect(actionLatex(action('definite-integral'), '')).toBe('\\int_{#?}^{#?} #? \\, dx')
  })

  it('marks matrices and systems as display formulas', () => {
    expect(action('matrix-2').display).toBe(true)
    expect(action('cases').display).toBe(true)
    expect(action('power').display).toBeUndefined()
  })

  it('has an id, a Persian label, a hint and a template for every action, with no duplicate ids', () => {
    const ids = QUICK_MATH_ACTIONS.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const item of QUICK_MATH_ACTIONS) {
      expect(item.label.length).toBeGreaterThan(1)
      expect(item.hint.length).toBeGreaterThan(0)
      expect(item.template.length).toBeGreaterThan(0)
    }
  })
})

describe('what MathLive can leave behind', () => {
  it('drops unfilled slots instead of saving them as a formula', () => {
    expect(cleanEditableLatex('2^{#?}')).toBe('2')
    expect(cleanEditableLatex('#?^{#?}')).toBe('')
    expect(cleanEditableLatex('\\frac{#?}{#?}')).toBe('')
    expect(cleanEditableLatex('\\frac{1}{#?}')).toBe('\\frac{1}{}')
    expect(cleanEditableLatex('\\placeholder{}x')).toBe('x')
  })

  it('keeps a real formula untouched', () => {
    expect(cleanEditableLatex('\\frac{a}{b}')).toBe('\\frac{a}{b}')
    expect(normalizeLatex(' x ')).toBe('x')
  })

  it('reports the problems an author can actually make', () => {
    expect(latexProblem('')).toBeTruthy()
    expect(latexProblem('\\frac{1}{2}')).toBeNull()
    expect(latexProblem('\\frac{1}{2')).toContain('آکولاد')
    expect(latexProblem('}')).toContain('آکولاد')
    expect(latexProblem('\\left(x')).toBeTruthy()
    expect(latexProblem('\\begin{cases} a \\end{aligned}')).toBeTruthy()
    expect(latexProblem('\\begin{bmatrix} 1 & 2 \\\\ 3 & 4 \\end{bmatrix}')).toBeNull()
    expect(latexProblem('f\\left(x\\right) = x^2')).toBeNull()
  })
})

describe('the editor schema', () => {
  it('can be built without a browser and knows the project constructs', () => {
    const schema = getSchema(createEditorExtensions())
    for (const name of ['doc', 'paragraph', 'heading', 'mathInline', 'mathBlock', 'specialBlock', 'rawInline', 'honorific', 'emoji', 'mini', 'table', 'image', 'spoiler']) {
      expect(schema.nodes[name] ?? schema.marks[name], name).toBeTruthy()
    }
    expect(schema.nodes.mathInline.spec.inline).toBe(true)
    expect(schema.nodes.mathInline.isAtom).toBe(true)
    expect(schema.nodes.mathBlock.spec.group).toBe('block')
  })
})
