import { useCallback, useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { clsx } from 'clsx'
import {
  fontStack,
  type CartesianChartData,
  type ChartPoint,
  type ChartShape,
  type ChartView,
  type Coordinate,
} from './model'
import {
  computeLayout,
  derivedLineEndpoints,
  formatNumber,
  lineEndpoints,
  panView,
  readableNumberStep,
  roundCoordinate,
  shapeDashArray,
  ticksFor,
  toData,
  toSvg,
  zoomView,
  type PlotLayout,
} from './geometry'
import { compileExpression, sampleExpression } from './expression'

export type ChartTool = 'select' | 'pan' | 'point' | 'segment' | 'circle'

interface CartesianChartProps {
  data: CartesianChartData
  /** Only the editor passes interaction callbacks; the public page renders the exact same SVG without them. */
  editable?: boolean
  selectedId?: string | null
  tool?: ChartTool
  onSelect?: (id: string | null) => void
  onPointChange?: (id: string, x: number, y: number, phase: 'start' | 'move' | 'end') => void
  onViewChange?: (view: ChartView) => void
  onCanvasClick?: (point: Coordinate) => void
  className?: string
  /** A short description used by screen readers; the visual chart itself is hidden from the accessibility tree. */
  label?: string
}

interface DragPointState {
  id: string
  moved: boolean
}

interface PanState {
  pointerId: number
  clientX: number
  clientY: number
  view: ChartView
}

interface PinchState {
  pointerIds: [number, number]
  distance: number
  centre: Coordinate
  view: ChartView
}

export function CartesianChart({
  data,
  editable = false,
  selectedId = null,
  tool = 'select',
  onSelect,
  onPointChange,
  onViewChange,
  onCanvasClick,
  className,
  label,
}: CartesianChartProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(720)
  const [cursor, setCursor] = useState<Coordinate | null>(null)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const rawId = useId()
  const idPrefix = `chart-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const dragPoint = useRef<DragPointState | null>(null)
  const pan = useRef<PanState | null>(null)
  const pinch = useRef<PinchState | null>(null)
  const pointerPositions = useRef(new Map<number, { x: number; y: number }>())
  const lastView = useRef<ChartView>(data.view)
  const clickStart = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    lastView.current = data.view
  }, [data.view])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const measure = () => {
      const measured = host.clientWidth || host.getBoundingClientRect().width
      if (measured > 0) setWidth(Math.round(measured))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(host)
    return () => observer.disconnect()
  }, [])

  const effectiveWidth = Math.max(260, width)
  const height = Math.round(Math.min(620, Math.max(250, effectiveWidth / Math.max(0.5, data.display.aspect))))
  const layout = useMemo(() => computeLayout(data.view, effectiveWidth, height), [data.view, effectiveWidth, height])

  const pointerToData = useCallback(
    (event: { clientX: number; clientY: number }): Coordinate | null => {
      const svg = svgRef.current
      if (!svg) return null
      const rect = svg.getBoundingClientRect()
      if (!rect.width || !rect.height) return null
      const svgX = ((event.clientX - rect.left) / rect.width) * layout.width
      const svgY = ((event.clientY - rect.top) / rect.height) * layout.height
      return toData(layout, svgX, svgY)
    },
    [layout],
  )

  const changedView = (view: ChartView) => {
    if (!onViewChange) return
    const next = {
      xMin: roundCoordinate(view.xMin),
      xMax: roundCoordinate(view.xMax),
      yMin: roundCoordinate(view.yMin),
      yMax: roundCoordinate(view.yMax),
    }
    if (next.xMax - next.xMin < 0.2 || next.yMax - next.yMin < 0.2) return
    lastView.current = next
    onViewChange(next)
  }

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!editable) return
    pointerPositions.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    clickStart.current = { x: event.clientX, y: event.clientY }

    if (pointerPositions.current.size === 2) {
      const entries = Array.from(pointerPositions.current.entries())
      const [first, second] = entries
      const pointA = pointerToData({ clientX: first[1].x, clientY: first[1].y })
      const pointB = pointerToData({ clientX: second[1].x, clientY: second[1].y })
      if (pointA && pointB) {
        pinch.current = {
          pointerIds: [first[0], second[0]],
          distance: Math.max(1, Math.hypot(second[1].x - first[1].x, second[1].y - first[1].y)),
          centre: { x: (pointA.x + pointB.x) / 2, y: (pointA.y + pointB.y) / 2 },
          view: lastView.current,
        }
        dragPoint.current = null
        pan.current = null
        return
      }
    }

    // Panning: the pan tool, or the middle mouse button from any tool.
    const wantsPan = tool === 'pan' || event.button === 1
    if (wantsPan && !dragPoint.current) {
      event.preventDefault()
      pan.current = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, view: lastView.current }
      svgRef.current?.setPointerCapture(event.pointerId)
      onSelect?.(null)
    }
  }

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!editable) return
    if (pointerPositions.current.has(event.pointerId)) {
      pointerPositions.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    }
    const coordinates = pointerToData(event)
    if (coordinates) setCursor({ x: roundCoordinate(coordinates.x), y: roundCoordinate(coordinates.y) })

    if (pinch.current) {
      const [firstId, secondId] = pinch.current.pointerIds
      const first = pointerPositions.current.get(firstId)
      const second = pointerPositions.current.get(secondId)
      if (first && second) {
        const distance = Math.max(1, Math.hypot(second.x - first.x, second.y - first.y))
        const factor = pinch.current.distance / distance
        changedView(zoomView(pinch.current.view, factor, pinch.current.centre))
      }
      return
    }

    if (pan.current && pan.current.pointerId === event.pointerId) {
      const dx = (event.clientX - pan.current.clientX) / layout.scale
      const dy = (event.clientY - pan.current.clientY) / layout.scale
      changedView(panView(pan.current.view, -dx, dy))
      return
    }

    if (dragPoint.current && coordinates) {
      dragPoint.current.moved = true
      onPointChange?.(dragPoint.current.id, roundCoordinate(coordinates.x), roundCoordinate(coordinates.y), 'move')
    }
  }

  const finishPointer = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!editable) return
    pointerPositions.current.delete(event.pointerId)
    if (pinch.current && (event.pointerId === pinch.current.pointerIds[0] || event.pointerId === pinch.current.pointerIds[1])) {
      pinch.current = null
      return
    }
    if (dragPoint.current) {
      const coordinates = pointerToData(event)
      if (coordinates && dragPoint.current.moved) {
        onPointChange?.(dragPoint.current.id, roundCoordinate(coordinates.x), roundCoordinate(coordinates.y), 'end')
      }
      dragPoint.current = null
      return
    }
    if (pan.current && pan.current.pointerId === event.pointerId) {
      pan.current = null
      return
    }
    if (clickStart.current && tool !== 'select' && tool !== 'pan') {
      const moved = Math.hypot(event.clientX - clickStart.current.x, event.clientY - clickStart.current.y)
      const coordinates = pointerToData(event)
      if (moved < 8 && coordinates) {
        onSelect?.(null)
        onCanvasClick?.({ x: roundCoordinate(coordinates.x), y: roundCoordinate(coordinates.y) })
      }
    }
    clickStart.current = null
  }

  const beginPointDrag = (event: ReactPointerEvent<SVGCircleElement>, point: ChartPoint) => {
    if (!editable) return
    event.preventDefault()
    event.stopPropagation()
    pointerPositions.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    dragPoint.current = { id: point.id, moved: false }
    pan.current = null
    pinch.current = null
    svgRef.current?.setPointerCapture(event.pointerId)
    onSelect?.(point.id)
    onPointChange?.(point.id, point.x, point.y, 'start')
  }

  const beginElementSelect = (event: ReactPointerEvent<SVGElement>, id: string) => {
    if (!editable) return
    event.stopPropagation()
    onSelect?.(id)
  }

  const onWheel = (event: React.WheelEvent<SVGSVGElement>) => {
    if (!editable || !onViewChange) return
    event.preventDefault()
    const anchor = pointerToData(event)
    const factor = Math.exp(Math.min(120, Math.max(-120, event.deltaY)) * 0.0015)
    changedView(zoomView(lastView.current, factor, anchor ?? undefined))
  }

  const font = fontStack(data.display.fontFamily)
  const numberStepX = readableNumberStep(data.axes.tickStep, layout.scale, effectiveWidth < 440 ? 46 : 38)
  const xTicks = ticksFor(data.view.xMin, data.view.xMax, data.grid.step)
  const yTicks = ticksFor(data.view.yMin, data.view.yMax, data.grid.step)
  const xNumbers = ticksFor(data.view.xMin, data.view.xMax, numberStepX)
  const yNumbers = ticksFor(data.view.yMin, data.view.yMax, numberStepX)
  const originVisible = data.view.xMin <= 0 && data.view.xMax >= 0 && data.view.yMin <= 0 && data.view.yMax >= 0
  const xAxisVisible = data.view.yMin <= 0 && data.view.yMax >= 0
  const yAxisVisible = data.view.xMin <= 0 && data.view.xMax >= 0
  const xAxisY = layout.originY
  const yAxisX = layout.originX

  const visiblePoints = data.points.filter((point) => point.x >= data.view.xMin - 0.0001 && point.x <= data.view.xMax + 0.0001 && point.y >= data.view.yMin - 0.0001 && point.y <= data.view.yMax + 0.0001)
  const legendItems = data.functions.filter((item) => item.visible)
  const clipRect = { x: layout.clipX, y: layout.clipY, width: layout.clipWidth, height: layout.clipHeight }
  const chartLabel = label ?? `نمودار دستگاه مختصات؛ ${data.points.length} نقطه و ${data.functions.filter((item) => item.visible).length} تابع`

  return (
    <div
      ref={hostRef}
      dir="ltr"
      data-cartesian-chart="true"
      data-chart-version={data.version}
      className={clsx('relative w-full select-none overflow-hidden rounded-[var(--radius-md)] border border-[#d8dee9] bg-white', editable && 'touch-none', className)}
      style={{ backgroundColor: data.display.background }}
    >
      <svg
        ref={svgRef}
        role="img"
        aria-label={chartLabel}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        width="100%"
        height={layout.height}
        style={{ display: 'block', width: '100%', height: 'auto', touchAction: editable ? 'none' : 'auto', cursor: editable ? (tool === 'pan' ? 'grab' : tool === 'select' ? 'default' : 'crosshair') : 'default' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onPointerLeave={() => { if (!dragPoint.current && !pan.current) setCursor(null) }}
        onWheel={onWheel}
        data-editable={editable ? 'true' : 'false'}
      >
        <title>{chartLabel}</title>
        <defs>
          <clipPath id={`${idPrefix}-clip`}>
            <rect x={clipRect.x} y={clipRect.y} width={clipRect.width} height={clipRect.height} />
          </clipPath>
          <marker id={`${idPrefix}-arrow-x`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={data.axes.colorX} />
          </marker>
          <marker id={`${idPrefix}-arrow-y`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={data.axes.colorY} />
          </marker>
          {data.shapes.filter((shape) => shape.kind === 'vector').map((shape) => (
            <marker key={shape.id} id={`${idPrefix}-arrow-${shape.id.replace(/[^a-zA-Z0-9_-]/g, '')}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill={shape.color} />
            </marker>
          ))}
        </defs>

        <rect x="0" y="0" width={layout.width} height={layout.height} fill={data.display.background} />

        <g clipPath={`url(#${idPrefix}-clip)`} aria-hidden="true">
          {data.grid.visible && (
            <g data-grid="true" stroke={data.grid.color} strokeWidth={data.grid.width} opacity={data.grid.opacity} shapeRendering="crispEdges">
              {xTicks.map((value) => (
                <line key={`gx-${value}`} x1={layout.originX + value * layout.scale} y1={clipRect.y} x2={layout.originX + value * layout.scale} y2={clipRect.y + clipRect.height} />
              ))}
              {yTicks.map((value) => (
                <line key={`gy-${value}`} x1={clipRect.x} y1={layout.originY - value * layout.scale} x2={clipRect.x + clipRect.width} y2={layout.originY - value * layout.scale} />
              ))}
            </g>
          )}

          {data.axes.helperLines && (
            <g data-helper-lines="true" opacity="0.32" strokeDasharray="3 4" strokeWidth="1">
              {visiblePoints.map((point) => (
                <g key={`helper-${point.id}`} stroke={point.color}>
                  <line x1={layout.originX} y1={layout.originY - point.y * layout.scale} x2={layout.originX + point.x * layout.scale} y2={layout.originY - point.y * layout.scale} />
                  <line x1={layout.originX + point.x * layout.scale} y1={layout.originY - point.y * layout.scale} x2={layout.originX + point.x * layout.scale} y2={layout.originY} />
                </g>
              ))}
            </g>
          )}

          <ChartShapes
            data={data}
            layout={layout}
            idPrefix={idPrefix}
            selectedId={selectedId}
            hoveredId={hoveredId}
            onSelect={beginElementSelect}
            onHover={setHoveredId}
          />
          <ChartFunctions
            data={data}
            layout={layout}
            selectedId={selectedId}
            hoveredId={hoveredId}
            onSelect={beginElementSelect}
            onHover={setHoveredId}
          />

          {xAxisVisible && (
            <g data-axis="x" stroke={data.axes.colorX} strokeWidth={data.axes.width} strokeLinecap="round">
              <line
                x1={layout.originX + data.view.xMin * layout.scale}
                y1={xAxisY}
                x2={layout.originX + data.view.xMax * layout.scale}
                y2={xAxisY}
                markerEnd={data.axes.arrows && data.view.xMax > 0 ? `url(#${idPrefix}-arrow-x)` : undefined}
              />
            </g>
          )}
          {yAxisVisible && (
            <g data-axis="y" stroke={data.axes.colorY} strokeWidth={data.axes.width} strokeLinecap="round">
              <line
                x1={yAxisX}
                y1={layout.originY - data.view.yMin * layout.scale}
                x2={yAxisX}
                y2={layout.originY - data.view.yMax * layout.scale}
                markerEnd={data.axes.arrows && data.view.yMax > 0 ? `url(#${idPrefix}-arrow-y)` : undefined}
              />
            </g>
          )}
        </g>

        {data.display.showQuadrants && originVisible && xAxisVisible && yAxisVisible && (
          <g aria-hidden="true" fontFamily={font} fontSize={data.display.fontSize + 5} fill="#cbd5e1" fontWeight="700">
            <text x={clipRect.x + clipRect.width * 0.88} y={clipRect.y + 22} textAnchor="middle">I</text>
            <text x={clipRect.x + clipRect.width * 0.12} y={clipRect.y + 22} textAnchor="middle">II</text>
            <text x={clipRect.x + clipRect.width * 0.12} y={clipRect.y + clipRect.height - 10} textAnchor="middle">III</text>
            <text x={clipRect.x + clipRect.width * 0.88} y={clipRect.y + clipRect.height - 10} textAnchor="middle">IV</text>
          </g>
        )}

        {data.axes.showTicks && xAxisVisible && (
          <g fontFamily={font} fontSize={Math.max(8, data.axes.tickSize - (effectiveWidth < 440 ? 2 : 0))} fill="#475569" data-ticks="x">
            {xNumbers
              .filter((value) => (value < 0 ? data.axes.negativeTicks : value > 0 ? data.axes.positiveTicks : false))
              .map((value) => {
                const x = layout.originX + value * layout.scale
                return (
                  <g key={`tx-${value}`}>
                    <line x1={x} y1={xAxisY - 3} x2={x} y2={xAxisY + 3} stroke={data.axes.colorX} strokeWidth="1" />
                    <text x={x} y={xAxisY + (xAxisY > layout.height - 30 ? -7 : data.axes.tickSize + 4)} textAnchor="middle" data-tick-x={value}>
                      {formatNumber(value)}
                    </text>
                  </g>
                )
              })}
          </g>
        )}
        {data.axes.showTicks && yAxisVisible && (
          <g fontFamily={font} fontSize={Math.max(8, data.axes.tickSize - (effectiveWidth < 440 ? 2 : 0))} fill="#475569" data-ticks="y">
            {yNumbers
              .filter((value) => (value < 0 ? data.axes.negativeTicks : value > 0 ? data.axes.positiveTicks : false))
              .map((value) => {
                const y = layout.originY - value * layout.scale
                return (
                  <g key={`ty-${value}`}>
                    <line x1={yAxisX - 3} y1={y} x2={yAxisX + 3} y2={y} stroke={data.axes.colorY} strokeWidth="1" />
                    <text x={yAxisX - 7} y={y + 4} textAnchor="end" data-tick-y={value}>
                      {formatNumber(value)}
                    </text>
                  </g>
                )
              })}
          </g>
        )}

        {data.axes.names && (
          <g fontFamily={font} fontSize={data.axes.tickSize + 2} fontWeight="700" fill="#334155" aria-hidden="true">
            {xAxisVisible && data.view.xMax > 0 && (
              <text x={layout.originX + data.view.xMax * layout.scale - 10} y={xAxisY - 8} textAnchor="end">x</text>
            )}
            {yAxisVisible && data.view.yMax > 0 && (
              <text x={yAxisX + 8} y={layout.originY - data.view.yMax * layout.scale + 16} textAnchor="start">y</text>
            )}
          </g>
        )}

        {data.display.showOrigin && originVisible && (
          <g fontFamily={font} fontSize={data.axes.tickSize} fill="#334155" data-origin-label="true">
            <text
              x={layout.originX + (data.display.originPosition === 'nw' || data.display.originPosition === 'sw' ? -6 : 6)}
              y={layout.originY + (data.display.originPosition === 'ne' || data.display.originPosition === 'nw' ? -8 : 15)}
              textAnchor={data.display.originPosition === 'nw' || data.display.originPosition === 'sw' ? 'end' : 'start'}
            >
              O
            </text>
          </g>
        )}

        {visiblePoints.map((point) => {
          const position = toSvg(layout, point)
          const selected = selectedId === point.id
          const labelText = point.showCoords ? `${point.label} (${formatNumber(point.x)}, ${formatNumber(point.y)})` : point.label
          return (
            <g key={point.id} data-point-id={point.id} data-point-label={point.label} data-point-x={point.x} data-point-y={point.y}>
              {selected && <circle cx={position.x} cy={position.y} r={point.size + 5} fill="none" stroke={point.color} strokeWidth="1.5" strokeDasharray="3 3" />}
              <circle
                cx={position.x}
                cy={position.y}
                r={Math.max(2, point.size)}
                fill={point.color}
                stroke="#ffffff"
                strokeWidth="1.5"
                style={{ cursor: editable ? 'grab' : 'default' }}
              />
              <circle
                cx={position.x}
                cy={position.y}
                r={Math.max(16, point.size + 10)}
                fill="transparent"
                aria-label={`نقطه ${point.label}: (${formatNumber(point.x)}, ${formatNumber(point.y)})`}
                role={editable ? 'button' : undefined}
                tabIndex={editable ? 0 : undefined}
                style={{ cursor: editable ? 'grab' : 'default' }}
                onPointerDown={(event) => beginPointDrag(event, point)}
                onKeyDown={(event) => {
                  if (!editable) return
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelect?.(point.id)
                  }
                }}
              />
              {point.showLabel && (
                <text
                  x={position.x + point.labelDx}
                  y={position.y + point.labelDy}
                  fontFamily={font}
                  fontSize={data.display.fontSize}
                  fontWeight="700"
                  fill={point.color}
                  textAnchor={point.labelDx < 0 ? 'end' : 'start'}
                  aria-hidden="true"
                  data-point-label-text="true"
                >
                  {labelText}
                </text>
              )}
            </g>
          )
        })}

        {data.display.showLegend && legendItems.length > 0 && (
          <g data-legend="true" fontFamily={font} fontSize={Math.max(9, data.display.fontSize - 1)}>
            <rect
              x={layout.clipX + 8}
              y={layout.clipY + 8}
              width={Math.min(effectiveWidth - 60, Math.max(112, ...legendItems.map((item) => item.label.length * 7 + 44)))}
              height={legendItems.slice(0, 7).length * 18 + 10}
              rx="6"
              fill="#ffffff"
              fillOpacity="0.86"
              stroke="#e2e8f0"
            />
            {legendItems.slice(0, 7).map((item, index) => (
              <g key={item.id} transform={`translate(${layout.clipX + 16}, ${layout.clipY + 22 + index * 18})`} data-function-id={item.id}>
                <line x1="0" y1="-4" x2="18" y2="-4" stroke={item.color} strokeWidth={item.width} strokeDasharray={shapeDashArray(item.dash, item.width)} />
                <text x="24" y="0" fill="#334155">{item.label}</text>
              </g>
            ))}
          </g>
        )}
      </svg>

      {editable && data.display.showCursor && cursor && (
        <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-white/90 px-2 py-1 font-mono text-[11px] text-slate-700 shadow-sm" dir="ltr" data-cursor-readout="true">
          ({formatNumber(cursor.x)}, {formatNumber(cursor.y)})
        </div>
      )}
    </div>
  )
}

