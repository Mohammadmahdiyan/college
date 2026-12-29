/** Pure coordinate maths for the chart: no React, no DOM, so it can be unit-tested and reused by the SVG renderer. */

import type { ChartShape, ChartView, Coordinate } from './model.ts'

export interface PlotLayout {
  width: number
  height: number
  left: number
  top: number
  plotWidth: number
  plotHeight: number
  /** Pixels per data unit. The same for both axes: the grid can never be stretched. */
  scale: number
  centreX: number
  centreY: number
  originX: number
  originY: number
  clipX: number
  clipY: number
  clipWidth: number
  clipHeight: number
}

export function computeLayout(view: ChartView, width: number, height: number): PlotLayout {
  const safeWidth = Math.max(220, width)
  const safeHeight = Math.max(200, height)
  const left = safeWidth < 460 ? 32 : 46
  const right = safeWidth < 460 ? 14 : 20
  const top = 18
  const bottom = safeWidth < 460 ? 30 : 38
  const plotWidth = Math.max(40, safeWidth - left - right)
  const plotHeight = Math.max(40, safeHeight - top - bottom)
  const xSpan = Math.max(1e-9, view.xMax - view.xMin)
  const ySpan = Math.max(1e-9, view.yMax - view.yMin)
  const scale = Math.min(plotWidth / xSpan, plotHeight / ySpan)
  const centreX = (view.xMin + view.xMax) / 2
  const centreY = (view.yMin + view.yMax) / 2
  const originX = left + plotWidth / 2 + (0 - centreX) * scale
  const originY = top + plotHeight / 2 + (centreY - 0) * scale
  return {
    width: safeWidth,
    height: safeHeight,
    left,
    top,
    plotWidth,
    plotHeight,
    scale,
    centreX,
    centreY,
    originX,
    originY,
    clipX: originX + view.xMin * scale,
    clipY: originY - view.yMax * scale,
    clipWidth: xSpan * scale,
    clipHeight: ySpan * scale,
  }
}

export function toSvg(layout: PlotLayout, point: Coordinate): { x: number; y: number } {
  return {
    x: layout.originX + point.x * layout.scale,
    y: layout.originY - point.y * layout.scale,
  }
}

export function toData(layout: PlotLayout, svgX: number, svgY: number): Coordinate {
  return {
    x: (svgX - layout.originX) / layout.scale,
    y: (layout.originY - svgY) / layout.scale,
  }
}

/** One decimal is enough for reading a dragged point, but never prints `2.0000000001`. */
export function roundCoordinate(value: number): number {
  return Math.round(value * 100) / 100
}

export function formatNumber(value: number, maximumFractionDigits = 2): string {
  if (!Number.isFinite(value)) return ''
  const rounded = Math.abs(value) < 1e-10 ? 0 : value
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits,
    useGrouping: false,
    minimumFractionDigits: 0,
  }).format(rounded)
}

export function ticksFor(min: number, max: number, step: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(step) || step <= 0 || max <= min) return []
  const values: number[] = []
  const first = Math.ceil(min / step - 1e-9) * step
  for (let value = first; value <= max + 1e-9 && values.length < 400; value += step) {
    values.push(Math.abs(value) < step * 1e-9 ? 0 : Number(value.toFixed(10)))
  }
  return values
}

/**
 * Keeps tick labels readable on a phone: when the configured step would place labels closer than ~42 px, a multiple
 * of the step is used for the numbers while the grid keeps its own (finer) spacing.
 */
export function readableNumberStep(step: number, scale: number, minimumPixels = 42): number {
  if (!Number.isFinite(step) || step <= 0 || !Number.isFinite(scale) || scale <= 0) return step
  let current = step
  for (let index = 0; index < 8 && current * scale < minimumPixels; index += 1) current *= 2
  return current
}

