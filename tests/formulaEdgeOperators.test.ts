import { describe, expect, it } from 'vitest'
import { splitEdgeOperators } from '../src/components/math/edgeOperators.ts'

describe('splitEdgeOperators', () => {
  it('splits a trailing equals out of a fragment', () => {
    expect(splitEdgeOperators('x=')).toEqual({ lead: '', core: 'x', trail: '=' })
    expect(splitEdgeOperators('k=')).toEqual({ lead: '', core: 'k', trail: '=' })
  })

  it('splits leading binary operators out of a fragment', () => {
    expect(splitEdgeOperators('=6')).toEqual({ lead: '=', core: '6', trail: '' })
    expect(splitEdgeOperators('\\times50=10')).toEqual({ lead: '×', core: '50=10', trail: '' })
    expect(splitEdgeOperators('\\div2')).toEqual({ lead: '÷', core: '2', trail: '' })
    expect(splitEdgeOperators('<5')).toEqual({ lead: '<', core: '5', trail: '' })
  })

  it('splits both edges of an equation fragment with an arrow', () => {
    expect(splitEdgeOperators('=40\\Longrightarrow')).toEqual({ lead: '=', core: '40', trail: '⟹' })
  })

  it('splits a trailing times after a fraction', () => {
    expect(splitEdgeOperators('\\frac{20}{100}\\times')).toEqual({ lead: '', core: '\\frac{20}{100}', trail: '×' })
    expect(splitEdgeOperators('200\\%=2\\times')).toEqual({ lead: '', core: '200\\%=2', trail: '×' })
  })

  it('leaves signed numbers and complete formulas untouched', () => {
    for (const latex of [
      '+5',
      '-5',
      '-3+5',
      '-(3+5)',
      '- 5',
      'x+4',
      '2\\times3',
      'x<5',
      '\\left(1+\\frac{p}{100}\\right)',
      // A leading sign belongs to its operand inside the isolated run; the
      // run already renders in correct internal order, so signed equations
      // must never be split (regression guard for the integers page).
      '-(-8)=+8',
      '-(+8)=-8',
      '-4-2=-6',
      '-2+3=+1',
      '-6+5-8=-9',
      '+2.05=7.4',
    ]) {
      expect(splitEdgeOperators(latex), latex).toEqual({ lead: '', core: latex, trail: '' })
    }
  })

  it('leaves a standalone operator untouched', () => {
    for (const latex of ['=', '-', '+', '\\times', '\\geq']) {
      expect(splitEdgeOperators(latex), latex).toEqual({ lead: '', core: latex, trail: '' })
    }
  })
})