function ChartShapes({
  data,
  layout,
  idPrefix,
  selectedId,
  hoveredId,
  onSelect,
  onHover,
}: {
  data: CartesianChartData
  layout: PlotLayout
  idPrefix: string
  selectedId: string | null
  hoveredId: string | null
  onSelect: (event: ReactPointerEvent<SVGElement>, id: string) => void
  onHover: (id: string | null) => void
}) {
  return (
    <g data-shapes="true">
      {data.shapes.map((shape) => {
        const selected = selectedId === shape.id
        const hovered = hoveredId === shape.id
        const dash = shapeDashArray(shape.dash, shape.width)
        const opacity = hovered ? Math.min(1, shape.opacity + 0.2) : shape.opacity
        const common = {
          stroke: shape.color,
          strokeWidth: hovered ? shape.width + 1 : shape.width,
          opacity,
          strokeDasharray: dash,
          fill: 'none',
          style: { cursor: 'pointer' },
          onPointerDown: (event: ReactPointerEvent<SVGElement>) => onSelect(event, shape.id),
          onPointerEnter: () => onHover(shape.id),
          onPointerLeave: () => onHover(null),
        }
        return (
          <g key={shape.id} data-shape-id={shape.id} data-shape-kind={shape.kind} aria-label={shape.label}>
            {selected && <ShapeSelection shape={shape} layout={layout} />}
            {shape.kind === 'circle' && shape.points[0] ? (
              <>
                <circle
                  cx={layout.originX + shape.points[0].x * layout.scale}
                  cy={layout.originY - shape.points[0].y * layout.scale}
                  r={shape.radius * layout.scale}
                  {...common}
                  fill={shape.fill ? shape.color : 'none'}
                  fillOpacity={shape.fill ? 0.12 : 0}
                />
                <circle
                  cx={layout.originX + shape.points[0].x * layout.scale}
                  cy={layout.originY - shape.points[0].y * layout.scale}
                  r={shape.radius * layout.scale}
                  fill="transparent"
                  stroke="transparent"
                  strokeWidth={Math.max(14, shape.width + 10)}
                  style={{ cursor: 'pointer' }}
                  onPointerDown={(event) => onSelect(event, shape.id)}
                />
              </>
            ) : shape.kind === 'polygon' || shape.kind === 'triangle' || shape.kind === 'rectangle' ? (
              <polygon
                points={shape.points.map((point) => `${layout.originX + point.x * layout.scale},${layout.originY - point.y * layout.scale}`).join(' ')}
                {...common}
                fill={shape.fill ? shape.color : 'none'}
                fillOpacity={shape.fill ? 0.12 : 0}
              />
            ) : (
              <ShapeLine shape={shape} layout={layout} common={common} markerPrefix={idPrefix} />
            )}
          </g>
        )
      })}
    </g>
  )
}

