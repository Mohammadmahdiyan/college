import { useId } from 'react'
import { InlineMathText } from '../math/InlineMathText'

/**
 * `::numberline{...}` — a precise, responsive number-line figure for math lessons.
 *
 * ```md
 * ::numberline{min="-5" max="5" marks="0:مبدأ" span="0..1" spanLabel="یک واحد" caption="اجزای محور اعداد"}
 * ```
 *
 * Geometry is computed here (equal unit spacing guaranteed by code, not by hand),
 * colors come from the site theme tokens, and the SVG scales with its container.
 * Marks take Latin numbers (`marks="0.5:۰٫۵,-2"`, label after `:` optional);
 * `span="a..b"` draws a distance bracket, `move="a>b"` a movement arrow,
 * `highlight`/`approx` list values to emphasize or to guide with a dashed line.
 */

interface NumberLineFigureProps {
  min?: string
  max?: string
  /** Minor ticks per unit (2 or 4), drawn unlabelled between the integer ticks. */
  sub?: string
  /** Dots on the axis: `value[:label]` pairs separated by commas; the label defaults to the Persian numeral. */
  marks?: string
  /** Values drawn as larger green dots. */
  highlight?: string
  /** Values getting a dashed vertical guide (approximate positions like √2). */
  approx?: string
  /** Distance bracket above the axis: `a..b`. */
  span?: string
  spanLabel?: string
  /** Movement arrow above the axis: `from>to`. */
  move?: string
  moveLabel?: string
  positiveLabel?: string
  negativeLabel?: string
  caption?: string
}

const WIDTH = 720
const PAD_X = 56
const hasArabicScript = (text: string) => /[\u0600-\u06FF]/.test(text)

function parseNumber(raw: string | undefined, fallback: number): number {
  const parsed = Number.parseFloat(String(raw ?? ''))
  return Number.isFinite(parsed) ? parsed : fallback
}

function parseValueList(raw?: string): number[] {
  if (!raw) return []
  return raw
    .split(',')
    .map((part) => Number.parseFloat(part.trim()))
    .filter((value) => Number.isFinite(value))
}

interface LineMark {
  value: number
  label?: string
}

function parseMarks(raw?: string): LineMark[] {
  if (!raw) return []
  return raw.split(',').flatMap((part) => {
    const pieces = part.split(':')
    const value = Number.parseFloat(pieces[0]?.trim() ?? '')
    if (!Number.isFinite(value)) return []
    const label = pieces.slice(1).join(':').trim()
    return [{ value, label: label || undefined }]
  })
}

function parsePair(raw: string | undefined, separator: string): [number, number] | null {
  if (!raw) return null
  const parts = raw.split(separator).map((part) => Number.parseFloat(part.trim()))
  return parts.length === 2 && parts.every((part) => Number.isFinite(part)) ? [parts[0], parts[1]] : null
}

function faNumber(value: number): string {
  return value.toLocaleString('fa-IR')
}

