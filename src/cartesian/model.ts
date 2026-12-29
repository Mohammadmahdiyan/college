/**
 * The saved data model of a coordinate plane.
 *
 * A chart is stored as one fenced code block in the article's Markdown:
 *
 * ```cartesian
 * { "version": 1, … }
 * ```
 *
 * The block is plain, structured JSON: no HTML, no script and no raster image. The editor and the public page both
 * decode it with `decodeChartData`, so a chart looks the same in both places and legacy or hand-edited JSON can never
 * inject markup. New fields are additive; `migrateChartData` upgrades older versions.
 */

export const CHART_VERSION = 1 as const
export const CHART_LANGUAGE = 'cartesian'
/** Sentinel for «follow the site theme». Resolved at render time by `src/cartesian/theme.ts`. */
export const AUTO_COLOR = 'auto' as const

export type LineDash = 'solid' | 'dashed' | 'dotted'

export interface Coordinate {
  x: number
  y: number
}

/**
 * The two Bézier control handles of one anchor of a `bezier` shape, stored as **absolute** data coordinates.
 * `in` shapes the segment arriving at this anchor, `out` the segment leaving it. `null` means «no handle» —
 * the curve then leaves/arrives straight from the anchor. Handles are optional per anchor so a bezier can mix
 * smooth and sharp corners; they are always stored in the same order as `points`.
 */
export interface BezierHandle {
  in: Coordinate | null
  out: Coordinate | null
}

export interface ChartPoint extends Coordinate {
  id: string
  label: string
  color: string
  size: number
  showLabel: boolean
  showCoords: boolean
  labelDx: number
  labelDy: number
}

export type ShapeKind =
  | 'segment'
  | 'line'
  | 'ray'
  | 'vector'
  | 'polygon'
  | 'triangle'
  | 'rectangle'
  | 'circle'
  | 'parallel'
  | 'perpendicular'
  | 'curve'
  | 'bezier'
  | 'text'

export interface ChartShape {
  id: string
  kind: ShapeKind
  label: string
  /** Segment/line/ray/vector: two points. Polygon/triangle/rectangle: the vertices. Circle: centre. Parallel/perpendicular: base line (2) then the point it passes through. Curve/bezier: the draggable control anchors. Text: the single anchor the label starts from. */
  points: Coordinate[]
  radius: number
  color: string
  width: number
  opacity: number
  dash: LineDash
  fill: boolean
  /** Bezier only: one entry per anchor (same order). Absent on every other kind and on legacy charts. */
  handles?: BezierHandle[]
  /** Bezier only: close the path back onto the first anchor. */
  closed?: boolean
  /** Text only: the label content (plain text, sanitised on decode). */
  text?: string
  /** Hidden elements keep their data but render nothing on the public page and are dimmed in the editor. */
  hidden?: boolean
}

export interface ChartFunction {
  id: string
  expression: string
  label: string
  color: string
  width: number
  opacity: number
  dash: LineDash
  visible: boolean
}

export interface ChartView {
  xMin: number
  xMax: number
  yMin: number
  yMax: number
}

export interface GridSettings {
  visible: boolean
  step: number
  opacity: number
  width: number
  color: string
}

export interface AxisSettings {
  colorX: string
  colorY: string
  width: number
  arrows: boolean
  names: boolean
  helperLines: boolean
  showTicks: boolean
  tickStep: number
  tickSize: number
  negativeTicks: boolean
  positiveTicks: boolean
}

export type FontFamily = 'sans' | 'serif' | 'mono'
export type OriginPosition = 'ne' | 'nw' | 'se' | 'sw'

export interface DisplaySettings {
  background: string
  showQuadrants: boolean
  showOrigin: boolean
  originPosition: OriginPosition
  showCursor: boolean
  showLegend: boolean
  fontSize: number
  fontFamily: FontFamily
  /** Width / height of the drawing surface. Equal units per axis are always preserved inside it. */
  aspect: number
}

export interface CartesianChartData {
  version: typeof CHART_VERSION
  view: ChartView
  grid: GridSettings
  axes: AxisSettings
  display: DisplaySettings
  points: ChartPoint[]
  shapes: ChartShape[]
  functions: ChartFunction[]
}

