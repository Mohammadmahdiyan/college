/**
 * The base drawing of every shape kind: the outline itself, without any overlay
 * (texts, lines, marks…). Pure SVG in the fixed viewBox — vector all the way, so the
 * figure stays sharp at any zoom level in the article.
 */
import type { BaseShape } from './model'
import { FIGURE_VB_WIDTH, FIGURE_VB_HEIGHT } from './model'

export interface BaseShapeProps {
  base: BaseShape
  /** Resolved outline colour (theme `auto` already resolved by the caller). */
  ink: string
  /** Resolved fill colour; `'none'` keeps an unfilled outline. */
  fill: string
}

const HIDDEN_DASH = '5 4'

function regularPolygonPoints(cx: number, cy: number, radius: number, sides: number): string {
  const points: string[] = []
  for (let index = 0; index < sides; index += 1) {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / sides
    points.push(`${(cx + radius * Math.cos(angle)).toFixed(2)},${(cy + radius * Math.sin(angle)).toFixed(2)}`)
  }
  return points.join(' ')
}

export function BaseShapeSvg({ base, ink, fill }: BaseShapeProps) {
  const stroke = ink
  const strokeWidth = base.strokeWidth
  const common = {
    stroke,
    strokeWidth,
    strokeLinejoin: 'round' as const,
    strokeLinecap: 'round' as const,
  }
  const filled = (extra: string | null = fill) => ({ ...common, fill: extra ?? 'none' })
  const hidden = {
    ...common,
    fill: 'none' as const,
    strokeDasharray: HIDDEN_DASH,
    strokeWidth: Math.max(1, strokeWidth * 0.7),
    opacity: 0.85,
  }

  switch (base.kind) {
    case 'blank':
      return null
    case 'angle':
      return (
        <g {...common} fill="none">
          <line x1={55} y1={135} x2={205} y2={135} />
          <line x1={55} y1={135} x2={182} y2={42} />
        </g>
      )
    case 'square':
      return <rect x={55} y={20} width={130} height={130} {...filled()} />
    case 'rectangle':
      return <rect x={28} y={38} width={184} height={96} {...filled()} />
    case 'triangle-equilateral':
      return <polygon points="120,20 45,150 195,150" {...filled()} />
    case 'triangle-isosceles':
      return <polygon points="120,16 52,152 188,152" {...filled()} />
    case 'triangle-right':
      return <polygon points="58,18 58,152 198,152" {...filled()} />
    case 'triangle-scalene':
      return <polygon points="52,150 92,18 208,150" {...filled()} />
    case 'parallelogram':
      return <polygon points="78,28 212,28 172,142 38,142" {...filled()} />
    case 'rhombus':
      return <polygon points="120,16 206,85 120,154 34,85" {...filled()} />
    case 'trapezoid':
      return <polygon points="72,30 168,30 214,142 26,142" {...filled()} />
    case 'circle':
      return <circle cx={FIGURE_VB_WIDTH / 2} cy={FIGURE_VB_HEIGHT / 2} r={62} {...filled()} />
    case 'semicircle':
      return <path d="M 45 128 A 75 75 0 0 1 195 128 Z" {...filled()} />
    case 'polygon': {
      const sides = Math.round(base.sides)
      return <polygon points={regularPolygonPoints(120, 85, 64, Math.min(12, Math.max(3, sides)))} {...filled()} />
    }
    // ── 3D (textbook projection: front face solid, hidden edges dashed)
    case 'cube':
      return (
        <g>
          <rect x={48} y={52} width={92} height={92} {...filled()} />
          <line x1={48} y1={52} x2={92} y2={18} {...common} />
          <line x1={140} y1={52} x2={184} y2={18} {...common} />
          <line x1={140} y1={144} x2={184} y2={110} {...common} />
          <line x1={92} y1={18} x2={184} y2={18} {...common} />
          <line x1={184} y1={18} x2={184} y2={110} {...common} />
          <path d="M 92 110 L 48 144 M 92 110 L 92 18 M 92 110 L 184 110" {...hidden} />
        </g>
      )
    case 'cuboid':
      return (
        <g>
          <rect x={36} y={58} width={120} height={84} {...filled()} />
          <line x1={36} y1={58} x2={82} y2={24} {...common} />
          <line x1={156} y1={58} x2={202} y2={24} {...common} />
          <line x1={156} y1={142} x2={202} y2={108} {...common} />
          <line x1={82} y1={24} x2={202} y2={24} {...common} />
          <line x1={202} y1={24} x2={202} y2={108} {...common} />
          <path d="M 82 108 L 36 142 M 82 108 L 82 24 M 82 108 L 202 108" {...hidden} />
        </g>
      )
    case 'sphere':
      return (
        <g>
          <circle cx={120} cy={85} r={60} {...filled()} />
          <path d="M 60 85 A 60 17 0 0 0 180 85" {...common} fill="none" />
          <path d="M 60 85 A 60 17 0 0 1 180 85" {...hidden} />
        </g>
      )
    case 'cylinder':
      return (
        <g>
          {fill !== 'none' && <path d="M 64 38 L 64 132 A 56 15 0 0 0 176 132 L 176 38 Z" fill={fill} stroke="none" />}
          <ellipse cx={120} cy={38} rx={56} ry={15} {...(fill !== 'none' ? { ...common, fill } : { ...common, fill: 'none' })} />
          <line x1={64} y1={38} x2={64} y2={132} {...common} />
          <line x1={176} y1={38} x2={176} y2={132} {...common} />
          <path d="M 64 132 A 56 15 0 0 0 176 132" {...common} fill="none" />
          <path d="M 64 132 A 56 15 0 0 1 176 132" {...hidden} />
        </g>
      )
    case 'cone':
      return (
        <g>
          {fill !== 'none' && <path d="M 120 12 L 58 140 A 62 15 0 0 0 182 140 Z" fill={fill} stroke="none" />}
          <line x1={120} y1={12} x2={58} y2={140} {...common} />
          <line x1={120} y1={12} x2={182} y2={140} {...common} />
          <path d="M 58 140 A 62 15 0 0 0 182 140" {...common} fill="none" />
          <path d="M 58 140 A 62 15 0 0 1 182 140" {...hidden} />
          <line x1={120} y1={12} x2={120} y2={140} {...hidden} strokeWidth={Math.max(1, strokeWidth * 0.5)} />
        </g>
      )
    case 'prism':
      return (
        <g>
          <polygon points="58,142 108,32 158,142" {...filled()} />
          <line x1={58} y1={142} x2={110} y2={114} {...common} />
          <line x1={108} y1={32} x2={160} y2={4} {...common} />
          <line x1={158} y1={142} x2={210} y2={114} {...common} />
          <line x1={110} y1={114} x2={160} y2={4} {...common} />
          <line x1={160} y1={4} x2={210} y2={114} {...common} />
          <line x1={110} y1={114} x2={210} y2={114} {...hidden} />
        </g>
      )
    case 'pyramid':
      return (
        <g>
          {fill !== 'none' && <path d="M 120 14 L 42 140 L 198 140 Z" fill={fill} stroke="none" />}
          <line x1={42} y1={140} x2={198} y2={140} {...common} />
          <line x1={42} y1={140} x2={82} y2={98} {...common} />
          <line x1={198} y1={140} x2={158} y2={98} {...common} />
          <line x1={120} y1={14} x2={42} y2={140} {...common} />
          <line x1={120} y1={14} x2={198} y2={140} {...common} />
          <line x1={120} y1={14} x2={158} y2={98} {...common} />
          <path d="M 82 98 L 158 98 M 120 14 L 82 98" {...hidden} />
        </g>
      )
    default:
      return null
  }
}
