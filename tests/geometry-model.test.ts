import { describe, expect, it } from 'vitest'
import {
  type GeometryElement,
  GEOMETRY_LANGUAGE,
  GEOMETRY_VERSION,
  createGeometryFigure,
  decodeFigureData,
  encodeFigureData,
  figureFromFence,
  geometryFigureMarkdown,
  newElementId,
  normalizeFigureData,
} from '../src/geometry/model.ts'
import { SHAPE_CATALOG, createFigureFromCatalog } from '../src/geometry/catalog.ts'

describe('geometry figure model', () => {
  it('round-trips an encoded figure without losing data', () => {
    const figure = createGeometryFigure('triangle-right')
    figure.elements = [
      { id: 'line-1', type: 'line', x1: 10, y1: 20, x2: 110, y2: 120, color: '#dc2626', strokeWidth: 3, dash: 'dashed', arrow: 'end' },
      { id: 'text-1', type: 'text', x: 50, y: 60, text: 'h', size: 20, color: 'auto', rotation: 0 },
      { id: 'measure-1', type: 'measure', x1: 10, y1: 150, x2: 100, y2: 150, label: 'x', color: 'auto', size: 14 },
      { id: 'mark-1', type: 'mark', mark: 'rightAngle', x: 58, y: 152, rotation: 0, size: 18, color: 'auto' },
    ]
    figure.width = 340
    const decoded = decodeFigureData(encodeFigureData(figure))
    expect(decoded.version).toBe(GEOMETRY_VERSION)
    expect(decoded.width).toBe(340)
    expect(decoded.base.kind).toBe('triangle-right')
    expect(decoded.elements).toHaveLength(4)
    expect(decoded.elements[0]).toMatchObject({ dash: 'dashed', arrow: 'end', color: '#dc2626' })
    expect(decoded.elements[1]).toMatchObject({ type: 'text', text: 'h' })
  })

  it('decodes an empty or broken payload to a valid blank figure instead of throwing', () => {
    expect(() => decodeFigureData('not json')).not.toThrow()
    expect(decodeFigureData('not json').base.kind).toBe('square')
    expect(decodeFigureData('').elements).toEqual([])
  })

  it('migrates a version-less payload by normalising it', () => {
    const legacy = { base: { kind: 'circle', stroke: 'red-is-not-hex', fill: 'none' }, elements: [{ type: 'text' }] }
    const decoded = decodeFigureData(JSON.stringify(legacy))
    expect(decoded.version).toBe(GEOMETRY_VERSION)
    expect(decoded.base.stroke).toBe('auto')
    expect(decoded.base.kind).toBe('circle')
    expect(decoded.elements[0]).toMatchObject({ type: 'text', text: 'x', size: 18 })
  })

  it('keeps unknown-but-valid values and clamps the rest', () => {
    const figure = normalizeFigureData({
      version: 1,
      width: 99999,
      base: { kind: 'polygon', sides: 99, strokeWidth: 99 },
      elements: [{ id: 'a', type: 'line', x1: -99999, y1: 0, x2: 0, y2: 0, color: 'blurple', strokeWidth: 99, dash: 'wiggly', arrow: 'sideways' }],
    })
    expect(figure.width).toBe(640)
    expect(figure.base.sides).toBe(12)
    expect(figure.base.strokeWidth).toBe(8)
    expect(figure.elements[0]).toMatchObject({ color: 'auto', strokeWidth: 12, dash: 'solid', arrow: 'none' })
    const first = figure.elements[0]
    expect(first.type === 'line' ? first.x1 : null).toBe(-2000)
  })

  it('regenerates duplicate element ids so selection keeps working', () => {
    const figure = normalizeFigureData({
      version: 1,
      base: { kind: 'square' },
      elements: [
        { id: 'same', type: 'text', text: 'a' },
        { id: 'same', type: 'text', text: 'b' },
        { id: 'same', type: 'line' },
      ],
    })
    const ids = figure.elements.map((element) => element.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('builds a fenced block and reads it back through the language guard', () => {
    const markdown = geometryFigureMarkdown(createGeometryFigure('cube'))
    expect(markdown.startsWith(`\`\`\`${GEOMETRY_LANGUAGE}\n`)).toBe(true)
    expect(figureFromFence(GEOMETRY_LANGUAGE, '{}')).not.toBeNull()
    expect(figureFromFence('cartesian', '{}')).toBeNull()
    expect(figureFromFence(undefined, '{}')).toBeNull()
  })

  it('never generates duplicate ids in a tight loop', () => {
    const ids = new Set(Array.from({ length: 500 }, () => newElementId()))
    expect(ids.size).toBe(500)
  })
})

describe('shape catalog', () => {
  it('every catalog entry creates a valid figure with the requested base kind', () => {
    for (const entry of SHAPE_CATALOG) {
      const figure = createFigureFromCatalog(entry)
      const normalised = normalizeFigureData(figure)
      expect(normalised.base.kind).toBe(entry.base)
      // encoded marker text survives a round trip
      expect(encodeFigureData(normalised)).toContain(`"kind": "${entry.base}"`)
    }
  })

  it('the construction figures seed editable elements (not baked-in pixels)', () => {
    const altitude = createFigureFromCatalog(SHAPE_CATALOG.find((entry) => entry.key === 'altitude')!)
    expect(altitude.elements.some((element) => element.type === 'line' && element.dash === 'dashed')).toBe(true)
    expect(altitude.elements.some((element) => element.type === 'mark' && element.mark === 'rightAngle')).toBe(true)
    const perpendicularBisector = createFigureFromCatalog(SHAPE_CATALOG.find((entry) => entry.key === 'perpendicular-bisector')!)
    expect(perpendicularBisector.elements.filter((element: GeometryElement) => element.type === 'mark' && element.mark === 'tick')).toHaveLength(2)
    const height = SHAPE_CATALOG.length
    expect(height).toBeGreaterThanOrEqual(30)
  })
})