export function NumberLineFigure(props: NumberLineFigureProps) {
  const arrowId = `numberline-arrow-${useId().replace(/:/g, '')}`
  const min = parseNumber(props.min, -5)
  const max = parseNumber(props.max, 5)
  if (!(max > min)) return null

  const ticks: number[] = []
  for (let tick = Math.ceil(min); tick <= Math.floor(max); tick += 1) ticks.push(tick)
  if (ticks.length === 0 || ticks.length > 61) return null

  const subRaw = Math.floor(parseNumber(props.sub, 0))
  const sub = subRaw === 2 || subRaw === 4 ? subRaw : 0
  const span = parsePair(props.span, '..')
  const move = parsePair(props.move, '>')
  const marks = parseMarks(props.marks).filter((mark) => mark.value >= min && mark.value <= max)
  const highlights = new Set(parseValueList(props.highlight).filter((v) => v >= min && v <= max))
  const approxValues = parseValueList(props.approx).filter((v) => v >= min && v <= max)

  const hasTop = Boolean(span || move)
  const axisY = hasTop ? 98 : 58
  const height = axisY + 58
  const unit = (WIDTH - PAD_X * 2) / (max - min)
  const x = (value: number) => PAD_X + (value - min) * unit

  const minorTicks: number[] = []
  if (sub > 0) {
    for (let t = ticks[0]; t < ticks[ticks.length - 1]; t += 1) {
      for (let k = 1; k < sub; k += 1) minorTicks.push(t + k / sub)
    }
  }

  const labelStyle = (text: string) => (hasArabicScript(text) ? ({ direction: 'rtl' } as const) : undefined)

  const spanY = axisY - 46
  const moveLabelY = axisY - 70

  return (
    <figure data-numberline="" className="not-prose my-4 w-full">
      <svg
        viewBox={`0 0 ${WIDTH} ${height}`}
        className="block h-auto w-full"
        role="img"
        aria-label={props.caption ?? 'محور اعداد'}
        style={{ color: 'var(--text)', direction: 'ltr' }}
      >
        <title>{props.caption ?? 'محور اعداد'}</title>
        <defs>
          <marker
            id={arrowId}
            markerWidth="8"
            markerHeight="8"
            refX="6"
            refY="3"
            orient="auto"
            markerUnits="strokeWidth"
          >
            <path d="M0,0 L7,3 L0,6 Z" fill="var(--brand)" />
          </marker>
        </defs>

        {/* axis with arrowheads at both ends: it continues in both directions */}
        <line
          x1={PAD_X - 22}
          x2={WIDTH - PAD_X + 22}
          y1={axisY}
          y2={axisY}
          stroke="var(--text-secondary)"
          strokeWidth={2}
        />
        <polygon
          points={`${PAD_X - 34},${axisY} ${PAD_X - 20},${axisY - 6} ${PAD_X - 20},${axisY + 6}`}
          fill="var(--text-secondary)"
        />
        <polygon
          points={`${WIDTH - PAD_X + 34},${axisY} ${WIDTH - PAD_X + 20},${axisY - 6} ${WIDTH - PAD_X + 20},${axisY + 6}`}
          fill="var(--text-secondary)"
        />

        {props.negativeLabel && (
          <text
            x={PAD_X - 30}
            y={axisY - 14}
            textAnchor="start"
            fontSize={15}
            fontWeight={600}
            fill="var(--text-secondary)"
            style={labelStyle(props.negativeLabel)}
          >
            {props.negativeLabel}
          </text>
        )}
        {props.positiveLabel && (
          <text
            x={WIDTH - PAD_X + 30}
            y={axisY - 14}
            textAnchor="end"
            fontSize={15}
            fontWeight={600}
            fill="var(--text-secondary)"
            style={labelStyle(props.positiveLabel)}
          >
            {props.positiveLabel}
          </text>
        )}

        {/* minor ticks */}
        {minorTicks.map((value) => (
          <line
            key={`minor-${value}`}
            x1={x(value)}
            x2={x(value)}
            y1={axisY - 4}
            y2={axisY + 4}
            stroke="var(--border-strong)"
            strokeWidth={1.5}
          />
        ))}

        {/* integer ticks + labels */}
        {ticks.map((tick) => {
          const isZero = tick === 0
          return (
            <g key={tick}>
              <line
                x1={x(tick)}
                x2={x(tick)}
                y1={axisY - (isZero ? 9 : 6)}
                y2={axisY + (isZero ? 11 : 6)}
                stroke="var(--text)"
                strokeWidth={isZero ? 2.4 : 1.8}
              />
              <text
                x={x(tick)}
                y={axisY + 28}
                textAnchor="middle"
                fontSize={15}
                fontWeight={isZero ? 700 : 400}
                fill="var(--text)"
              >
                {faNumber(tick)}
              </text>
            </g>
          )
        })}

        {/* approximate-position guides */}
        {approxValues.map((value) => (
          <line
            key={`approx-${value}`}
            x1={x(value)}
            x2={x(value)}
            y1={axisY - 36}
            y2={axisY + 2}
            stroke="var(--text-secondary)"
            strokeWidth={1.6}
            strokeDasharray="4 4"
          />
        ))}

        {/* distance bracket */}
        {span && (
          <g>
            <line x1={x(span[0])} x2={x(span[1])} y1={spanY} y2={spanY} stroke="var(--brand)" strokeWidth={2.5} />
            <line
              x1={x(span[0])}
              x2={x(span[0])}
              y1={spanY - 5}
              y2={spanY + 5}
              stroke="var(--brand)"
              strokeWidth={2.5}
            />
            <line
              x1={x(span[1])}
              x2={x(span[1])}
              y1={spanY - 5}
              y2={spanY + 5}
              stroke="var(--brand)"
              strokeWidth={2.5}
            />
            {[span[0], span[1]].map((value) => (
              <circle key={`span-dot-${value}`} cx={x(value)} cy={axisY} r={5.5} fill="var(--brand)" />
            ))}
            {props.spanLabel && (
              <text
                x={(x(span[0]) + x(span[1])) / 2}
                y={spanY - 10}
                textAnchor="middle"
                fontSize={16}
                fontWeight={700}
                fill="var(--brand)"
                style={labelStyle(props.spanLabel)}
              >
                {props.spanLabel}
              </text>
            )}
          </g>
        )}

        {/* movement arrow */}
        {move && (
          <g>
            <path
              d={`M ${x(move[0])} ${axisY - 14} Q ${(x(move[0]) + x(move[1])) / 2} ${axisY - 62} ${x(move[1])} ${axisY - 14}`}
              fill="none"
              stroke="var(--success)"
              strokeWidth={2.5}
              markerEnd={`url(#${arrowId})`}
            />
            <circle cx={x(move[0])} cy={axisY} r={5.5} fill="var(--success)" />
            <circle cx={x(move[1])} cy={axisY} r={5.5} fill="var(--success)" />
            {props.moveLabel && (
              <text
                x={(x(move[0]) + x(move[1])) / 2}
                y={moveLabelY}
                textAnchor="middle"
                fontSize={16}
                fontWeight={700}
                fill="var(--success)"
                style={labelStyle(props.moveLabel)}
              >
                {props.moveLabel}
              </text>
            )}
          </g>
        )}

        {/* marked values */}
        {marks.map((mark) => {
          const highlighted = highlights.has(mark.value)
          return (
            <g key={`mark-${mark.value}`}>
              <circle
                cx={x(mark.value)}
                cy={axisY}
                r={highlighted ? 7.5 : 5.5}
                fill={highlighted ? 'var(--success)' : 'var(--info)'}
                stroke="var(--surface)"
                strokeWidth={1.5}
              />
              <text
                x={x(mark.value)}
                y={axisY - 15}
                textAnchor="middle"
                fontSize={16}
                fontWeight={700}
                fill={highlighted ? 'var(--success)' : 'var(--info)'}
                style={labelStyle(mark.label ?? faNumber(mark.value))}
              >
                {mark.label ?? faNumber(mark.value)}
              </text>
            </g>
          )
        })}
      </svg>
      {props.caption && (
        <figcaption className="mt-1 text-center text-sm text-[var(--text-secondary)]">
          <InlineMathText text={props.caption} />
        </figcaption>
      )}
    </figure>
  )
}