export function shapeDashArray(dash: ChartShape['dash'], width: number): string | undefined {
  if (dash === 'dashed') return `${Math.max(4, width * 2.5)} ${Math.max(3, width * 1.8)}`
  if (dash === 'dotted') return `${Math.max(1, width * 0.7)} ${Math.max(3, width * 2)}`
  return undefined
}

export interface LineEndpoints {
  from: Coordinate
  to: Coordinate
}

/**
 * The visible part of a line/ray/vector through two points. For a full line a very large parameter is enough because
 * the SVG clip path removes anything outside the plot; the value is bounded so no huge coordinates are emitted.
 */
export function lineEndpoints(shape: ChartShape, view: ChartView): LineEndpoints | null {
  if (shape.points.length < 2) return null
  const [first, second] = shape.points
  const dx = second.x - first.x
  const dy = second.y - first.y
  if (Math.abs(dx) < 1e-12 && Math.abs(dy) < 1e-12) return null
  const span = Math.max(view.xMax - view.xMin, view.yMax - view.yMin) * 10
  const length = Math.hypot(dx, dy)
  const ux = dx / length
  const uy = dy / length
  if (shape.kind === 'segment') return { from: first, to: second }
  if (shape.kind === 'ray' || shape.kind === 'vector') {
    return { from: first, to: { x: first.x + ux * span, y: first.y + uy * span } }
  }
  return {
    from: { x: first.x - ux * span, y: first.y - uy * span },
    to: { x: first.x + ux * span, y: first.y + uy * span },
  }
}

/** A parallel/perpendicular line through the third point, relative to the base line formed by the first two. */
export function derivedLineEndpoints(shape: ChartShape, view: ChartView): LineEndpoints | null {
  if (shape.points.length < 3) return null
  const [baseA, baseB, through] = shape.points
  const dx = baseB.x - baseA.x
  const dy = baseB.y - baseA.y
  if (Math.abs(dx) < 1e-12 && Math.abs(dy) < 1e-12) return null
  const slope = shape.kind === 'perpendicular' ? -dx / dy : dy / dx
  const span = Math.max(view.xMax - view.xMin, view.yMax - view.yMin) * 10
  if (!Number.isFinite(slope)) {
    return { from: { x: through.x, y: through.y - span }, to: { x: through.x, y: through.y + span } }
  }
  return {
    from: { x: through.x - span, y: through.y - span * slope },
    to: { x: through.x + span, y: through.y + span * slope },
  }
}

export function polygonPoints(shape: ChartShape): string {
  return shape.points.map((point) => `${point.x},${point.y}`).join(' ')
}

/** A stable, human-readable viewport string for zoom/pan buttons. */
export function zoomView(view: ChartView, factor: number, centre?: Coordinate): ChartView {
  const cx = centre?.x ?? (view.xMin + view.xMax) / 2
  const cy = centre?.y ?? (view.yMin + view.yMax) / 2
  const safeFactor = Math.min(20, Math.max(0.05, factor))
  const xMin = cx + (view.xMin - cx) * safeFactor
  const xMax = cx + (view.xMax - cx) * safeFactor
  const yMin = cy + (view.yMin - cy) * safeFactor
  const yMax = cy + (view.yMax - cy) * safeFactor
  if (xMax - xMin < 0.1 || yMax - yMin < 0.1) return view
  return { xMin, xMax, yMin, yMax }
}

export function panView(view: ChartView, dx: number, dy: number): ChartView {
  return { xMin: view.xMin + dx, xMax: view.xMax + dx, yMin: view.yMin + dy, yMax: view.yMax + dy }
}

/**
 * Snap-to-grid, Photoshop style. The candidate is always a grid intersection, but it is only accepted when the
 * pointer is physically close to it on screen — the threshold is measured in pixels, so zooming in or out changes
 * the behaviour exactly the way a design tool does, never as a fixed numeric delta.
 */
export interface SnapSettings {
  enabled: boolean
  /** Grid step the pointer snaps to, in data units. One of 1, 0.5, 0.25, 0.1. */
  step: number
  /** Snap radius in screen pixels. */
  radiusPx: number
}

