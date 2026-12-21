// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CartesianChart } from '../../src/cartesian/CartesianChart'
import {
  CHART_VERSION,
  chartMarkdown,
  createEmptyChart,
  createSampleChart,
  decodeChartData,
  migrateChartData,
  normalizeChartData,
  sanitizeColor,
  sanitizeLabel,
} from '../../src/cartesian/model'
import { compileExpression, sampleExpression } from '../../src/cartesian/expression'
import { computeLayout, ticksFor, toData, toSvg, zoomView } from '../../src/cartesian/geometry'
import { createEditorSchema } from '../../src/editor/model/schema'
import { parseMarkdownToDoc } from '../../src/editor/markdown/parse'
import { serializeDoc, serializeFragment } from '../../src/editor/markdown/serialize'
import { parseClipboardPayload } from '../../src/editor/clipboard/paste'
import { htmlToBlocks } from '../../src/editor/markdown/html'

const schema = createEditorSchema()

function render(source: string): string {
  const match = /```(?:cartesian)?\n([\s\S]*?)\n```/.exec(source)
  const data = decodeChartData(match ? match[1] : source)
  return renderToStaticMarkup(<CartesianChart data={data} />)
}

describe('the coordinate-plane data model', () => {
  it('starts empty but already has axes, a square grid, four quadrants and the −6…6 view', () => {
    const empty = createEmptyChart()
    expect(empty.version).toBe(CHART_VERSION)
    expect(empty.view).toEqual({ xMin: -6, xMax: 6, yMin: -6, yMax: 6 })
    expect(empty.points).toEqual([])
    expect(empty.shapes).toEqual([])
    expect(empty.functions).toEqual([])
    expect(empty.grid.visible).toBe(true)
    expect(empty.grid.step).toBe(1)
    expect(render(chartMarkdown(empty))).toContain('data-axis="x"')
  })

  it('decodes the required sample chart: A(2,3), B(−3,2), C(−2,−4), D(4,−3), segment AB and labels', () => {
    const sample = createSampleChart()
    expect(sample.view).toEqual({ xMin: -6, xMax: 6, yMin: -6, yMax: 6 })
    expect(sample.points.map((point) => [point.label, point.x, point.y])).toEqual([
      ['A', 2, 3], ['B', -3, 2], ['C', -2, -4], ['D', 4, -3],
    ])
    expect(sample.shapes[0].kind).toBe('segment')
    expect(sample.shapes[0].points).toEqual([{ x: -3, y: 2 }, { x: 2, y: 3 }])
    const markup = render(chartMarkdown(sample))
    for (const label of ['A', 'B', 'C', 'D', 'I', 'II', 'III', 'IV']) expect(markup).toContain(`>${label}<`)
    expect(markup).toContain('data-shape-kind="segment"')
    expect(markup).toContain('data-point-x="2"')
    expect(markup).toContain('data-point-y="3"')
  })

  it('round-trips through Markdown and the editor schema without changing the chart', () => {
    const markdown = chartMarkdown(createSampleChart())
    const doc = parseMarkdownToDoc(markdown, schema)
    expect(doc.firstChild?.type.name).toBe('cartesianPlane')
    const saved = serializeDoc(doc)
    expect(saved).toContain('```cartesian')
    expect(saved).toContain('"version": 1')
    expect(decodeChartData(saved.replace(/^```cartesian\n/, '').replace(/\n```$/, ''))).toEqual(createSampleChart())
    expect(serializeDoc(parseMarkdownToDoc(saved, schema))).toBe(saved)
  })

  it('keeps a malformed fence as code instead of losing it', () => {
    const doc = parseMarkdownToDoc('```cartesian\n{ this is not json }\n```', schema)
    expect(doc.firstChild?.type.name).toBe('codeBlock')
  })

  it('copies and pastes the chart as the same structured block', () => {
    const doc = parseMarkdownToDoc(chartMarkdown(createSampleChart()), schema)
    const chart = doc.firstChild
    expect(chart).not.toBeNull()
    const copied = serializeFragment([chart!])
    const pasted = parseClipboardPayload({ text: copied }, schema)
    expect(pasted?.source).toBe('markdown')
    expect(pasted?.blocks[0]?.type).toBe('cartesianPlane')
    expect(decodeChartData(String(pasted?.blocks[0]?.attrs?.data ?? ''))).toEqual(createSampleChart())
  })

  it('reads a copied chart back from its clipboard HTML', () => {
    const element = document.createElement('div')
    element.setAttribute('data-cartesian-plane', 'true')
    element.setAttribute('data-chart', JSON.stringify(createSampleChart()))
    element.textContent = 'دستگاه مختصات'
    const blocks = htmlToBlocks(element.outerHTML)
    expect(blocks?.[0]?.type).toBe('cartesianPlane')
    expect(decodeChartData(String(blocks?.[0]?.attrs?.data ?? ''))).toEqual(createSampleChart())
  })

  it('migrates older payloads and never keeps unknown keys', () => {
    const migrated = migrateChartData({
      version: 0,
      showGrid: false,
      axisColor: '#ff0000',
      points: [{ label: 'P', x: 1, y: 2 }],
      evil: '<script>alert(1)</script>',
    })
    expect(migrated.version).toBe(CHART_VERSION)
    expect(migrated.grid.visible).toBe(false)
    expect(migrated.axes.colorX).toBe('#ff0000')
    expect(migrated.points[0]).toMatchObject({ label: 'P', x: 1, y: 2 })
    expect(migrated).not.toHaveProperty('evil')
    expect(JSON.stringify(migrated)).not.toContain('script')
  })

  it('sanitises labels, colours, finite numbers and oversized arrays', () => {
    expect(sanitizeColor('javascript:alert(1)')).toBe('#334155')
    expect(sanitizeColor('url(https://evil.example/x)')).toBe('#334155')
    expect(sanitizeColor('#ff0000')).toBe('#ff0000')
    expect(sanitizeLabel('<img src=x onerror=alert(1)>')).not.toContain('<')
    const data = normalizeChartData({
      points: Array.from({ length: 260 }, (_, index) => ({ label: `<b>${index}</b>`, x: 'NaN', y: Infinity })),
      functions: [{ expression: '<script>alert(1)</script>', color: 'javascript:1' }],
    })
    expect(data.points).toHaveLength(200)
    expect(data.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))).toBe(true)
    expect(data.functions[0].color).toMatch(/^#[0-9a-f]{6}$/)
    expect(JSON.stringify(data)).not.toContain('<script>')
    const markup = renderToStaticMarkup(<CartesianChart data={data} />)
    expect(markup).not.toContain('javascript:')
    expect(markup).not.toContain('<script')
  })
})

