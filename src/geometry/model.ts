/**
 * The saved data model of a geometric figure.
 *
 * A figure is stored as one fenced code block in the article's Markdown:
 *
 * ```geometry
 * { "version": 1, … }
 * ```
 *
 * The payload is plain, structured JSON — no HTML, no script and no raster image. The editor and the public page
 * both decode it with `decodeFigureData`, so a figure looks the same in both places and legacy or hand-edited JSON
 * can never inject markup. New fields are additive; `migrateFigureData` upgrades older versions.
 */

export const GEOMETRY_VERSION = 1 as const
export const GEOMETRY_LANGUAGE = 'geometry'
/** Sentinel for «follow the site theme». Resolved at render time (dark ink on light theme, light ink on dark). */
export const AUTO_COLOR = 'auto' as const

export type LineDash = 'solid' | 'dashed' | 'dotted'
export type ArrowStyle = 'none' | 'end' | 'both'

/** The viewBox every figure is drawn into. Elements and base shapes store coordinates in this space; the article shows the SVG scaled (never re-rasterised). */
export const FIGURE_VB_WIDTH = 240
export const FIGURE_VB_HEIGHT = 170
/** Displayed width of the figure in an article, in CSS pixels. */
export const MIN_FIGURE_WIDTH = 140
export const MAX_FIGURE_WIDTH = 640
export const DEFAULT_FIGURE_WIDTH = 300

export type BaseShapeKind =
  // 2D
  | 'square'
  | 'rectangle'
  | 'triangle-equilateral'
  | 'triangle-isosceles'
  | 'triangle-right'
  | 'triangle-scalene'
  | 'parallelogram'
  | 'rhombus'
  | 'trapezoid'
  | 'circle'
  | 'semicircle'
  | 'polygon'
  // 3D
  | 'cube'
  | 'cuboid'
  | 'sphere'
  | 'cylinder'
  | 'cone'
  | 'prism'
  | 'pyramid'
  // Constructions / open canvas
  | 'blank'
  | 'angle'

export interface BaseShape {
  kind: BaseShapeKind
  /** Outline colour. `auto` follows the site theme. */
  stroke: string
  /** Fill colour, or `none` for an unfilled outline. */
  fill: string
  strokeWidth: number
  /** Regular polygon only: number of sides (3–12). */
  sides: number
}

export type MarkKind = 'rightAngle' | 'angleArc' | 'tick' | 'parallel' | 'perpendicular' | 'arrow' | 'point'

interface ElementBase {
  id: string
}
export interface TextElement extends ElementBase {
  type: 'text'
  x: number
  y: number
  text: string
  size: number
  color: string
  rotation: number
}
export interface LineElement extends ElementBase {
  type: 'line'
  x1: number
  y1: number
  x2: number
  y2: number
  color: string
  strokeWidth: number
  dash: LineDash
  arrow: ArrowStyle
}
export interface MeasureElement extends ElementBase {
  type: 'measure'
  x1: number
  y1: number
  x2: number
  y2: number
  /** Free text — a number («۵»), a unit («cm»), variables («x», «x+2») … whatever the author typed. */
  label: string
  color: string
  size: number
}
export interface MarkElement extends ElementBase {
  type: 'mark'
  mark: MarkKind
  x: number
  y: number
  rotation: number
  size: number
  color: string
}
export type GeometryElement = TextElement | LineElement | MeasureElement | MarkElement

export interface GeometryFigureData {
  version: number
  /** Displayed width in CSS pixels; height follows the viewBox aspect ratio. */
  width: number
  base: BaseShape
  elements: GeometryElement[]
}

// ───────────────────────────── defaults & sanitisation

let elementCounter = 0
export function newElementId(prefix = 'el'): string {
  elementCounter += 1
  return `${prefix}-${Date.now().toString(36)}-${elementCounter}-${Math.random().toString(36).slice(2, 6)}`
}

