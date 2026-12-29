/**
 * Shared, pure rendering for figures: the base shape plus every overlay element.
 * Used by the public page, the editor preview and the visual editor canvas (the editor
 * wraps the same pieces in hit areas of its own).
 */
import type { GeometryElement, GeometryFigureData, LineElement, LineDash, MarkKind } from './model'
import { FIGURE_VB_WIDTH, FIGURE_VB_HEIGHT, AUTO_COLOR } from './model'
import { BaseShapeSvg } from './baseShapes'
import { useEffectiveDark } from '../cartesian/theme'

export interface FigureColors {
  ink: string
  /** Resolved `auto` fill: a soft neutral tint that works on both themes. */
  fillAuto: string
  /** Background painted behind measurement labels so they stay readable on lines. */
  halo: string
}

export function useFigureColors(): FigureColors {
  const dark = useEffectiveDark()
  return {
    ink: dark ? '#e8eaed' : '#111827',
    fillAuto: dark ? '#2f3644' : '#e9edf3',
    halo: dark ? '#1c1c1c' : '#ffffff',
  }
}

const resolve = (value: string, auto: string): string => (value === AUTO_COLOR ? auto : value)

export const dashArray = (dash: LineDash): string | undefined =>
  dash === 'dashed' ? '8 6' : dash === 'dotted' ? '0.2 7' : undefined

/** A manual arrowhead (no marker defs, so figures never clash over ids on one page). */
function ArrowHead({ x, y, angle, color, size = 7 }: { x: number; y: number; angle: number; color: string; size?: number }) {
  const tipX = x
  const tipY = y
  const backAngle = angle + Math.PI
  const spread = Math.PI / 7
  const leftX = tipX + size * Math.cos(backAngle - spread)
  const leftY = tipY + size * Math.sin(backAngle - spread)
  const rightX = tipX + size * Math.cos(backAngle + spread)
  const rightY = tipY + size * Math.sin(backAngle + spread)
  return <polygon points={`${tipX},${tipY} ${leftX},${leftY} ${rightX},${rightY}`} fill={color} stroke="none" />
}

function LineSvg({ el, colors }: { el: LineElement; colors: FigureColors }) {
  const color = resolve(el.color, colors.ink)
  const dash = dashArray(el.dash)
  const linecap = el.dash === 'dotted' ? 'round' : 'round'
  const angle = Math.atan2(el.y2 - el.y1, el.x2 - el.x1)
  const arrowSize = 5 + el.strokeWidth * 1.6
  return (
    <g>
      <line
        x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2}
        stroke={color}
        strokeWidth={el.strokeWidth}
        strokeDasharray={dash}
        strokeLinecap={linecap}
        fill="none"
      />
      {(el.arrow === 'end' || el.arrow === 'both') && <ArrowHead x={el.x2} y={el.y2} angle={angle} color={color} size={arrowSize} />}
      {el.arrow === 'both' && <ArrowHead x={el.x1} y={el.y1} angle={angle + Math.PI} color={color} size={arrowSize} />}
    </g>
  )
}

function MeasureSvg({ el, colors }: { el: Extract<GeometryElement, { type: 'measure' }>; colors: FigureColors }) {
  const color = resolve(el.color, colors.ink)
  const angle = Math.atan2(el.y2 - el.y1, el.x2 - el.x1)
  const midX = (el.x1 + el.x2) / 2
  const midY = (el.y1 + el.y2) / 2
  const tick = 5
  const nx = -Math.sin(angle)
  const ny = Math.cos(angle)
  const label = el.label || 'x'
  const estimatedWidth = Math.max(14, label.length * el.size * 0.62 + 8)
  return (
    <g>
      <line x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2} stroke={color} strokeWidth={1.4} fill="none" />
      <line x1={el.x1 - nx * tick} y1={el.y1 - ny * tick} x2={el.x1 + nx * tick} y2={el.y1 + ny * tick} stroke={color} strokeWidth={1.4} />
      <line x1={el.x2 - nx * tick} y1={el.y2 - ny * tick} x2={el.x2 + nx * tick} y2={el.y2 + ny * tick} stroke={color} strokeWidth={1.4} />
      <rect x={midX - estimatedWidth / 2} y={midY - el.size * 0.72} width={estimatedWidth} height={el.size * 1.44} rx={3} fill={colors.halo} opacity={0.92} stroke="none" />
      <text x={midX} y={midY} textAnchor="middle" dominantBaseline="central" fontSize={el.size} fill={color} fontStyle="italic" stroke="none">
        {label}
      </text>
    </g>
  )
}

