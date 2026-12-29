// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CartesianChart } from '../../src/cartesian/CartesianChart'
import {
  AUTO_COLOR,
  createEmptyChart,
  createSampleChart,
  decodeChartData,
  encodeChartData,
  normalizeChartData,
  sanitizeColor,
} from '../../src/cartesian/model'
import { parseQuickInput, quickLineLabel } from '../../src/cartesian/quickAdd'
import { DEFAULT_SNAP, snapPointToGrid } from '../../src/cartesian/geometry'

describe('theme-aware colours', () => {
  it('accepts the auto sentinel and keeps hex colours unchanged', () => {
    expect(sanitizeColor('auto')).toBe(AUTO_COLOR)
    expect(sanitizeColor('AUTO')).toBe(AUTO_COLOR)
    expect(sanitizeColor('#FFFFFF')).toBe('#ffffff')
    expect(sanitizeColor('not-a-colour', '#123456')).toBe('#123456')
    expect(sanitizeColor('javascript:alert(1)', '#123456')).toBe('#123456')
  })

  it('ships theme-following defaults for background, grid and axes', () => {
    const empty = createEmptyChart()
    expect(empty.display.background).toBe(AUTO_COLOR)
    expect(empty.grid.color).toBe(AUTO_COLOR)
    expect(empty.axes.colorX).toBe(AUTO_COLOR)
    expect(empty.axes.colorY).toBe(AUTO_COLOR)
  })

  it('migrates the legacy built-in defaults to auto but preserves a custom colour', () => {
    const legacy = normalizeChartData({
      display: { background: '#ffffff' },
      grid: { color: '#94a3b8' },
      axes: { colorX: '#1f2937', colorY: '#1f2937' },
    })
    expect(legacy.display.background).toBe(AUTO_COLOR)
    expect(legacy.grid.color).toBe(AUTO_COLOR)
    expect(legacy.axes.colorX).toBe(AUTO_COLOR)
    expect(legacy.axes.colorY).toBe(AUTO_COLOR)

    const custom = normalizeChartData({
      display: { background: '#0b3d2e' },
      grid: { color: '#123456' },
      axes: { colorX: '#abcdef', colorY: '#fedcba' },
    })
    expect(custom.display.background).toBe('#0b3d2e')
    expect(custom.grid.color).toBe('#123456')
    expect(custom.axes.colorX).toBe('#abcdef')
    expect(custom.axes.colorY).toBe('#fedcba')
  })

  it('round-trips auto through encode/decode without losing the sentinel', () => {
    const json = encodeChartData(createEmptyChart())
    expect(json).toContain('"background": "auto"')
    const decoded = decodeChartData(json)
    expect(decoded.display.background).toBe(AUTO_COLOR)
    expect(decoded.grid.color).toBe(AUTO_COLOR)
  })

  it('marks the shared SVG with the active theme so neither mode leaks white chrome', () => {
    document.documentElement.classList.remove('dark')
    const light = renderToStaticMarkup(<CartesianChart data={createSampleChart()} />)
    expect(light).toContain('data-chart-theme="light"')
    document.documentElement.classList.add('dark')
    const dark = renderToStaticMarkup(<CartesianChart data={createSampleChart()} />)
    expect(dark).toContain('data-chart-theme="dark"')
    // The hard-coded light chrome must be gone from the markup in both modes.
    expect(light).not.toContain('border-[#d8dee9]')
    expect(light).toContain('#ffffff')
    expect(dark).not.toContain('#ffffff')
    expect(dark).toContain('#1c1c1c')
    document.documentElement.classList.remove('dark')
  })
})

describe('typed quick-add input', () => {
  it('understands coordinate pairs', () => {
    expect(parseQuickInput('(2, 3)')).toEqual({ ok: true, kind: 'point', x: 2, y: 3 })
    expect(parseQuickInput('(-3, 4)')).toEqual({ ok: true, kind: 'point', x: -3, y: 4 })
    expect(parseQuickInput('(0.5, -2)')).toEqual({ ok: true, kind: 'point', x: 0.5, y: -2 })
    expect(parseQuickInput('(2،3)')).toEqual({ ok: true, kind: 'point', x: 2, y: 3 })
    expect(parseQuickInput('(1 + 1, 2)')).toMatchObject({ ok: false })
    expect(parseQuickInput('(1, 2, 3)')).toMatchObject({ ok: false })
  })

  it('turns x = const into a vertical line and y = const into a horizontal line', () => {
    expect(parseQuickInput('x = 1')).toEqual({ ok: true, kind: 'vertical-line', at: 1, expression: 'x = 1' })
    expect(parseQuickInput('x=2')).toEqual({ ok: true, kind: 'vertical-line', at: 2, expression: 'x = 2' })
    expect(parseQuickInput('y = 2')).toEqual({ ok: true, kind: 'horizontal-line', at: 2, expression: 'y = 2' })
    expect(parseQuickInput('y = -1.5')).toEqual({ ok: true, kind: 'horizontal-line', at: -1.5, expression: 'y = -1.5' })
    expect(parseQuickInput('x = 1/2')).toEqual({ ok: true, kind: 'vertical-line', at: 0.5, expression: 'x = 0.5' })
  })

  it('rejects x = x and x = x + 1 with a readable Persian error', () => {
    expect(parseQuickInput('x = x')).toMatchObject({ ok: false })
    expect(parseQuickInput('x = x + 1')).toMatchObject({ ok: false })
  })

  it('treats y = … with a variable as a function', () => {
    for (const source of ['y = 2x + 3', 'y = x^2', 'y = x^2 - 4', 'y = sqrt(x)', 'y = 1/x', 'y = sin(x)']) {
      const parsed = parseQuickInput(source)
      expect(parsed.ok, source).toBe(true)
      if (parsed.ok) expect(parsed.kind).toBe('function')
    }
    expect(parseQuickInput('y = x^2')).toMatchObject({ ok: true, expression: 'x^2' })
  })

  it('accepts bare expressions and function definitions', () => {
    expect(parseQuickInput('x^2')).toEqual({ ok: true, kind: 'function', expression: 'x^2' })
    expect(parseQuickInput('sin(x)')).toEqual({ ok: true, kind: 'function', expression: 'sin(x)' })
    expect(parseQuickInput('f(x) = x^2 - 4')).toEqual({ ok: true, kind: 'function', expression: 'x^2 - 4' })
  })

  it('rejects unsupported input with a readable error instead of executing anything', () => {
    for (const source of ['', '   ', 'alert(1)', 'y = x +', 'x = 1; alert(2)', 'y =', '(2; 3)']) {
      const parsed = parseQuickInput(source)
      expect(parsed.ok, JSON.stringify(source)).toBe(false)
      if (!parsed.ok) expect(parsed.error.length).toBeGreaterThan(3)
    }
  })

  it('never trusts what the user typed: labels cannot contain markup', () => {
    expect(quickLineLabel(2)).toBe('2')
    expect(quickLineLabel(-3.25)).toBe('-3.25')
  })
})