describe('the expression engine', () => {
  it('plots a quadratic and handles implicit multiplication and powers', () => {
    const compiled = compileExpression('y = 2x² − 4')
    expect(compiled.ok).toBe(true)
    expect(compiled.evaluate(0)).toBe(-4)
    expect(compiled.evaluate(3)).toBe(14)
    expect(compileExpression('x^2 - 4').evaluate(-3)).toBe(5)
    expect(compileExpression('2(x+1)').evaluate(3)).toBe(8)
    expect(compileExpression('(x+1)(x-1)').evaluate(3)).toBe(8)
  })

  it('accepts roots, fractions, trigonometric functions and π without eval', () => {
    expect(compileExpression('√x').evaluate(9)).toBe(3)
    expect(compileExpression('1/x').evaluate(4)).toBe(0.25)
    expect(compileExpression('sin(pi/2)').evaluate(0)).toBeCloseTo(1, 10)
    expect(compileExpression('log(100)').evaluate(0)).toBe(2)
    expect(compileExpression('alert(1)').ok).toBe(false)
    expect(compileExpression('window.location').ok).toBe(false)
    expect(compileExpression('constructor').ok).toBe(false)
    expect(compileExpression('x; alert(1)').ok).toBe(false)
  })

  it('cuts the path at a rational asymptote instead of drawing a false vertical line', () => {
    const compiled = compileExpression('1/x')
    const sampled = sampleExpression(compiled, { xMin: -6, xMax: 6, yMin: -6, yMax: 6 }, 900)
    expect(sampled.hasGap).toBe(true)
    expect(sampled.segments.length).toBeGreaterThanOrEqual(2)
    expect(sampled.segments.every((segment) => segment.points.every((point) => Math.abs(point.x) > 0.0001))).toBe(true)
    const markup = renderToStaticMarkup(
      <CartesianChart data={{ ...createEmptyChart(), functions: [{ id: 'function-1', expression: '1/x', label: 'f(x)', color: '#dc2626', width: 2, opacity: 1, dash: 'solid', visible: true }] }} />,
    )
    expect((markup.match(/<path /g) ?? []).length).toBeGreaterThanOrEqual(2)
  })

  it('limits a radical to its domain and reports a valid-domain status', () => {
    const compiled = compileExpression('sqrt(x)')
    const sampled = sampleExpression(compiled, { xMin: -6, xMax: 6, yMin: -6, yMax: 6 }, 400)
    expect(sampled.segments.length).toBe(1)
    expect(sampled.segments[0].points.every((point) => point.x >= 0)).toBe(true)
    expect(compileExpression('sqrt(x)').evaluate(-1)).toBeNaN()
  })
})

describe('the plot geometry', () => {
  it('keeps the same scale on both axes so a square grid is never stretched', () => {
    const layout = computeLayout({ xMin: -6, xMax: 6, yMin: -6, yMax: 6 }, 800, 500)
    expect(layout.scale).toBeGreaterThan(0)
    expect(layout.clipWidth / 12).toBeCloseTo(layout.scale, 8)
    expect(layout.clipHeight / 12).toBeCloseTo(layout.scale, 8)
    const origin = toSvg(layout, { x: 0, y: 0 })
    expect(origin.x).toBeCloseTo(layout.originX, 8)
    expect(origin.y).toBeCloseTo(layout.originY, 8)
    const projected = toSvg(layout, { x: 2.5, y: -3 })
    const roundTrip = toData(layout, projected.x, projected.y)
    expect(roundTrip.x).toBeCloseTo(2.5, 8)
    expect(roundTrip.y).toBeCloseTo(-3, 8)
  })

  it('generates negative and positive ticks and zooms around the cursor', () => {
    expect(ticksFor(-6, 6, 2)).toEqual([-6, -4, -2, 0, 2, 4, 6])
    const zoomed = zoomView({ xMin: -6, xMax: 6, yMin: -6, yMax: 6 }, 0.5, { x: 2, y: 2 })
    expect(zoomed.xMax - zoomed.xMin).toBeCloseTo(6, 8)
    expect(zoomed.yMax - zoomed.yMin).toBeCloseTo(6, 8)
    expect(zoomed.xMin).toBeCloseTo(-2, 8)
  })

  it('applies grid opacity and element styles to the SVG', () => {
    const data = createSampleChart()
    data.grid.opacity = 0.12
    data.grid.visible = true
    data.shapes[0].dash = 'dashed'
    const markup = renderToStaticMarkup(<CartesianChart data={data} />)
    expect(markup).toContain('data-grid="true"')
    expect(markup).toContain('opacity="0.12"')
    expect(markup).toContain('stroke-dasharray')
  })
})