export const COLORS = ['#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#475569'] as const
const NAMED_COLORS = new Set([
  '#000000', '#ffffff', '#111827', '#1f2937', '#334155', '#475569', '#64748b', '#94a3b8', '#cbd5e1', '#e2e8f0',
  '#f8fafc', '#ef4444', '#dc2626', '#b91c1c', '#f97316', '#d97706', '#f59e0b', '#eab308', '#84cc16', '#22c55e',
  '#059669', '#10b981', '#14b8a6', '#0891b2', '#0ea5e9', '#2563eb', '#1d4ed8', '#6366f1', '#7c3aed', '#a855f7',
  '#d946ef', '#db2777', '#e11d48', '#0f172a', '#1e293b', '#f1f5f9', '#fef3c7', '#dbeafe', '#dcfce7', '#fce7f3',
])

/** Only CSS colours that cannot load a resource or execute anything. */
export function sanitizeColor(value: unknown, fallback = '#334155'): string {
  if (typeof value !== 'string') return fallback
  const color = value.trim().toLowerCase()
  if (color === AUTO_COLOR) return AUTO_COLOR
  if (NAMED_COLORS.has(color)) return color
  if (/^#[0-9a-f]{3}$/.test(color) || /^#[0-9a-f]{6}$/.test(color) || /^#[0-9a-f]{8}$/.test(color)) return color
  if (/^(?:rgb|rgba|hsl|hsla)\(\s*[\d.%\s,/-]+\)$/.test(color)) return color
  return fallback
}

/** Labels are always rendered as React text, but control characters and angle brackets are removed as defence in depth. */
export function sanitizeLabel(value: unknown, fallback = '', maxLength = 80): string {
  if (typeof value !== 'string' && typeof value !== 'number') return fallback
  const text = Array.from(String(value))
    .filter((character) => character >= ' ' && character !== '\u007f' && character !== '<' && character !== '>')
    .join('')
    .trim()
    .slice(0, maxLength)
  return text || fallback
}

export function finiteNumber(value: unknown, fallback: number, min = -1e6, max = 1e6): number {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function createId(prefix: string, existing: readonly { id: string }[] = []): string {
  let index = existing.length + 1
  let id = `${prefix}-${index}`
  while (existing.some((item) => item.id === id)) {
    index += 1
    id = `${prefix}-${index}`
  }
  return id
}

export function createEmptyChart(): CartesianChartData {
  return {
    version: CHART_VERSION,
    view: { xMin: -6, xMax: 6, yMin: -6, yMax: 6 },
    grid: { visible: true, step: 1, opacity: 0.28, width: 1, color: AUTO_COLOR },
    axes: {
      colorX: AUTO_COLOR,
      colorY: AUTO_COLOR,
      width: 1.6,
      arrows: true,
      names: true,
      helperLines: false,
      showTicks: true,
      tickStep: 1,
      tickSize: 12,
      negativeTicks: true,
      positiveTicks: true,
    },
    display: {
      background: AUTO_COLOR,
      showQuadrants: true,
      showOrigin: true,
      originPosition: 'sw',
      showCursor: true,
      showLegend: true,
      fontSize: 12,
      fontFamily: 'sans',
      aspect: 1.25,
    },
    points: [],
    shapes: [],
    functions: [],
  }
}

/** The sample required by the task: A(2,3), B(−3,2), C(−2,−4), D(4,−3) and the segment AB. */
export function createSampleChart(): CartesianChartData {
  const empty = createEmptyChart()
  return {
    ...empty,
    points: [
      { id: 'point-1', label: 'A', x: 2, y: 3, color: '#dc2626', size: 5, showLabel: true, showCoords: false, labelDx: 10, labelDy: -10 },
      { id: 'point-2', label: 'B', x: -3, y: 2, color: '#2563eb', size: 5, showLabel: true, showCoords: false, labelDx: 10, labelDy: -10 },
      { id: 'point-3', label: 'C', x: -2, y: -4, color: '#059669', size: 5, showLabel: true, showCoords: false, labelDx: 10, labelDy: 16 },
      { id: 'point-4', label: 'D', x: 4, y: -3, color: '#d97706', size: 5, showLabel: true, showCoords: false, labelDx: 10, labelDy: 16 },
    ],
    shapes: [
      {
        id: 'shape-1',
        kind: 'segment',
        label: 'پاره‌خط AB',
        points: [{ x: -3, y: 2 }, { x: 2, y: 3 }],
        radius: 2,
        color: '#7c3aed',
        width: 2.5,
        opacity: 1,
        dash: 'solid',
        fill: false,
      },
    ],
  }
}

export function defaultShape(kind: ShapeKind, existing: readonly ChartShape[] = []): ChartShape {
  const presets: Record<ShapeKind, Coordinate[]> = {
    segment: [{ x: -2, y: -1 }, { x: 3, y: 2 }],
    line: [{ x: -2, y: -1 }, { x: 2, y: 1 }],
    ray: [{ x: 0, y: 0 }, { x: 3, y: 2 }],
    vector: [{ x: 0, y: 0 }, { x: 3, y: 2 }],
    polygon: [{ x: -3, y: -1 }, { x: 0, y: 3 }, { x: 3, y: -1 }],
    triangle: [{ x: -3, y: -2 }, { x: 3, y: -2 }, { x: 0, y: 2 }],
    rectangle: [{ x: -3, y: -1 }, { x: 2, y: -1 }, { x: 2, y: 2 }, { x: -3, y: 2 }],
    circle: [{ x: 0, y: 0 }],
    parallel: [{ x: -3, y: -1 }, { x: 1, y: 1 }, { x: 0, y: -2 }],
    perpendicular: [{ x: -3, y: -1 }, { x: 1, y: 1 }, { x: 0, y: -2 }],
    curve: [{ x: -3, y: -1 }, { x: 0, y: 2 }, { x: 3, y: -1 }],
    bezier: [{ x: -3, y: -1 }, { x: 3, y: 1 }],
    text: [{ x: 0, y: 0 }],
  }
  const handlePresets: Partial<Record<ShapeKind, BezierHandle[]>> = {
    // An S-curve made of two anchors with absolute control handles.
    bezier: [
      { in: null, out: { x: -1, y: 3 } },
      { in: { x: 1, y: -3 }, out: null },
    ],
  }
  const labels: Record<ShapeKind, string> = {
    segment: 'پاره‌خط', line: 'خط', ray: 'نیم‌خط', vector: 'بردار', polygon: 'چندضلعی',
    triangle: 'مثلث', rectangle: 'مستطیل', circle: 'دایره', parallel: 'خط موازی', perpendicular: 'خط عمود',
    curve: 'منحنی', bezier: 'منحنی Bézier', text: 'برچسب',
  }
  const shape: ChartShape = {
    id: createId('shape', existing),
    kind,
    label: labels[kind],
    points: presets[kind].map((point) => ({ ...point })),
    radius: 2,
    color: COLORS[existing.length % COLORS.length],
    width: 2,
    opacity: 1,
    dash: 'solid',
    fill: kind === 'polygon' || kind === 'triangle' || kind === 'rectangle',
  }
  const presetHandles = handlePresets[kind]
  if (presetHandles) shape.handles = presetHandles.map((handle) => ({ in: handle.in ? { ...handle.in } : null, out: handle.out ? { ...handle.out } : null }))
  if (kind === 'text') shape.text = 'برچسب'
  return shape
}

export function defaultPoint(existing: readonly ChartPoint[] = [], at: Coordinate = { x: 0, y: 0 }): ChartPoint {
  const index = existing.length
  return {
    id: createId('point', existing),
    label: String.fromCharCode(65 + (index % 26)),
    x: at.x,
    y: at.y,
    color: COLORS[index % COLORS.length],
    size: 5,
    showLabel: true,
    showCoords: false,
    labelDx: 10,
    labelDy: -10,
  }
}

export function defaultFunction(existing: readonly ChartFunction[] = []): ChartFunction {
  const index = existing.length
  return {
    id: createId('function', existing),
    expression: index === 0 ? 'x^2 - 4' : index === 1 ? '1/x' : 'sin(x)',
    label: `f${index + 1}(x)`,
    color: COLORS[(index + 2) % COLORS.length],
    width: 2.2,
    opacity: 1,
    dash: 'solid',
    visible: true,
  }
}

const DUPLICATE_OFFSET = 0.5

function shiftedLabel(label: string): string {
  const base = label.trim()
  const suffix = ' (کپی)'
  return (base.length + suffix.length <= 60 ? base + suffix : (base.slice(0, 60 - suffix.length) + suffix)).trim()
}

export interface DuplicateResult {
  data: CartesianChartData
  newId: string
}

/**
 * «Duplicate» for every element kind: the copy is offset by half a unit so it never hides the original. Points,
 * shapes (including bezier anchors and handles) and functions are deep-copied; the new element is returned so the
 * caller can select it. Returns `null` when the id does not exist.
 */
export function duplicateChartElement(data: CartesianChartData, id: string): DuplicateResult | null {
  const point = data.points.find((item) => item.id === id)
  if (point) {
    const copy: ChartPoint = { ...point, id: createId('point', data.points), x: point.x + DUPLICATE_OFFSET, y: point.y + DUPLICATE_OFFSET }
    return { data: { ...data, points: [...data.points, copy] }, newId: copy.id }
  }
  const shape = data.shapes.find((item) => item.id === id)
  if (shape) {
    const copy: ChartShape = {
      ...shape,
      id: createId('shape', data.shapes),
      label: shiftedLabel(shape.label),
      points: shape.points.map((item) => ({ x: item.x + DUPLICATE_OFFSET, y: item.y + DUPLICATE_OFFSET })),
    }
    if (shape.handles) {
      copy.handles = shape.handles.map((handle) => ({
        in: handle.in ? { x: handle.in.x + DUPLICATE_OFFSET, y: handle.in.y + DUPLICATE_OFFSET } : null,
        out: handle.out ? { x: handle.out.x + DUPLICATE_OFFSET, y: handle.out.y + DUPLICATE_OFFSET } : null,
      }))
    }
    return { data: { ...data, shapes: [...data.shapes, copy] }, newId: copy.id }
  }
  const fn = data.functions.find((item) => item.id === id)
  if (fn) {
    const copy: ChartFunction = { ...fn, id: createId('function', data.functions), label: shiftedLabel(fn.label) }
    return { data: { ...data, functions: [...data.functions, copy] }, newId: copy.id }
  }
  return null
}

/**
 * The colour fields that follow the theme. A stored `'auto'` stays `'auto'`; the exact hex defaults written by the
 * pre-theme versions (`#ffffff` background, `#94a3b8` grid, `#1f2937` axes) also become `'auto'`, so existing charts
 * turn theme-aware without losing anything — anything else the user picked is kept verbatim.
 */
const LEGACY_THEME_DEFAULTS = {
  background: ['#ffffff'],
  grid: ['#94a3b8'],
  axis: ['#1f2937'],
} as const

function themeColor(value: unknown, fallback: string, legacy: readonly string[]): string {
  const sanitized = sanitizeColor(value, fallback)
  if (sanitized !== AUTO_COLOR && legacy.includes(sanitized)) return AUTO_COLOR
  return sanitized
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function normalizeView(value: unknown): ChartView {
  const raw = asRecord(value)
  const xMin = finiteNumber(raw.xMin, -6, -1e5, 1e5)
  let xMax = finiteNumber(raw.xMax, 6, -1e5, 1e5)
  const yMin = finiteNumber(raw.yMin, -6, -1e5, 1e5)
  let yMax = finiteNumber(raw.yMax, 6, -1e5, 1e5)
  if (xMax - xMin < 0.05) xMax = xMin + 1
  if (yMax - yMin < 0.05) yMax = yMin + 1
  return { xMin, xMax, yMin, yMax }
}

function normalizePoint(value: unknown, index: number): ChartPoint {
  const raw = asRecord(value)
  return {
    id: sanitizeLabel(raw.id, `point-${index + 1}`, 40),
    label: sanitizeLabel(raw.label, String.fromCharCode(65 + (index % 26)), 20),
    x: finiteNumber(raw.x, 0),
    y: finiteNumber(raw.y, 0),
    color: sanitizeColor(raw.color, COLORS[index % COLORS.length]),
    size: finiteNumber(raw.size, 5, 1, 24),
    showLabel: raw.showLabel !== false,
    showCoords: raw.showCoords === true,
    labelDx: finiteNumber(raw.labelDx, 10, -200, 200),
    labelDy: finiteNumber(raw.labelDy, -10, -200, 200),
  }
}

const SHAPE_KINDS: readonly ShapeKind[] = [
  'segment', 'line', 'ray', 'vector', 'polygon', 'triangle', 'rectangle', 'circle', 'parallel', 'perpendicular', 'curve', 'bezier', 'text',
]

function normalizeShape(value: unknown, index: number): ChartShape {
  const raw = asRecord(value)
  const kind = SHAPE_KINDS.includes(raw.kind as ShapeKind) ? (raw.kind as ShapeKind) : 'segment'
  const rawPoints = Array.isArray(raw.points) ? raw.points : []
  const minimum = kind === 'circle' || kind === 'text' ? 1 : kind === 'polygon' || kind === 'triangle' ? 3 : kind === 'rectangle' ? 4 : kind === 'parallel' || kind === 'perpendicular' ? 3 : 2
  const points = rawPoints.slice(0, 200).map((point) => {
    const item = asRecord(point)
    return { x: finiteNumber(item.x, 0), y: finiteNumber(item.y, 0) }
  })
  const shape = defaultShape(kind, Array.from({ length: index }, (_, item) => ({ id: `shape-${item + 1}` }) as ChartShape))
  while (points.length < minimum) points.push({ ...(shape.points[points.length] ?? { x: 0, y: 0 }) })
  const decoded: ChartShape = {
    id: sanitizeLabel(raw.id, `shape-${index + 1}`, 40),
    kind,
    label: sanitizeLabel(raw.label, shape.label, 60),
    points,
    radius: finiteNumber(raw.radius, 2, 0.05, 1000),
    color: sanitizeColor(raw.color, COLORS[index % COLORS.length]),
    width: finiteNumber(raw.width, 2, 0.25, 20),
    opacity: finiteNumber(raw.opacity, 1, 0.05, 1),
    dash: raw.dash === 'dashed' || raw.dash === 'dotted' ? raw.dash : 'solid',
    fill: raw.fill === true,
  }
  if (kind === 'bezier') {
    const rawHandles = Array.isArray(raw.handles) ? raw.handles : []
    decoded.handles = points.map((_, pointIndex) => {
      const entry = asRecord(rawHandles[pointIndex])
      const readSide = (value: unknown): Coordinate | null => {
        const side = asRecord(value)
        if (!('x' in side) || !('y' in side)) return null
        return { x: finiteNumber(side.x, 0), y: finiteNumber(side.y, 0) }
      }
      return { in: readSide(entry.in), out: readSide(entry.out) }
    })
    if (raw.closed === true) decoded.closed = true
  }
  if (kind === 'text') decoded.text = sanitizeLabel(raw.text, 'برچسب', 120)
  if (raw.hidden === true) decoded.hidden = true
  return decoded
}

function normalizeFunction(value: unknown, index: number): ChartFunction {
  const raw = asRecord(value)
  return {
    id: sanitizeLabel(raw.id, `function-${index + 1}`, 40),
    expression: sanitizeLabel(raw.expression, 'x', 240),
    label: sanitizeLabel(raw.label, `f${index + 1}(x)`, 40),
    color: sanitizeColor(raw.color, COLORS[(index + 2) % COLORS.length]),
    width: finiteNumber(raw.width, 2.2, 0.25, 20),
    opacity: finiteNumber(raw.opacity, 1, 0.05, 1),
    dash: raw.dash === 'dashed' || raw.dash === 'dotted' ? raw.dash : 'solid',
    visible: raw.visible !== false,
  }
}

/** Additive, defensive normalisation. Unknown keys are dropped, so saved JSON cannot smuggle HTML into a page. */
export function normalizeChartData(value: unknown): CartesianChartData {
  const raw = asRecord(value)
  const base = createEmptyChart()
  const grid = asRecord(raw.grid)
  const axes = asRecord(raw.axes)
  const display = asRecord(raw.display)
  const points = Array.isArray(raw.points) ? raw.points.slice(0, 200).map(normalizePoint) : []
  const shapes = Array.isArray(raw.shapes) ? raw.shapes.slice(0, 100).map(normalizeShape) : []
  const functions = Array.isArray(raw.functions) ? raw.functions.slice(0, 40).map(normalizeFunction) : []
  const seen = new Set<string>()
  for (const item of [...points, ...shapes, ...functions]) {
    if (seen.has(item.id)) item.id = `${item.id}-${seen.size + 1}`
    seen.add(item.id)
  }
  return {
    version: CHART_VERSION,
    view: normalizeView(raw.view),
    grid: {
      visible: grid.visible !== false,
      step: finiteNumber(grid.step, base.grid.step, 0.05, 100),
      opacity: finiteNumber(grid.opacity, base.grid.opacity, 0, 1),
      width: finiteNumber(grid.width, base.grid.width, 0.25, 8),
      color: themeColor(grid.color, base.grid.color, LEGACY_THEME_DEFAULTS.grid),
    },
    axes: {
      colorX: themeColor(axes.colorX, base.axes.colorX, LEGACY_THEME_DEFAULTS.axis),
      colorY: themeColor(axes.colorY, base.axes.colorY, LEGACY_THEME_DEFAULTS.axis),
      width: finiteNumber(axes.width, base.axes.width, 0.25, 12),
      arrows: axes.arrows !== false,
      names: axes.names !== false,
      helperLines: axes.helperLines === true,
      showTicks: axes.showTicks !== false,
      tickStep: finiteNumber(axes.tickStep, base.axes.tickStep, 0.05, 100),
      tickSize: finiteNumber(axes.tickSize, base.axes.tickSize, 6, 40),
      negativeTicks: axes.negativeTicks !== false,
      positiveTicks: axes.positiveTicks !== false,
    },
    display: {
      background: themeColor(display.background, base.display.background, LEGACY_THEME_DEFAULTS.background),
      showQuadrants: display.showQuadrants !== false,
      showOrigin: display.showOrigin !== false,
      originPosition: display.originPosition === 'ne' || display.originPosition === 'nw' || display.originPosition === 'se' || display.originPosition === 'sw'
        ? display.originPosition
        : base.display.originPosition,
      showCursor: display.showCursor !== false,
      showLegend: display.showLegend !== false,
      fontSize: finiteNumber(display.fontSize, base.display.fontSize, 8, 24),
      fontFamily: display.fontFamily === 'serif' || display.fontFamily === 'mono' ? display.fontFamily : 'sans',
      aspect: finiteNumber(display.aspect, base.display.aspect, 0.5, 3),
    },
    points,
    shapes,
    functions,
  }
}

/** Upgrades an older payload. Version 1 is current; a missing version is treated as the first draft format. */
export function migrateChartData(value: unknown): CartesianChartData {
  const raw = asRecord(value)
  const version = finiteNumber(raw.version, 0, 0, 1000)
  if (version > CHART_VERSION) return normalizeChartData(value)
  // Version 0 (pre-release) used `axisColor` and `showGrid`; keep its content and let normalisation add the rest.
  if (version < 1) {
    const display = asRecord(raw.display)
    const axes = asRecord(raw.axes)
    const migrated = {
      ...raw,
      grid: { ...asRecord(raw.grid), visible: raw.showGrid !== false && asRecord(raw.grid).visible !== false },
      axes: { ...axes, colorX: axes.colorX ?? raw.axisColor, colorY: axes.colorY ?? raw.axisColor },
      display: { ...display, background: display.background ?? '#ffffff' },
    }
    return normalizeChartData(migrated)
  }
  return normalizeChartData(value)
}

export function decodeChartData(source: string | unknown): CartesianChartData {
  if (typeof source !== 'string') return migrateChartData(source)
  const text = source.trim()
  if (!text) return createEmptyChart()
  try {
    return migrateChartData(JSON.parse(text))
  } catch {
    return createEmptyChart()
  }
}

/** Canonical, stable JSON for the fenced block (2-space indentation keeps diffs and review readable). */
export function encodeChartData(value: CartesianChartData): string {
  const data = normalizeChartData(value)
  return JSON.stringify(data, null, 2)
}

export function chartMarkdown(value: CartesianChartData): string {
  const body = encodeChartData(value)
  return `\`\`\`${CHART_LANGUAGE}\n${body}\n\`\`\``
}

/** The chart payload of a fenced block, or `null` when the block is not a chart. */
export function chartFromFence(language: string | undefined, value: string | undefined): CartesianChartData | null {
  if (!language || language.toLowerCase() !== CHART_LANGUAGE) return null
  if (!value?.trim()) return createEmptyChart()
  return decodeChartData(value)
}

export function fontStack(family: FontFamily): string {
  if (family === 'serif') return 'Georgia, "Times New Roman", serif'
  if (family === 'mono') return 'ui-monospace, SFMono-Regular, Menlo, monospace'
  return 'system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif'
}