function ShapeSelection({ shape, layout }: { shape: ChartShape; layout: PlotLayout }) {
  if (shape.kind === 'circle' && shape.points[0]) {
    return (
      <circle
        cx={layout.originX + shape.points[0].x * layout.scale}
        cy={layout.originY - shape.points[0].y * layout.scale}
        r={shape.radius * layout.scale + 4}
        fill="none"
        stroke={shape.color}
        strokeDasharray="3 3"
        strokeWidth="1"
      />
    )
  }
  return (
    <polygon
      points={shape.points.map((point) => `${layout.originX + point.x * layout.scale},${layout.originY - point.y * layout.scale}`).join(' ')}
      fill="none"
      stroke={shape.color}
      strokeDasharray="3 3"
      strokeWidth="1"
      opacity="0.7"
    />
  )
}

function ShapeLine({
  shape,
  layout,
  common,
  markerPrefix,
}: {
  shape: ChartShape
  layout: PlotLayout
  common: Record<string, unknown>
  markerPrefix: string
}) {
  const endpoints = shape.kind === 'parallel' || shape.kind === 'perpendicular'
    ? derivedLineEndpoints(shape, {
        xMin: (layout.clipX - layout.originX) / layout.scale,
        xMax: (layout.clipX + layout.clipWidth - layout.originX) / layout.scale,
        yMin: (layout.originY - layout.clipY - layout.clipHeight) / layout.scale,
        yMax: (layout.originY - layout.clipY) / layout.scale,
      })
    : lineEndpoints(shape, {
        xMin: (layout.clipX - layout.originX) / layout.scale,
        xMax: (layout.clipX + layout.clipWidth - layout.originX) / layout.scale,
        yMin: (layout.originY - layout.clipY - layout.clipHeight) / layout.scale,
        yMax: (layout.originY - layout.clipY) / layout.scale,
      })
  if (!endpoints) return null
  const from = toSvg(layout, endpoints.from)
  const to = toSvg(layout, endpoints.to)
  const marker = shape.kind === 'vector' ? `url(#${markerPrefix}-arrow-${shape.id.replace(/[^a-zA-Z0-9_-]/g, '')})` : undefined
  return (
    <>
      <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} markerEnd={marker} {...common} />
      <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="transparent" strokeWidth={Math.max(14, shape.width + 10)} style={{ cursor: 'pointer' }} onPointerDown={(event) => (common.onPointerDown as (event: ReactPointerEvent<SVGElement>) => void)(event)} />
    </>
  )
}

