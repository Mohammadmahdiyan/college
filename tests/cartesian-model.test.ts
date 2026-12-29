/**
 * The Cartesian chart model: additive migration of new fields, bezier paths, freehand simplification, duplication
 * and content bounds. These are the invariants the editor and the public renderer rely on.
 */
import { describe, expect, it } from 'vitest'
import {
  CHART_VERSION,
  createEmptyChart,
  decodeChartData,
  defaultShape,
  duplicateChartElement,
  encodeChartData,
  type CartesianChartData,
  type ChartShape,
} from '../src/cartesian/model.ts'
import { bezierPath, contentBounds, fitViewToBounds, simplifyStroke, smoothCurvePath } from '../src/cartesian/geometry.ts'

describe('cartesian additive migration', () => {
  it('decodes legacy charts with none of the new fields', () => {
    const legacy = {
      version: 1,
      shapes: [{ id: 'shape-1', kind: 'segment', label: 'AB', points: [{ x: 0, y: 0 }, { x: 2, y: 2 }] }],
      points: [{ id: 'point-1', label: 'A', x: 1, y: 1 }],
    }
    const data = decodeChartData(JSON.stringify(legacy))
    expect(data.shapes).toHaveLength(1)
    expect(data.shapes[0].handles).toBeUndefined()
    expect(data.shapes[0].closed).toBeUndefined()
    expect(data.shapes[0].hidden).toBeUndefined()
  })

  it('round-trips bezier anchors, handles, closed and hidden flags', () => {
    const chart = createEmptyChart()
    const shape = defaultShape('bezier', chart.shapes)
    shape.handles = [{ in: null, out: { x: 0.5, y: 1.5 } }, { in: { x: 1.5, y: -0.5 }, out: null }]
    shape.closed = true
    shape.hidden = true
    chart.shapes = [shape]
    const json = encodeChartData(chart)
    const decoded = decodeChartData(json)
    expect(decoded.shapes[0].kind).toBe('bezier')
    expect(decoded.shapes[0].closed).toBe(true)
    expect(decoded.shapes[0].hidden).toBe(true)
    expect(decoded.shapes[0].handles).toHaveLength(2)
    expect(decoded.shapes[0].handles?.[0]?.out).toEqual({ x: 0.5, y: 1.5 })
    expect(decoded.shapes[0].handles?.[0]?.in).toBeNull()
    expect(decoded.shapes[0].handles?.[1]?.in).toEqual({ x: 1.5, y: -0.5 })
  })

  it('normalises malformed handles to a full-length array of nulls', () => {
    const raw = {
      version: 1,
      shapes: [{ id: 'shape-1', kind: 'bezier', label: 'b', points: [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 0 }], handles: [{ out: { x: 0.5, y: 2 } }, 'garbage'] }],
    }
    const decoded = decodeChartData(JSON.stringify(raw))
    expect(decoded.shapes[0].handles).toHaveLength(3)
    expect(decoded.shapes[0].handles?.[0]?.out).toEqual({ x: 0.5, y: 2 })
    expect(decoded.shapes[0].handles?.[1]).toEqual({ in: null, out: null })
    expect(decoded.shapes[0].handles?.[2]).toEqual({ in: null, out: null })
  })

  it('drops unknown kinds and repairs a bezier with too few anchors', () => {
    const raw = { version: 1, shapes: [{ id: 's', kind: 'watercolor', points: [] }, { id: 'b', kind: 'bezier', points: [{ x: 1, y: 1 }] }] }
    const decoded = decodeChartData(JSON.stringify(raw))
    expect(decoded.shapes[0].kind).toBe('segment')
    expect(decoded.shapes[1].kind).toBe('bezier')
    expect(decoded.shapes[1].points.length).toBeGreaterThanOrEqual(2)
  })

  it('keeps the hidden flag at the shape level and sanitises text shapes', () => {
    const raw = { version: 1, shapes: [{ id: 't', kind: 'text', points: [{ x: 1, y: 2 }], text: '<img src=x onerror=alert(1)>', hidden: true }] }
    const decoded = decodeChartData(JSON.stringify(raw))
    expect(decoded.shapes[0].hidden).toBe(true)
    expect(decoded.shapes[0].text).not.toContain('<img')
  })
})

describe('bezierPath', () => {
  it('emits a move command and cubic segments through the anchors', () => {
    const d = bezierPath([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 4, y: 2 }], [
      { in: null, out: { x: 0.5, y: 2 } },
      { in: { x: 1.5, y: 2 }, out: { x: 2.5, y: -2 } },
      { in: { x: 3.5, y: -2 }, out: null },
    ])
    expect(d.startsWith('M 0 0')).toBe(true)
    expect((d.match(/C /g) ?? []).length).toBe(2)
    expect(d).toContain('4 2')
    expect(d.endsWith('Z')).toBe(false)
  })

  it('closes the path for closed shapes and degenerates to a line without handles', () => {
    const closed = bezierPath([{ x: 0, y: 0 }, { x: 2, y: 0 }], undefined, true)
    expect(closed.endsWith('Z')).toBe(true)
    const bare = bezierPath([{ x: 1, y: 1 }, { x: 3, y: 4 }])
    expect(bare).toBe('M 1 1 C 1 1 3 4 3 4')
  })
})