describe('snap to grid', () => {
  const scale = 60 // pixels per unit at a zoomed-in view

  it('pulls 0.95 → 1, 1.04 → 1, 1.92 → 2, 2.08 → 2', () => {
    const snap = { ...DEFAULT_SNAP, step: 1, radiusPx: 12 }
    expect(snapPointToGrid({ x: 0.95, y: 5 }, scale, snap)).toEqual({ point: { x: 1, y: 5 }, snapped: true })
    expect(snapPointToGrid({ x: 1.04, y: 5 }, scale, snap)).toEqual({ point: { x: 1, y: 5 }, snapped: true })
    expect(snapPointToGrid({ x: 1.92, y: 5 }, scale, snap)).toEqual({ point: { x: 2, y: 5 }, snapped: true })
    expect(snapPointToGrid({ x: 2.08, y: 5 }, scale, snap)).toEqual({ point: { x: 2, y: 5 }, snapped: true })
  })

  it('snaps each axis independently (smart guides): x can snap while y stays free', () => {
    const snap = { ...DEFAULT_SNAP, step: 1, radiusPx: 12 }
    expect(snapPointToGrid({ x: 0.95, y: 0.54 }, 60, snap)).toEqual({ point: { x: 1, y: 0.54 }, snapped: true })
    expect(snapPointToGrid({ x: 1.4, y: 0.96 }, 60, snap)).toEqual({ point: { x: 1.4, y: 1 }, snapped: true })
  })

  it('does not trap the pointer: far from a grid point the position stays free', () => {
    const snap = { ...DEFAULT_SNAP, step: 1, radiusPx: 12 }
    // 0.3 data units away = 18 px at this scale — outside the 12 px radius
    expect(snapPointToGrid({ x: 1.3, y: 0 }, scale, snap)).toEqual({ point: { x: 1.3, y: 0 }, snapped: false })
    // 0.15 data units away = 9 px — inside the radius, so it snaps
    expect(snapPointToGrid({ x: 1.15, y: 0 }, scale, snap)).toEqual({ point: { x: 1, y: 0 }, snapped: true })
  })

  it('measures the snap radius in pixels, so zooming changes the reach in data units', () => {
    const snap = { ...DEFAULT_SNAP, step: 1, radiusPx: 12 }
    // Same 0.15 data-unit offset: zoomed out it is only 3 px (snaps), zoomed in it is 30 px (does not)
    expect(snapPointToGrid({ x: 1.15, y: 0 }, 20, snap).snapped).toBe(true)
    expect(snapPointToGrid({ x: 1.15, y: 0 }, 200, snap).snapped).toBe(false)
  })

  it('snaps to the configured step (1, 0.5, 0.25, 0.1) and respects the toggle', () => {
    const base = { ...DEFAULT_SNAP, radiusPx: 12 }
    expect(snapPointToGrid({ x: 0.51, y: 0 }, 100, { ...base, step: 0.5 }).point.x).toBe(0.5)
    expect(snapPointToGrid({ x: 0.26, y: 0 }, 100, { ...base, step: 0.25 }).point.x).toBe(0.25)
    expect(snapPointToGrid({ x: 0.13, y: 0 }, 200, { ...base, step: 0.1 }).point.x).toBeCloseTo(0.1, 10)
    expect(snapPointToGrid({ x: 0.95, y: 0.95 }, 100, { ...base, enabled: false })).toEqual({ point: { x: 0.95, y: 0.95 }, snapped: false })
  })
})

describe('typed quick-add: constant detection', () => {
  it('does not mistake sin(x·pi) for a constant (it is x-dependent)', () => {
    const result = parseQuickInput('y = sin(pi*x)')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.kind).toBe('function')
  })

  it('accepts a truly constant right-hand side as a line', () => {
    const result = parseQuickInput('x = 2 + 3 * 2')
    expect(result).toMatchObject({ ok: true, kind: 'vertical-line', at: 8 })
    const horizontal = parseQuickInput('y = sqrt(9) + 1')
    expect(horizontal).toMatchObject({ ok: true, kind: 'horizontal-line', at: 4 })
  })

  it('treats 0*x as x-dependent (a function), never as a line', () => {
    const result = parseQuickInput('y = 0*x')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.kind).toBe('function')
  })
})