export const DEFAULT_SNAP: SnapSettings = { enabled: true, step: 1, radiusPx: 12 }
export const SNAP_STEP_OPTIONS = [1, 0.5, 0.25, 0.1] as const

export function snapStep(value: number, step: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) return value
  return Math.round(value / step) * step
}

export interface SnapResult {
  point: Coordinate
  snapped: boolean
}

/**
 * Snaps each axis independently to the nearest grid line when it is within `radiusPx` on screen. Outside the radius
 * the axis is left alone, so the pointer is never trapped on the grid — dragging near x = 1 snaps x to 1 while y
 * keeps full freedom, exactly like smart guides in a design tool. The pixel radius is divided by the on-screen
 * scale, so zooming changes the reach in data units (as it should), never the reach in pixels.
 */
export function snapPointToGrid(point: Coordinate, scale: number, settings: SnapSettings): SnapResult {
  if (!settings.enabled || !Number.isFinite(scale) || scale <= 0 || !Number.isFinite(settings.step) || settings.step <= 0) {
    return { point, snapped: false }
  }
  const radius = Math.max(0, settings.radiusPx)
  const snapAxis = (value: number): number => {
    const candidate = snapStep(value, settings.step)
    // Pixels per unit is the same on both axes (`computeLayout` never stretches the grid).
    return Math.abs(candidate - value) * scale <= radius ? decimalRound(candidate) : value
  }
  const next = { x: snapAxis(point.x), y: snapAxis(point.y) }
  return { point: next, snapped: next.x !== point.x || next.y !== point.y }
}

/** Removes floating-point dust such as 1.2000000000000002 from snapped coordinates. */
export function decimalRound(value: number): number {
  return Math.round(value * 1e10) / 1e10
}

const round2 = (value: number): number => Math.round(value * 100) / 100

/**
 * A smooth open curve through the given points, drawn as a Catmull-Rom spline converted to cubic Bézier segments.
 * The curve passes through every point (unlike an interpolating Bézier chain through midpoints), so the author
 * controls the shape by dragging the points. With a single point a bare move command is emitted; with two points a
 * straight line (the Bézier degenerates cleanly).
 */
export function smoothCurvePath(points: readonly Coordinate[]): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${round2(points[0].x)} ${round2(points[0].y)}`
  const pts = [points[0], ...points, points[points.length - 1]]
  const first = points[0]
  let path = `M ${round2(first.x)} ${round2(first.y)}`
  for (let index = 1; index < pts.length - 2; index += 1) {
    const p0 = pts[index - 1]
    const p1 = pts[index]
    const p2 = pts[index + 1]
    const p3 = pts[index + 2]
    const c1x = p1.x + (p2.x - p0.x) / 6
    const c1y = p1.y + (p2.y - p0.y) / 6
    const c2x = p2.x - (p3.x - p1.x) / 6
    const c2y = p2.y - (p3.y - p1.y) / 6
    path += ` C ${round2(c1x)} ${round2(c1y)} ${round2(c2x)} ${round2(c2y)} ${round2(p2.x)} ${round2(p2.y)}`
  }
  return path
}

import type { BezierHandle, CartesianChartData } from './model.ts'

/**
 * The SVG path of a bezier shape. Segment i leaves anchor i with handle `out` and arrives at anchor i+1 with handle
 * `in`; a missing handle means the curve leaves/arrives straight from the anchor. With `closed`, the path continues
 * from the last anchor back to the first and closes with `Z` (usable for filled closed shapes).
 *
 * Coordinates are emitted exactly as given (already in the target space — pixel coordinates from the renderer, or
 * data coordinates from tests). Two anchors with no handles produce a straight `C`-segment degenerate that any
 * renderer draws as a line.
 */
export function bezierPath(points: readonly Coordinate[], handles?: readonly (BezierHandle | null | undefined)[], closed = false): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${round2(points[0].x)} ${round2(points[0].y)}`
  const n = points.length
  const get = (index: number) => points[((index % n) + n) % n]
  const handleAt = (index: number): BezierHandle | null | undefined => handles?.[((index % n) + n) % n]
  let path = `M ${round2(points[0].x)} ${round2(points[0].y)}`
  const segments = closed ? n : n - 1
  for (let index = 0; index < segments; index += 1) {
    const a = get(index)
    const b = get(index + 1)
    const c1 = handleAt(index)?.out ?? a
    const c2 = handleAt(index + 1)?.in ?? b
    path += ` C ${round2(c1.x)} ${round2(c1.y)} ${round2(c2.x)} ${round2(c2.y)} ${round2(b.x)} ${round2(b.y)}`
  }
  if (closed) path += ' Z'
  return path
}