describe('simplifyStroke', () => {
  it('keeps the endpoints and caps the number of anchors', () => {
    const samples = Array.from({ length: 400 }, (_, index) => ({ x: index * 0.05, y: Math.sin(index * 0.05) }))
    const simplified = simplifyStroke(samples, 0.35, 60)
    expect(simplified.length).toBeGreaterThanOrEqual(2)
    expect(simplified.length).toBeLessThanOrEqual(60)
    expect(simplified[0]).toEqual(samples[0])
    expect(simplified[simplified.length - 1]).toEqual(samples[samples.length - 1])
  })

  it('a tap (two identical samples) yields at most two points', () => {
    expect(simplifyStroke([{ x: 1, y: 1 }, { x: 1, y: 1 }], 0.35, 60)).toHaveLength(2)
  })
})

describe('duplicateChartElement', () => {
  const base = (): CartesianChartData => {
    const chart = createEmptyChart()
    chart.points = [{ id: 'point-1', label: 'A', x: 1, y: 1, color: '#dc2626', size: 5, showLabel: true, showCoords: false, labelDx: 10, labelDy: -10 }]
    const shape = defaultShape('bezier', [])
    shape.id = 'shape-1'
    shape.points = [{ x: 0, y: 0 }, { x: 2, y: 2 }]
    shape.handles = [{ in: null, out: { x: 0.5, y: 1 } }, { in: { x: 1.5, y: 1 }, out: null }]
    chart.shapes = [shape]
    chart.functions = [{ id: 'function-1', expression: 'x^2', label: 'f1(x)', color: '#2563eb', width: 2, opacity: 1, dash: 'solid', visible: true }]
    return chart
  }

  it('duplicates a shape with a new id, offset geometry and deep-copied handles', () => {
    const result = duplicateChartElement(base(), 'shape-1')
    expect(result).not.toBeNull()
    expect(result!.data.shapes).toHaveLength(2)
    const copy = result!.data.shapes[1]
    expect(copy.id).not.toBe('shape-1')
    expect(copy.points[0]).toEqual({ x: 0.5, y: 0.5 })
    expect(copy.handles?.[0]?.out).toEqual({ x: 1, y: 1.5 })
    // deep copy: mutating the copy must not touch the original
    copy.points[0].x = -99
    expect(result!.data.shapes[0].points[0].x).toBe(0)
  })

  it('duplicates points and functions; unknown ids return null', () => {
    const withPoint = duplicateChartElement(base(), 'point-1')
    expect(withPoint!.data.points).toHaveLength(2)
    expect(withPoint!.data.points[1].x).toBe(1.5)
    const withFunction = duplicateChartElement(base(), 'function-1')
    expect(withFunction!.data.functions).toHaveLength(2)
    expect(duplicateChartElement(base(), 'nope')).toBeNull()
  })
})

describe('contentBounds / fitViewToBounds', () => {
  it('returns null for an empty chart', () => {
    expect(contentBounds(createEmptyChart())).toBeNull()
  })

  it('frames shapes and points with padding, including circle extents', () => {
    const chart = createEmptyChart()
    chart.points = [{ id: 'point-1', label: 'A', x: -2, y: 3, color: '#000000', size: 5, showLabel: true, showCoords: false, labelDx: 10, labelDy: -10 }]
    const circle = defaultShape('circle', []) as ChartShape
    circle.points = [{ x: 4, y: -1 }]
    circle.radius = 2
    chart.shapes = [circle]
    const bounds = contentBounds(chart)!
    expect(bounds.minX).toBeLessThanOrEqual(-2)
    expect(bounds.maxX).toBeGreaterThanOrEqual(6)
    const view = fitViewToBounds(bounds)
    expect(view.xMin).toBeLessThanOrEqual(bounds.minX)
    expect(view.xMax).toBeGreaterThanOrEqual(bounds.maxX)
    expect(view.yMin).toBeLessThanOrEqual(bounds.minY)
    expect(view.yMax).toBeGreaterThanOrEqual(bounds.maxY)
  })
})

describe('the saved version marker is unchanged', () => {
  it('remains version 1 (additive migration, not a format break)', () => {
    expect(CHART_VERSION).toBe(1)
    expect(JSON.parse(encodeChartData(createEmptyChart())).version).toBe(1)
  })
})

describe('smoothCurvePath stays available for curve/freehand shapes', () => {
  it('builds a smooth path through the simplified points', () => {
    const d = smoothCurvePath([{ x: 0, y: 0 }, { x: 2, y: 2 }, { x: 4, y: 0 }])
    expect(d.startsWith('M 0 0')).toBe(true)
    expect(d).toContain('C')
  })
})