function TextSvg({ el, colors }: { el: Extract<GeometryElement, { type: 'text' }>; colors: FigureColors }) {
  const color = resolve(el.color, colors.ink)
  return (
    <text
      x={el.x} y={el.y}
      textAnchor="middle" dominantBaseline="central"
      fontSize={el.size} fill={color} stroke="none"
      transform={el.rotation ? `rotate(${el.rotation} ${el.x} ${el.y})` : undefined}
    >
      {el.text || 'x'}
    </text>
  )
}

const MARK_LABEL: Record<MarkKind, string> = {
  rightAngle: 'زاویهٔ قائمه',
  angleArc: 'کمان زاویه',
  tick: 'علامت مساوی',
  parallel: 'علامت موازی',
  perpendicular: 'علامت عمود',
  arrow: 'پیکان',
  point: 'نقطه',
}
export { MARK_LABEL }

function MarkSvg({ el, colors }: { el: Extract<GeometryElement, { type: 'mark' }>; colors: FigureColors }) {
  const color = resolve(el.color, colors.ink)
  const s = el.size
  const common = {
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none' as const,
  }
  const transform = `translate(${el.x} ${el.y}) rotate(${el.rotation})`
  switch (el.mark) {
    case 'rightAngle':
      return (
        <g transform={transform}>
          <path d={`M ${-s * 0.65} ${s * 0.65} L ${-s * 0.65} ${-s * 0.65} L ${s * 0.65} ${-s * 0.65}`} {...common} />
        </g>
      )
    case 'angleArc': {
      const endX = s * Math.cos((Math.PI * 55) / 180)
      const endY = -s * Math.sin((Math.PI * 55) / 180)
      return (
        <g transform={transform}>
          <path d={`M ${s} 0 A ${s} ${s} 0 0 0 ${endX.toFixed(2)} ${endY.toFixed(2)}`} {...common} />
        </g>
      )
    }
    case 'tick':
      return (
        <g transform={transform}>
          <line x1={-s * 0.5} y1={0} x2={s * 0.5} y2={0} {...common} strokeWidth={2.6} />
        </g>
      )
    case 'parallel':
      return (
        <g transform={transform}>
          <polyline points={`${-s * 0.32},${-s * 0.7} ${s * 0.28},0 ${-s * 0.32},${s * 0.7}`} {...common} />
          <polyline points={`${-s * 0.75},${-s * 0.7} ${-s * 0.15},0 ${-s * 0.75},${s * 0.7}`} {...common} />
        </g>
      )
    case 'perpendicular':
      return (
        <g transform={transform}>
          <path d={`M 0 ${-s * 0.6} V ${s * 0.25} M ${-s * 0.45} ${s * 0.25} H ${s * 0.45}`} {...common} />
        </g>
      )
    case 'arrow':
      return (
        <g transform={transform}>
          <line x1={-s * 0.75} y1={0} x2={s * 0.6} y2={0} {...common} />
          <ArrowHead x={s * 0.75} y={0} angle={0} color={color} size={Math.max(6, s * 0.42)} />
        </g>
      )
    case 'point':
      return <circle cx={el.x} cy={el.y} r={Math.max(2.5, s * 0.22)} fill={color} stroke="none" />
    default:
      return null
  }
}

/** One element, in the figure's own coordinate space. */
export function ElementSvg({ element, colors }: { element: GeometryElement; colors: FigureColors }) {
  switch (element.type) {
    case 'text':
      return <TextSvg el={element} colors={colors} />
    case 'line':
      return <LineSvg el={element} colors={colors} />
    case 'measure':
      return <MeasureSvg el={element} colors={colors} />
    case 'mark':
      return <MarkSvg el={element} colors={colors} />
    default:
      return null
  }
}

/** The complete, non-interactive figure (public page, editor preview, picker thumbnails).
 *  Pass `decorative` when the SVG only repeats an adjacent label (e.g. inside a labelled button):
 *  it is then hidden from assistive technology instead of duplicating the button's name. */
export function FigureSvg({ data, className, decorative }: { data: GeometryFigureData; className?: string; decorative?: boolean }) {
  const colors = useFigureColors()
  const ink = resolve(data.base.stroke, colors.ink)
  const fill = data.base.fill === 'none' ? 'none' : resolve(data.base.fill, colors.fillAuto)
  return (
    <svg
      viewBox={`0 0 ${FIGURE_VB_WIDTH} ${FIGURE_VB_HEIGHT}`}
      width={data.width}
      className={className}
      {...(decorative
        ? { 'aria-hidden': true as const, focusable: 'false' as const }
        : { role: 'img' as const, 'aria-label': 'شکل هندسی' })}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <BaseShapeSvg base={data.base} ink={ink} fill={fill} />
      {data.elements.map((element) => (
        <ElementSvg key={element.id} element={element} colors={colors} />
      ))}
    </svg>
  )
}