/**
 * Reduces a freehand stroke to a manageable anchor list: greedy keep-if-far-enough with a hard cap, always keeping
 * the first and last samples. Used so a stroke stored as a `curve` shape never exceeds the decoder's point budget.
 */
export function simplifyStroke(samples: readonly Coordinate[], minDistance = 0.35, maxPoints = 60): Coordinate[] {
  if (samples.length <= 2) return samples.slice()
  const kept: Coordinate[] = [samples[0]]
  for (let index = 1; index < samples.length - 1; index += 1) {
    const current = samples[index]
    const last = kept[kept.length - 1]
    if (Math.hypot(current.x - last.x, current.y - last.y) >= minDistance) kept.push(current)
    if (kept.length >= maxPoints - 1) break
  }
  kept.push(samples[samples.length - 1])
  let result = kept
  if (result.length > maxPoints) {
    const stride = (result.length - 1) / (maxPoints - 1)
    result = Array.from({ length: maxPoints }, (_, index) => kept[Math.round(index * stride)])
  }
  // Dedupe consecutive identical points (down/up without movement must not create zero-length segments).
  const clean: Coordinate[] = []
  for (const point of result) {
    const last = clean[clean.length - 1]
    if (!last || Math.hypot(point.x - last.x, point.y - last.y) > 1e-9) clean.push(point)
  }
  return clean
}

export interface ContentBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/** Bounds of everything drawable (anchors, vertices, circle extents, function-free). `null` for an empty chart. */
export function contentBounds(data: CartesianChartData): ContentBounds | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const grow = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  for (const point of data.points) grow(point.x, point.y)
  for (const shape of data.shapes) {
    for (const point of shape.points) grow(point.x, point.y)
    if (shape.kind === 'circle' && shape.points[0]) {
      const centre = shape.points[0]
      const r = Math.max(0.1, shape.radius)
      grow(centre.x - r, centre.y - r)
      grow(centre.x + r, centre.y + r)
    }
  }
  if (!Number.isFinite(minX)) return null
  return { minX, minY, maxX, maxY }
}

/**
 * A padded view that frames the given bounds. Degenerate (single-point or perfectly vertical/horizontal) content
 * still gets a usable span via `minimumSpan`. The chart keeps the grid square internally, so independent padding on
 * each axis is enough to frame the content.
 */
export function fitViewToBounds(bounds: ContentBounds, paddingRatio = 0.15, minimumSpan = 4): ChartView {
  const spanX = Math.max(bounds.maxX - bounds.minX, minimumSpan * 0.25)
  const spanY = Math.max(bounds.maxY - bounds.minY, minimumSpan * 0.25)
  const padX = Math.max(spanX * paddingRatio, 0.5)
  const padY = Math.max(spanY * paddingRatio, 0.5)
  const centreX = (bounds.minX + bounds.maxX) / 2
  const centreY = (bounds.minY + bounds.maxY) / 2
  return {
    xMin: roundCoordinate(centreX - spanX / 2 - padX),
    xMax: roundCoordinate(centreX + spanX / 2 + padX),
    yMin: roundCoordinate(centreY - spanY / 2 - padY),
    yMax: roundCoordinate(centreY + spanY / 2 + padY),
  }
}