const clamp = (value: unknown, min: number, max: number, fallback: number): number => {
  const number = typeof value === 'string' ? Number(value) : (value as number)
  if (typeof number !== 'number' || !Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/
/** Anything that is not a hex colour becomes `auto` (ink follows the theme); `none` is kept so shapes can stay unfilled. */
export function sanitizeColor(value: unknown, fallback: string = AUTO_COLOR): string {
  if (typeof value !== 'string') return fallback
  const text = value.trim()
  if (text === 'none') return 'none'
  if (text === AUTO_COLOR) return AUTO_COLOR
  return HEX.test(text) ? text : fallback
}
export function sanitizeFill(value: unknown, fallback: string = 'none'): string {
  if (typeof value !== 'string') return fallback
  const text = value.trim()
  if (text === 'none' || text === AUTO_COLOR) return text
  return HEX.test(text) ? text : fallback
}
const sanitizeDash = (value: unknown): LineDash =>
  value === 'dashed' || value === 'dotted' ? value : 'solid'
const sanitizeArrow = (value: unknown): ArrowStyle =>
  value === 'end' || value === 'both' ? value : 'none'
const sanitizeMark = (value: unknown): MarkKind => {
  switch (value) {
    case 'rightAngle':
    case 'angleArc':
    case 'tick':
    case 'parallel':
    case 'perpendicular':
    case 'arrow':
    case 'point':
      return value
    default:
      return 'point'
  }
}
const sanitizeText = (value: unknown, max = 120, fallback = ''): string =>
  typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max) : fallback

const BASE_KINDS: readonly BaseShapeKind[] = [
  'square', 'rectangle', 'triangle-equilateral', 'triangle-isosceles', 'triangle-right', 'triangle-scalene',
  'parallelogram', 'rhombus', 'trapezoid', 'circle', 'semicircle', 'polygon',
  'cube', 'cuboid', 'sphere', 'cylinder', 'cone', 'prism', 'pyramid',
  'blank', 'angle',
]
const sanitizeBaseKind = (value: unknown): BaseShapeKind =>
  BASE_KINDS.includes(value as BaseShapeKind) ? (value as BaseShapeKind) : 'square'

function normalizeElement(value: unknown): GeometryElement | null {
  const record = asRecord(value)
  const id = typeof record.id === 'string' && record.id.trim() ? record.id.slice(0, 48) : newElementId()
  switch (record.type) {
    case 'text':
      return {
        id,
        type: 'text',
        x: clamp(record.x, -2000, 4000, FIGURE_VB_WIDTH / 2),
        y: clamp(record.y, -2000, 4000, FIGURE_VB_HEIGHT / 2),
        text: sanitizeText(record.text, 120, 'x'),
        size: clamp(record.size, 8, 64, 18),
        color: sanitizeColor(record.color),
        rotation: clamp(record.rotation, 0, 360, 0),
      }
    case 'line':
      return {
        id,
        type: 'line',
        x1: clamp(record.x1, -2000, 4000, 60),
        y1: clamp(record.y1, -2000, 4000, 85),
        x2: clamp(record.x2, -2000, 4000, 180),
        y2: clamp(record.y2, -2000, 4000, 85),
        color: sanitizeColor(record.color),
        strokeWidth: clamp(record.strokeWidth, 1, 12, 2),
        dash: sanitizeDash(record.dash),
        arrow: sanitizeArrow(record.arrow),
      }
    case 'measure':
      return {
        id,
        type: 'measure',
        x1: clamp(record.x1, -2000, 4000, 60),
        y1: clamp(record.y1, -2000, 4000, 85),
        x2: clamp(record.x2, -2000, 4000, 180),
        y2: clamp(record.y2, -2000, 4000, 85),
        label: sanitizeText(record.label, 60, 'x'),
        color: sanitizeColor(record.color),
        size: clamp(record.size, 8, 36, 14),
      }
    case 'mark':
      return {
        id,
        type: 'mark',
        mark: sanitizeMark(record.mark),
        x: clamp(record.x, -2000, 4000, FIGURE_VB_WIDTH / 2),
        y: clamp(record.y, -2000, 4000, FIGURE_VB_HEIGHT / 2),
        rotation: clamp(record.rotation, 0, 360, 0),
        size: clamp(record.size, 6, 64, 20),
        color: sanitizeColor(record.color),
      }
    default:
      return null
  }
}

export function normalizeFigureData(value: unknown): GeometryFigureData {
  const raw = asRecord(value)
  const base = asRecord(raw.base)
  const elements = Array.isArray(raw.elements)
    ? raw.elements.map(normalizeElement).filter((item): item is GeometryElement => item !== null)
    : []
  // Duplicate ids would break selection and undo; give the later ones fresh ids.
  const seen = new Set<string>()
  for (const element of elements) {
    if (seen.has(element.id)) element.id = newElementId('dup')
    seen.add(element.id)
  }
  return {
    version: GEOMETRY_VERSION,
    width: clamp(raw.width, MIN_FIGURE_WIDTH, MAX_FIGURE_WIDTH, DEFAULT_FIGURE_WIDTH),
    base: {
      kind: sanitizeBaseKind(base.kind),
      stroke: sanitizeColor(base.stroke, AUTO_COLOR),
      fill: sanitizeFill(base.fill, 'none'),
      strokeWidth: clamp(base.strokeWidth, 1, 8, 2),
      sides: Math.round(clamp(base.sides, 3, 12, 6)),
    },
    elements: elements.slice(0, 250),
  }
}

export function createGeometryFigure(kind: BaseShapeKind = 'square'): GeometryFigureData {
  return normalizeFigureData({
    version: GEOMETRY_VERSION,
    width: DEFAULT_FIGURE_WIDTH,
    base: { kind, stroke: AUTO_COLOR, fill: 'none', strokeWidth: 2, sides: 6 },
    elements: [],
  })
}

export function migrateFigureData(value: unknown): GeometryFigureData {
  const raw = asRecord(value)
  // Version 1 is the first release; future migrations branch off `raw.version` here.
  return normalizeFigureData(raw)
}

export function decodeFigureData(source: string | unknown): GeometryFigureData {
  if (typeof source !== 'string') return migrateFigureData(source)
  const text = source.trim()
  if (!text) return createGeometryFigure()
  try {
    return migrateFigureData(JSON.parse(text))
  } catch {
    return createGeometryFigure()
  }
}

/** Canonical, stable JSON for the fenced block (2-space indentation keeps diffs and review readable). */
export function encodeFigureData(value: GeometryFigureData): string {
  return JSON.stringify(normalizeFigureData(value), null, 2)
}

export function geometryFigureMarkdown(value: GeometryFigureData): string {
  return `\`\`\`${GEOMETRY_LANGUAGE}\n${encodeFigureData(value)}\n\`\`\``
}

/** The figure payload of a fenced block, or `null` when the block is not a figure. */
export function figureFromFence(language: string | undefined, value: string | undefined): GeometryFigureData | null {
  if (!language || language.toLowerCase() !== GEOMETRY_LANGUAGE) return null
  if (!value?.trim()) return createGeometryFigure()
  return decodeFigureData(value)
}