function ChartFunctions({
  data,
  layout,
  selectedId,
  hoveredId,
  onSelect,
  onHover,
}: {
  data: CartesianChartData
  layout: PlotLayout
  selectedId: string | null
  hoveredId: string | null
  onSelect: (event: ReactPointerEvent<SVGElement>, id: string) => void
  onHover: (id: string | null) => void
}) {
  return (
    <g data-functions="true">
      {data.functions.filter((item) => item.visible).map((item) => {
        const compiled = compileExpression(item.expression)
        if (!compiled.ok) return null
        const sampled = sampleExpression(compiled, data.view, Math.max(500, Math.round(layout.clipWidth * 1.5)))
        const selected = selectedId === item.id
        const hovered = hoveredId === item.id
        return (
          <g key={item.id} data-function-id={item.id} aria-label={item.label}>
            {sampled.segments.map((segment, index) => {
              const path = segment.points.map((point, pointIndex) => {
                const position = toSvg(layout, point)
                return `${pointIndex === 0 ? 'M' : 'L'} ${position.x.toFixed(2)} ${position.y.toFixed(2)}`
              }).join(' ')
              return (
                <g key={`${item.id}-${index}`}>
                  <path
                    d={path}
                    fill="none"
                    stroke={item.color}
                    strokeWidth={hovered ? item.width + 1 : item.width}
                    strokeDasharray={shapeDashArray(item.dash, item.width)}
                    opacity={item.opacity}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                    style={{ cursor: 'pointer' }}
                    onPointerDown={(event) => onSelect(event, item.id)}
                    onPointerEnter={() => onHover(item.id)}
                    onPointerLeave={() => onHover(null)}
                  />
                  <path d={path} fill="none" stroke="transparent" strokeWidth="14" style={{ cursor: 'pointer' }} onPointerDown={(event) => onSelect(event, item.id)} />
                </g>
              )
            })}
            {selected && sampled.segments[0]?.points[0] && (
              <text
                x={toSvg(layout, sampled.segments[0].points[0]).x + 6}
                y={toSvg(layout, sampled.segments[0].points[0]).y - 8}
                fontFamily={fontStack(data.display.fontFamily)}
                fontSize={data.display.fontSize}
                fill={item.color}
              >
                {item.label}
              </text>
            )}
          </g>
        )
      })}
    </g>
  )
}

/** A non-interactive description of a chart's elements, used by the editor's element list. */
