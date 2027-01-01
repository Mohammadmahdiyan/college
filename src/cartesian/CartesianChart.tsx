import { useCallback, useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type CSSProperties } from 'react'
import { clsx } from 'clsx'
import {
  fontStack,
  type BezierHandle,
  type CartesianChartData,
  type ChartPoint,
  type ChartShape,
  type ChartView,
  type Coordinate,
  type ShapeKind,
} from './model'
import {
  bezierPath,
  computeLayout,
  derivedLineEndpoints,
  formatNumber,
  lineEndpoints,
  panView,
  readableNumberStep,
  roundCoordinate,
  shapeDashArray,
  simplifyStroke,
  smoothCurvePath,
  snapPointToGrid,
  ticksFor,
  toData,
  toSvg,
  zoomView,
  snapStep,
  type PlotLayout,
  type SnapSettings,
} from './geometry'
import { compileExpression, sampleExpression } from './expression'
import { darkChartTheme, lightChartTheme, resolveChartColor, useEffectiveDark } from './theme'

export type ChartTool =
  | 'select'
  | 'pan'
  | 'point'
  | 'line'
  | 'segment'
  | 'ray'
  | 'rectangle'
  | 'circle'
  | 'polygon'
  | 'pen'
  | 'freehand'
  | 'text'
  | 'erase'

/** A completed drawing emitted by the canvas; the editor turns it into a shape (undoable). */
export interface NewShapeDraft {
  kind: ShapeKind
  points: Coordinate[]
  radius?: number
  handles?: BezierHandle[]
  closed?: boolean
  text?: string
}

/** An incremental edit of an existing shape (drag). `phase` mirrors `onPointChange`: remember at start, then move/end. */
export interface ShapeUpdate {
  points?: Coordinate[]
  handles?: BezierHandle[]
  radius?: number
}

type DraftState =
  | { type: 'lineLike'; shapeKind: 'line' | 'segment' | 'ray'; anchor: Coordinate; current: Coordinate }
  | { type: 'rectCircle'; shapeKind: 'rectangle' | 'circle'; anchor: Coordinate; current: Coordinate }
  | { type: 'polygon'; vertices: Coordinate[]; current: Coordinate }
  | { type: 'pen'; anchors: Coordinate[]; handles: BezierHandle[]; current: Coordinate; draggingAnchor: number | null }
  | { type: 'freehand'; samples: Coordinate[] }

interface CartesianChartProps {
  data: CartesianChartData
  /** Only the editor passes interaction callbacks; the public page renders the exact same SVG without them. */
  editable?: boolean
  selectedId?: string | null
  tool?: ChartTool
  onSelect?: (id: string | null) => void
  onPointChange?: (id: string, x: number, y: number, phase: 'start' | 'move' | 'end') => void
  onShapeUpdate?: (id: string, update: ShapeUpdate, phase: 'start' | 'move' | 'end') => void
  onDrawComplete?: (draft: NewShapeDraft) => void
  onViewChange?: (view: ChartView) => void
  onCanvasClick?: (point: Coordinate) => void
  className?: string
  /** A short description used by screen readers; the visual chart itself is hidden from the accessibility tree. */
  label?: string
  /** Snap-to-grid behaviour while drawing or dragging; `null`/undefined disables it. Never affects the saved data. */
  snap?: SnapSettings | null
  /** Editor hook: delete an element (already recorded in the editor's undo history). */
  onDeleteElement?: (id: string) => void
  /** Editor hook: ask for clearing every drawn element (the editor shows the confirmation). */
  onClearAll?: () => void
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
  onShapeUpdate,
  onDrawComplete,
  onViewChange,
  onCanvasClick,
  className,
  label,
  snap = null,
  onDeleteElement,
  onClearAll,
}: CartesianChartProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(720)
  const [cursor, setCursor] = useState<Coordinate | null>(null)
  const [cursorSnapped, setCursorSnapped] = useState(false)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; elementId: string | null } | null>(null)
  const dark = useEffectiveDark()
  const theme = dark ? darkChartTheme : lightChartTheme
  const rawId = useId()
  const idPrefix = `chart-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const dragPoint = useRef<DragPointState | null>(null)
  const pan = useRef<PanState | null>(null)
  const pinch = useRef<PinchState | null>(null)
  const pointerPositions = useRef(new Map<number, { x: number; y: number }>())
  const lastView = useRef<ChartView>(data.view)
  const clickStart = useRef<{ x: number; y: number } | null>(null)
  const [draft, setDraft] = useState<DraftState | null>(null)
  const dragShape = useRef<{ id: string; anchor: Coordinate; points: Coordinate[]; handles?: BezierHandle[]; moved: boolean } | null>(null)
  const dragAnchor = useRef<{ id: string; index: number } | null>(null)
  const dragHandle = useRef<{ id: string; index: number; side: 'in' | 'out' } | null>(null)
  const dragRadius = useRef<{ id: string } | null>(null)
  const dragData = useRef<{ points: Coordinate[]; handles?: BezierHandle[] } | null>(null)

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

  const applySnap = useCallback(
    (point: Coordinate) => (snap ? snapPointToGrid(point, layout.scale, snap) : { point, snapped: false }),
    [snap, layout.scale],
  )

  /** Clicking into the canvas must let keyboard shortcuts (Delete, Ctrl+Z) work, even if focus was inside an input. */
  const focusCanvas = useCallback(() => {
    hostRef.current?.focus({ preventScroll: true })
  }, [])

  const openContextMenu = useCallback(
    (event: { clientX: number; clientY: number; preventDefault: () => void; stopPropagation: () => void }, elementId: string | null) => {
      if (!editable) return
      event.preventDefault()
      event.stopPropagation()
      const host = hostRef.current
      if (!host) return
      const rect = host.getBoundingClientRect()
      const MENU_WIDTH = 210
      const MENU_HEIGHT = elementId ? 110 : 150
      setContextMenu({
        x: Math.max(4, Math.min(event.clientX - rect.left, Math.max(4, rect.width - MENU_WIDTH - 4))),
        y: Math.max(4, Math.min(event.clientY - rect.top, Math.max(4, rect.height - MENU_HEIGHT - 4))),
        elementId,
      })
      if (elementId) onSelect?.(elementId)
    },
    [editable, onSelect],
  )

  // Escape closes the context menu without reaching the surrounding dialog.
  useEffect(() => {
    if (!contextMenu) return undefined
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setContextMenu(null)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [contextMenu])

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

  /** Snap a delta (used when translating whole shapes — snaps the translation, not every anchor independently). */
  const snapDelta = useCallback(
    (delta: Coordinate): Coordinate => {
      if (!snap?.enabled) return delta
      return { x: snapStep(delta.x, snap.step), y: snapStep(delta.y, snap.step) }
    },
    [snap],
  )

  const translatePoints = (points: readonly Coordinate[], delta: Coordinate): Coordinate[] =>
    points.map((point) => ({ x: roundCoordinate(point.x + delta.x), y: roundCoordinate(point.y + delta.y) }))

  const translateHandles = (handles: BezierHandle[] | undefined, delta: Coordinate): BezierHandle[] | undefined =>
    handles?.map((handle) => ({
      in: handle.in ? { x: roundCoordinate(handle.in.x + delta.x), y: roundCoordinate(handle.in.y + delta.y) } : null,
      out: handle.out ? { x: roundCoordinate(handle.out.x + delta.x), y: roundCoordinate(handle.out.y + delta.y) } : null,
    }))

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!editable) return
    if (event.button === 2) return // the right button is reserved for the context menu
    focusCanvas()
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
        dragShape.current = null
        return
      }
    }

    const coordinates = pointerToData(event)
    const snapped = coordinates ? applySnap(coordinates).point : null

    // Drawing tools that sample continuously start on pointer-down.
    if (snapped && tool === 'freehand') {
      event.preventDefault()
      setDraft({ type: 'freehand', samples: [{ x: roundCoordinate(snapped.x), y: roundCoordinate(snapped.y) }] })
      svgRef.current?.setPointerCapture(event.pointerId)
      return
    }
    if (snapped && (tool === 'rectangle' || tool === 'circle')) {
      event.preventDefault()
      const anchor = { x: roundCoordinate(snapped.x), y: roundCoordinate(snapped.y) }
      setDraft({ type: 'rectCircle', shapeKind: tool, anchor, current: anchor })
      svgRef.current?.setPointerCapture(event.pointerId)
      return
    }
    if (snapped && tool === 'pen') {
      event.preventDefault()
      const anchor = { x: roundCoordinate(snapped.x), y: roundCoordinate(snapped.y) }
      const base = draft?.type === 'pen' ? draft : null
      // Clicking the first anchor with at least two placed closes the path.
      if (base && base.anchors.length >= 2) {
        const first = base.anchors[0]
        if (Math.hypot(anchor.x - first.x, anchor.y - first.y) * layout.scale <= 10) {
          onDrawComplete?.({ kind: 'bezier', points: base.anchors, handles: base.handles, closed: true })
          setDraft(null)
          return
        }
      }
      // Double-click guard: a duplicate of the last anchor means the draft is being finished, not extended.
      if (base && base.anchors.length > 0) {
        const lastAnchor = base.anchors[base.anchors.length - 1]
        if (Math.hypot(anchor.x - lastAnchor.x, anchor.y - lastAnchor.y) * layout.scale < 2) {
          svgRef.current?.setPointerCapture(event.pointerId)
          return
        }
      }
      setDraft(base
        ? { ...base, anchors: [...base.anchors, anchor], handles: [...base.handles, { in: null, out: null }], current: anchor, draggingAnchor: base.anchors.length }
        : { type: 'pen', anchors: [anchor], handles: [{ in: null, out: null }], current: anchor, draggingAnchor: 0 })
      svgRef.current?.setPointerCapture(event.pointerId)
      return
    }

    // Panning: the pan tool, the select tool on an empty canvas (one-finger pan on touch), or the middle button.
    const wantsPan = tool === 'pan' || tool === 'select' || event.button === 1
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
    const snapped = coordinates ? applySnap(coordinates) : null
    if (snapped) {
      setCursor({ x: roundCoordinate(snapped.point.x), y: roundCoordinate(snapped.point.y) })
      setCursorSnapped(snapped.snapped)
    } else {
      setCursor(null)
      setCursorSnapped(false)
    }
    const snapPt = snapped?.point ?? null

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

    // Dragging a whole shape (selected, select tool)
    if (dragShape.current && coordinates) {
      const anchor = dragShape.current.anchor
      const rawDelta = { x: coordinates.x - anchor.x, y: coordinates.y - anchor.y }
      const delta = snapDelta(rawDelta)
      if (Math.abs(delta.x) > 1e-9 || Math.abs(delta.y) > 1e-9) dragShape.current.moved = true
      if (dragShape.current.moved) {
        const origin = dragData.current
        if (origin) {
          onShapeUpdate?.(dragShape.current.id, {
            points: translatePoints(origin.points, delta),
            ...(origin.handles ? { handles: translateHandles(origin.handles, delta) } : {}),
          }, 'move')
        }
      }
      return
    }

    // Dragging a single anchor square of the selected shape
    if (dragAnchor.current && snapPt) {
      const { id, index } = dragAnchor.current
      const origin = dragData.current
      if (!origin) return
      const target = { x: roundCoordinate(snapPt.x), y: roundCoordinate(snapPt.y) }
      const points = origin.points.map((point, itemIndex) => (itemIndex === index ? target : point))
      let handles = origin.handles
      const previous = origin.points[index]
      if (handles && previous) {
        const delta = { x: target.x - previous.x, y: target.y - previous.y }
        handles = handles.map((handle, itemIndex) => (itemIndex === index ? {
          in: handle.in ? { x: roundCoordinate(handle.in.x + delta.x), y: roundCoordinate(handle.in.y + delta.y) } : null,
          out: handle.out ? { x: roundCoordinate(handle.out.x + delta.x), y: roundCoordinate(handle.out.y + delta.y) } : null,
        } : handle))
      }
      onShapeUpdate?.(id, { points, ...(handles ? { handles } : {}) }, 'move')
      return
    }

    // Dragging one Bézier control handle (mirrored to keep the curve smooth)
    if (dragHandle.current && snapPt) {
      const { id, index, side } = dragHandle.current
      const origin = dragData.current
      if (!origin?.handles) return
      const target = { x: roundCoordinate(snapPt.x), y: roundCoordinate(snapPt.y) }
      const anchorPoint = origin.points[index]
      const handles = origin.handles.map((handle, itemIndex) => {
        if (itemIndex !== index) return handle
        const next: BezierHandle = { ...handle, [side]: target }
        const other = side === 'in' ? 'out' : 'in'
        if (next[other] && anchorPoint) {
          next[other] = { x: roundCoordinate(2 * anchorPoint.x - target.x), y: roundCoordinate(2 * anchorPoint.y - target.y) }
        }
        return next
      })
      onShapeUpdate?.(id, { handles }, 'move')
      return
    }

    // Dragging the circle radius handle
    if (dragRadius.current && coordinates) {
      const { id } = dragRadius.current
      const shape = data.shapes.find((item) => item.id === id)
      const centre = shape?.points[0]
      if (centre) {
        const radius = Math.max(0.1, Math.hypot(coordinates.x - centre.x, coordinates.y - centre.y))
        onShapeUpdate?.(id, { radius: roundCoordinate(radius) }, 'move')
      }
      return
    }

    // Live previews for in-progress drafts
    if (draft) {
      if (draft.type === 'freehand') {
        if (!coordinates) return
        const last = draft.samples[draft.samples.length - 1]
        if (!last || Math.hypot(coordinates.x - last.x, coordinates.y - last.y) * layout.scale >= 3) {
          setDraft({ ...draft, samples: [...draft.samples, { x: coordinates.x, y: coordinates.y }] })
        }
        return
      }
      if (snapPt) {
        const current = { x: roundCoordinate(snapPt.x), y: roundCoordinate(snapPt.y) }
        if (draft.type === 'pen') {
          const anchors = [...draft.anchors]
          const handles = [...draft.handles]
          if (draft.draggingAnchor !== null) {
            const index = draft.draggingAnchor
            const anchor = anchors[index]
            if (anchor && Math.hypot(current.x - anchor.x, current.y - anchor.y) * layout.scale >= 5) {
              handles[index] = {
                in: { x: roundCoordinate(2 * anchor.x - current.x), y: roundCoordinate(2 * anchor.y - current.y) },
                out: current,
              }
            }
          }
          setDraft({ ...draft, anchors, handles, current })
          return
        }
        setDraft({ ...draft, current })
      }
      return
    }

    if (dragPoint.current && snapped) {
      dragPoint.current.moved = true
      onPointChange?.(dragPoint.current.id, roundCoordinate(snapped.point.x), roundCoordinate(snapped.point.y), 'move')
    }
  }

  const finishLineLikeDraft = (target: Coordinate) => {
    const current = draft?.type === 'lineLike' ? draft : null
    if (!current) {
      if (tool === 'line' || tool === 'segment' || tool === 'ray') {
        setDraft({ type: 'lineLike', shapeKind: tool, anchor: target, current: target })
      }
      return
    }
    if (Math.hypot(target.x - current.anchor.x, target.y - current.anchor.y) * layout.scale >= 6) {
      onDrawComplete?.({ kind: current.shapeKind, points: [current.anchor, target] })
      setDraft(null)
    }
    // a click too close to the anchor is ignored — the draft stays open for the second point
  }

  const finishPolygonClick = (target: Coordinate) => {
    const current = draft?.type === 'polygon' ? draft : null
    if (!current) {
      setDraft({ type: 'polygon', vertices: [target], current: target })
      return
    }
    if (current.vertices.length >= 3) {
      const first = current.vertices[0]
      if (Math.hypot(target.x - first.x, target.y - first.y) * layout.scale <= 10) {
        onDrawComplete?.({ kind: 'polygon', points: current.vertices })
        setDraft(null)
        return
      }
    }
    setDraft({ ...current, vertices: [...current.vertices, target], current: target })
  }

  const completeDraft = (current: DraftState | null, closed: boolean) => {
    if (!current) return
    if (current.type === 'polygon') {
      const vertices = current.vertices.filter((point, index) => index === 0 || Math.hypot(point.x - current.vertices[index - 1].x, point.y - current.vertices[index - 1].y) > 1e-9)
      if (vertices.length >= 3) onDrawComplete?.({ kind: 'polygon', points: vertices })
      setDraft(null)
      return
    }
    if (current.type === 'pen') {
      if (current.anchors.length >= 2) onDrawComplete?.({ kind: 'bezier', points: current.anchors, handles: current.handles, closed })
      setDraft(null)
    }
  }

  // Escape cancels a draft; Enter finishes it (open path / polygon).
  useEffect(() => {
    if (!editable || !draft) return undefined
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setDraft(null)
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        completeDraft(draft, false)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable, draft, layout.scale])

  // Switching tools abandons any unfinished draft. Done during render (guarded), not in an effect — React's
  // recommended alternative to setState-in-effect for prop-derived resets.
  const [draftTool, setDraftTool] = useState(tool)
  if (draftTool !== tool) {
    setDraftTool(tool)
    if (draft) setDraft(null)
  }

  const finishPointer = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!editable) return
    pointerPositions.current.delete(event.pointerId)
    if (pinch.current && (event.pointerId === pinch.current.pointerIds[0] || event.pointerId === pinch.current.pointerIds[1])) {
      pinch.current = null
      return
    }

    const coordinates = pointerToData(event)
    const snapPt = coordinates ? applySnap(coordinates).point : null
    const clickPoint = snapPt ? { x: roundCoordinate(snapPt.x), y: roundCoordinate(snapPt.y) } : null

    if (draft?.type === 'freehand') {
      const simplified = simplifyStroke(draft.samples, 2.5 / layout.scale, 60)
      if (simplified.length >= 2) onDrawComplete?.({ kind: 'curve', points: simplified })
      setDraft(null)
      return
    }
    if (draft?.type === 'rectCircle') {
      const current = draft.current
      if (Math.hypot(current.x - draft.anchor.x, current.y - draft.anchor.y) * layout.scale >= 6) {
        if (draft.shapeKind === 'rectangle') {
          const a = draft.anchor
          const bpt = current
          onDrawComplete?.({
            kind: 'rectangle',
            points: [
              { x: a.x, y: a.y },
              { x: bpt.x, y: a.y },
              { x: bpt.x, y: bpt.y },
              { x: a.x, y: bpt.y },
            ],
          })
        } else {
          onDrawComplete?.({ kind: 'circle', points: [draft.anchor], radius: roundCoordinate(Math.hypot(current.x - draft.anchor.x, current.y - draft.anchor.y)) })
        }
      }
      setDraft(null)
      return
    }
    if (draft?.type === 'pen') {
      // pointer-up only ends the handle drag; the draft stays open for the next anchor
      setDraft({ ...draft, draggingAnchor: null })
      return
    }

    // End of an interactive drag on a selected shape (move / anchor / handle / radius)
    if (dragShape.current) {
      if (dragShape.current.moved) onShapeUpdate?.(dragShape.current.id, {}, 'end')
      dragShape.current = null
      dragData.current = null
      clickStart.current = null
      return
    }
    if (dragAnchor.current) {
      onShapeUpdate?.(dragAnchor.current.id, {}, 'end')
      dragAnchor.current = null
      dragData.current = null
      return
    }
    if (dragHandle.current) {
      onShapeUpdate?.(dragHandle.current.id, {}, 'end')
      dragHandle.current = null
      dragData.current = null
      return
    }
    if (dragRadius.current) {
      onShapeUpdate?.(dragRadius.current.id, {}, 'end')
      dragRadius.current = null
      return
    }

    if (dragPoint.current) {
      const snappedEnd = coordinates ? applySnap(coordinates) : null
      if (snappedEnd && dragPoint.current.moved) {
        onPointChange?.(dragPoint.current.id, roundCoordinate(snappedEnd.point.x), roundCoordinate(snappedEnd.point.y), 'end')
      }
      dragPoint.current = null
      return
    }
    if (pan.current && pan.current.pointerId === event.pointerId) {
      pan.current = null
      return
    }

    // Click-click drawing / placement (only for a clean click, not a drag)
    if (clickStart.current && clickPoint && snapPt) {
      const moved = Math.hypot(event.clientX - clickStart.current.x, event.clientY - clickStart.current.y)
      if (moved < 8) {
        const pt = { x: roundCoordinate(snapPt.x), y: roundCoordinate(snapPt.y) }
        if (tool === 'point') {
          onSelect?.(null)
          onCanvasClick?.(pt)
        } else if (tool === 'line' || tool === 'segment' || tool === 'ray') {
          finishLineLikeDraft(pt)
        } else if (tool === 'polygon') {
          finishPolygonClick(pt)
        } else if (tool === 'text') {
          onSelect?.(null)
          onDrawComplete?.({ kind: 'text', points: [pt], text: 'برچسب' })
        } else if (tool === 'select') {
          onSelect?.(null)
        }
      }
    }
    clickStart.current = null
  }

  const beginPointDrag = (event: ReactPointerEvent<SVGCircleElement>, point: ChartPoint) => {
    if (!editable) return
    if (event.button !== 0) return // right button = context menu, not a drag
    focusCanvas()
    if (tool === 'erase') {
      event.preventDefault()
      event.stopPropagation()
      onDeleteElement?.(point.id)
      return
    }
    if (tool !== 'select') return // draw tools: let the click fall through to the canvas
    event.preventDefault()
    event.stopPropagation()
    pointerPositions.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    dragPoint.current = { id: point.id, moved: false }
    dragShape.current = null
    pan.current = null
    pinch.current = null
    svgRef.current?.setPointerCapture(event.pointerId)
    onSelect?.(point.id)
    onPointChange?.(point.id, point.x, point.y, 'start')
  }

  const beginElementSelect = (event: ReactPointerEvent<SVGElement>, id: string) => {
    if (!editable) return
    focusCanvas()
    if (tool === 'erase') {
      event.preventDefault()
      event.stopPropagation()
      onDeleteElement?.(id)
      return
    }
    if (tool !== 'select') return // drawing tools draw on top of shapes; pan lets the canvas pan
    if (event.button !== 0) {
      // The right/middle button is the context menu, not a drag: select without capturing the pointer,
      // otherwise Chromium retargets the contextmenu event to the capture element (the whole svg).
      onSelect?.(id)
      return
    }
    event.preventDefault()
    event.stopPropagation()
    onSelect?.(id)
    const shape = data.shapes.find((item) => item.id === id)
    const coordinates = pointerToData(event)
    if (shape && coordinates) {
      dragShape.current = { id, anchor: coordinates, points: shape.points, handles: shape.handles, moved: false }
      dragAnchor.current = null
      dragHandle.current = null
      dragRadius.current = null
      dragData.current = { points: shape.points.map((point) => ({ ...point })), handles: shape.handles?.map((handle) => ({ in: handle.in ? { ...handle.in } : null, out: handle.out ? { ...handle.out } : null })) }
      pan.current = null
      pinch.current = null
      svgRef.current?.setPointerCapture(event.pointerId)
      onShapeUpdate?.(id, {}, 'start')
    }
  }

  const beginShapeHandleDrag = (event: ReactPointerEvent<SVGElement>, id: string, kind: 'anchor' | 'in' | 'out' | 'radius', index = 0) => {
    if (!editable) return
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    focusCanvas()
    onSelect?.(id)
    const shape = data.shapes.find((item) => item.id === id)
    if (!shape) return
    dragData.current = {
      points: shape.points.map((point) => ({ ...point })),
      handles: shape.handles?.map((handle) => ({ in: handle.in ? { ...handle.in } : null, out: handle.out ? { ...handle.out } : null })),
    }
    pan.current = null
    pinch.current = null
    dragShape.current = null
    svgRef.current?.setPointerCapture(event.pointerId)
    if (kind === 'anchor') dragAnchor.current = { id, index }
    else if (kind === 'in' || kind === 'out') dragHandle.current = { id, index, side: kind }
    else dragRadius.current = { id }
    onShapeUpdate?.(id, {}, 'start')
  }

  const onWheel = (event: React.WheelEvent<SVGSVGElement>) => {
    if (!editable || !onViewChange) return
    event.preventDefault()
    const anchor = pointerToData(event)
    const factor = Math.exp(Math.min(120, Math.max(-120, event.deltaY)) * 0.0015)
    changedView(zoomView(lastView.current, factor, anchor ?? undefined))
  }

  const resolvedBackground = resolveChartColor(data.display.background, theme.background)
  const gridColor = resolveChartColor(data.grid.color, theme.grid)
  const axisColorX = resolveChartColor(data.axes.colorX, theme.axis)
  const axisColorY = resolveChartColor(data.axes.colorY, theme.axis)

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
      className={clsx('relative w-full select-none overflow-hidden rounded-[var(--radius-md)] border outline-none', editable && 'touch-none', className)}
      data-chart-theme={dark ? 'dark' : 'light'}
      tabIndex={editable ? -1 : undefined}
      style={{ backgroundColor: resolvedBackground, borderColor: theme.border }}
    >
      <svg
        ref={svgRef}
        role="img"
        aria-label={chartLabel}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        width="100%"
        height={layout.height}
        style={{ display: 'block', width: '100%', height: 'auto', touchAction: editable ? 'none' : 'auto', cursor: editable ? (tool === 'pan' ? 'grab' : tool === 'select' ? 'default' : tool === 'text' ? 'text' : tool === 'erase' ? 'cell' : 'crosshair') : 'default' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onContextMenu={(event) => openContextMenu(event, null)}
        onDoubleClick={() => { if (draft?.type === 'pen' || draft?.type === 'polygon') completeDraft(draft, false) }}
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
            <path d="M 0 0 L 10 5 L 0 10 z" fill={axisColorX} />
          </marker>
          <marker id={`${idPrefix}-arrow-y`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={axisColorY} />
          </marker>
          {data.shapes.filter((shape) => shape.kind === 'vector').map((shape) => (
            <marker key={shape.id} id={`${idPrefix}-arrow-${shape.id.replace(/[^a-zA-Z0-9_-]/g, '')}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill={shape.color} />
            </marker>
          ))}
        </defs>

        <rect x="0" y="0" width={layout.width} height={layout.height} fill={resolvedBackground} />

        <g clipPath={`url(#${idPrefix}-clip)`} aria-hidden="true">
          {data.grid.visible && (
            <g data-grid="true" stroke={gridColor} strokeWidth={data.grid.width} opacity={data.grid.opacity} shapeRendering="crispEdges">
              {xTicks.map((value) => (
                <line key={`gx-${value}`} data-grid-x={value} x1={layout.originX + value * layout.scale} y1={clipRect.y} x2={layout.originX + value * layout.scale} y2={clipRect.y + clipRect.height} />
              ))}
              {yTicks.map((value) => (
                <line key={`gy-${value}`} data-grid-y={value} x1={clipRect.x} y1={layout.originY - value * layout.scale} x2={clipRect.x + clipRect.width} y2={layout.originY - value * layout.scale} />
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
            onContextMenu={openContextMenu}
            editable={editable}
          />
          <ChartFunctions
            data={data}
            layout={layout}
            selectedId={selectedId}
            hoveredId={hoveredId}
            onSelect={beginElementSelect}
            onHover={setHoveredId}
            onContextMenu={openContextMenu}
          />

          {xAxisVisible && (
            <g data-axis="x" stroke={axisColorX} strokeWidth={data.axes.width} strokeLinecap="round">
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
            <g data-axis="y" stroke={axisColorY} strokeWidth={data.axes.width} strokeLinecap="round">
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
          <g aria-hidden="true" fontFamily={font} fontSize={data.display.fontSize + 5} fill={theme.quadrant} fontWeight="700">
            <text x={clipRect.x + clipRect.width * 0.88} y={clipRect.y + 22} textAnchor="middle">I</text>
            <text x={clipRect.x + clipRect.width * 0.12} y={clipRect.y + 22} textAnchor="middle">II</text>
            <text x={clipRect.x + clipRect.width * 0.12} y={clipRect.y + clipRect.height - 10} textAnchor="middle">III</text>
            <text x={clipRect.x + clipRect.width * 0.88} y={clipRect.y + clipRect.height - 10} textAnchor="middle">IV</text>
          </g>
        )}

        {data.axes.showTicks && xAxisVisible && (
          <g fontFamily={font} fontSize={Math.max(8, data.axes.tickSize - (effectiveWidth < 440 ? 2 : 0))} fill={theme.text} data-ticks="x">
            {xNumbers
              .filter((value) => (value < 0 ? data.axes.negativeTicks : value > 0 ? data.axes.positiveTicks : false))
              .map((value) => {
                const x = layout.originX + value * layout.scale
                return (
                  <g key={`tx-${value}`}>
                    <line x1={x} y1={xAxisY - 3} x2={x} y2={xAxisY + 3} stroke={axisColorX} strokeWidth="1" />
                    <text x={x} y={xAxisY + (xAxisY > layout.height - 30 ? -7 : data.axes.tickSize + 4)} data-tick-x={value} {...persianTextProps(formatNumber(value), 'middle')}>
                      {formatNumber(value)}
                    </text>
                  </g>
                )
              })}
          </g>
        )}
        {data.axes.showTicks && yAxisVisible && (
          <g fontFamily={font} fontSize={Math.max(8, data.axes.tickSize - (effectiveWidth < 440 ? 2 : 0))} fill={theme.text} data-ticks="y">
            {yNumbers
              .filter((value) => (value < 0 ? data.axes.negativeTicks : value > 0 ? data.axes.positiveTicks : false))
              .map((value) => {
                const y = layout.originY - value * layout.scale
                return (
                  <g key={`ty-${value}`}>
                    <line x1={yAxisX - 3} y1={y} x2={yAxisX + 3} y2={y} stroke={axisColorY} strokeWidth="1" />
                    <text x={yAxisX - 7} y={y + 4} data-tick-y={value} {...persianTextProps(formatNumber(value), 'end')}>
                      {formatNumber(value)}
                    </text>
                  </g>
                )
              })}
          </g>
        )}

        {data.axes.names && (
          <g fontFamily={font} fontSize={data.axes.tickSize + 2} fontWeight="700" fill={theme.text} aria-hidden="true">
            {xAxisVisible && data.view.xMax > 0 && (
              <text x={layout.originX + data.view.xMax * layout.scale - 10} y={xAxisY - 8} textAnchor="end">x</text>
            )}
            {yAxisVisible && data.view.yMax > 0 && (
              <text x={yAxisX + 8} y={layout.originY - data.view.yMax * layout.scale + 16} textAnchor="start">y</text>
            )}
          </g>
        )}

        {data.display.showOrigin && originVisible && (
          <g fontFamily={font} fontSize={data.axes.tickSize} fill={theme.text} data-origin-label="true">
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
            <g key={point.id} data-point-id={point.id} data-point-label={point.label} data-point-x={point.x} data-point-y={point.y} onContextMenu={(event) => openContextMenu(event, point.id)}>
              {selected && <circle cx={position.x} cy={position.y} r={point.size + 5} fill="none" stroke={point.color} strokeWidth="1.5" strokeDasharray="3 3" />}
              <circle
                cx={position.x}
                cy={position.y}
                r={Math.max(2, point.size)}
                fill={point.color}
                stroke={theme.pointStroke}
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
                  {...persianTextProps(labelText, point.labelDx < 0 ? 'end' : 'start')}
                  aria-hidden="true"
                  data-point-label-text="true"
                >
                  {labelText}
                </text>
              )}
            </g>
          )
        })}

        {editable && snap?.enabled && cursor && cursorSnapped && (
          <g data-snap-indicator="true" aria-hidden="true" stroke={theme.snap} strokeWidth="1.6" shapeRendering="geometricPrecision" pointerEvents="none" style={{ pointerEvents: 'none' }}>
            <circle cx={toSvg(layout, cursor).x} cy={toSvg(layout, cursor).y} r="6" fill="none" />
            <line x1={toSvg(layout, cursor).x - 11} y1={toSvg(layout, cursor).y} x2={toSvg(layout, cursor).x + 11} y2={toSvg(layout, cursor).y} />
            <line x1={toSvg(layout, cursor).x} y1={toSvg(layout, cursor).y - 11} x2={toSvg(layout, cursor).x} y2={toSvg(layout, cursor).y + 11} />
          </g>
        )}

        {editable && draft && (
          <g pointerEvents="none" data-draft-preview="true" stroke={theme.text} fill="none">
            {draft.type === 'lineLike' && (() => {
              const a = toSvg(layout, draft.anchor)
              const b = toSvg(layout, draft.current)
              return (
                <>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth="2" strokeDasharray="6 4" opacity="0.85" />
                  <circle cx={a.x} cy={a.y} r="3.5" fill={theme.text} stroke="none" />
                  <circle cx={b.x} cy={b.y} r="3" fill={theme.text} stroke="none" opacity="0.7" />
                </>
              )
            })()}
            {draft.type === 'rectCircle' && (() => {
              const a = toSvg(layout, draft.anchor)
              const b = toSvg(layout, draft.current)
              if (draft.shapeKind === 'rectangle') {
                return <rect x={Math.min(a.x, b.x)} y={Math.min(a.y, b.y)} width={Math.abs(b.x - a.x)} height={Math.abs(b.y - a.y)} strokeWidth="2" strokeDasharray="6 4" opacity="0.85" />
              }
              return <circle cx={a.x} cy={a.y} r={Math.hypot(b.x - a.x, b.y - a.y)} strokeWidth="2" strokeDasharray="6 4" opacity="0.85" />
            })()}
            {draft.type === 'polygon' && (() => {
              const pts = [...draft.vertices, draft.current].map((point) => toSvg(layout, point))
              const list = pts.map((point) => `${point.x},${point.y}`).join(' ')
              const first = draft.vertices[0] ? toSvg(layout, draft.vertices[0]) : null
              return (
                <>
                  <polyline points={list} strokeWidth="2" strokeDasharray="6 4" opacity="0.85" strokeLinejoin="round" />
                  {first && pts.length >= 3 && <line x1={pts[pts.length - 1].x} y1={pts[pts.length - 1].y} x2={first.x} y2={first.y} strokeWidth="1.5" strokeDasharray="3 4" opacity="0.5" />}
                  {draft.vertices.map((vertex, index) => {
                    const position = toSvg(layout, vertex)
                    return <circle key={index} cx={position.x} cy={position.y} r={index === 0 ? 4.5 : 3.5} fill={theme.text} stroke="none" opacity={index === 0 ? 1 : 0.8} />
                  })}
                </>
              )
            })()}
            {draft.type === 'pen' && (() => {
              const anchors = draft.anchors.map((point) => toSvg(layout, point))
              const handles = draft.handles.map((handle) => ({
                in: handle.in ? toSvg(layout, handle.in) : null,
                out: handle.out ? toSvg(layout, handle.out) : null,
              }))
              const path = anchors.length >= 2 ? bezierPath(anchors, handles, false) : ''
              const last = anchors[anchors.length - 1]
              const currentPosition = toSvg(layout, draft.current)
              const lastHandle = handles[handles.length - 1]
              const rubber = last && lastHandle?.out
                ? `M ${last.x} ${last.y} C ${lastHandle.out.x} ${lastHandle.out.y} ${currentPosition.x} ${currentPosition.y} ${currentPosition.x} ${currentPosition.y}`
                : last ? `M ${last.x} ${last.y} L ${currentPosition.x} ${currentPosition.y}` : ''
              const first = anchors[0]
              return (
                <>
                  {path && <path d={path} strokeWidth="2" strokeDasharray="6 4" opacity="0.9" strokeLinecap="round" strokeLinejoin="round" />}
                  {rubber && <path d={rubber} strokeWidth="1.5" strokeDasharray="4 4" opacity="0.6" fill="none" />}
                  {anchors.map((anchor, index) => (
                    <circle key={index} cx={anchor.x} cy={anchor.y} r={index === 0 ? 4.5 : 3.5} fill={theme.text} stroke="none" opacity={0.9} />
                  ))}
                  {first && anchors.length >= 2 && <circle cx={first.x} cy={first.y} r="8" strokeWidth="1.5" strokeDasharray="2 3" opacity="0.8" />}
                </>
              )
            })()}
            {draft.type === 'freehand' && (
              <polyline points={draft.samples.map((point) => { const s = toSvg(layout, point); return `${s.x},${s.y}` }).join(' ')} strokeWidth="2" strokeDasharray="2 2" opacity="0.9" strokeLinejoin="round" strokeLinecap="round" />
            )}
          </g>
        )}

        {editable && selectedId && (() => {
          const shape = data.shapes.find((item) => item.id === selectedId)
          return shape ? (
            <ShapeHandles shape={shape} layout={layout} onHandleDown={beginShapeHandleDrag} theme={theme} />
          ) : null
        })()}

        {data.display.showLegend && legendItems.length > 0 && (
          <g data-legend="true" fontFamily={font} fontSize={Math.max(9, data.display.fontSize - 1)}>
            <rect
              x={layout.clipX + 8}
              y={layout.clipY + 8}
              width={Math.min(effectiveWidth - 60, Math.max(112, ...legendItems.map((item) => item.label.length * 7 + 44)))}
              height={legendItems.slice(0, 7).length * 18 + 10}
              rx="6"
              fill={theme.legendBackground}
              fillOpacity="0.92"
              stroke={theme.legendBorder}
            />
            {legendItems.slice(0, 7).map((item, index) => (
              <g key={item.id} transform={`translate(${layout.clipX + 16}, ${layout.clipY + 22 + index * 18})`} data-function-id={item.id}>
                <line x1="0" y1="-4" x2="18" y2="-4" stroke={item.color} strokeWidth={item.width} strokeDasharray={shapeDashArray(item.dash, item.width)} />
                <text x="24" y="0" fill={theme.text} {...persianTextProps(item.label)}>{item.label}</text>
              </g>
            ))}
          </g>
        )}
      </svg>

      {editable && contextMenu && (
        <>
          <button
            type="button"
            aria-label="بستن منو"
            className="absolute inset-0 z-10 cursor-default bg-transparent"
            onClick={() => setContextMenu(null)}
            onContextMenu={(event) => {
              event.preventDefault()
              setContextMenu(null)
            }}
          />
          <div
            role="menu"
            dir="rtl"
            data-cartesian-context-menu="true"
            className="absolute z-20 grid min-w-48 gap-0.5 rounded-[var(--radius-md)] border border-[var(--border-light)] p-1 text-sm shadow-lg"
            style={{ top: contextMenu.y, left: contextMenu.x, backgroundColor: theme.menuBackground, color: theme.readoutText }}
          >
            {contextMenu.elementId ? (
              <button
                type="button"
                role="menuitem"
                data-context-delete="true"
                className="flex min-h-9 items-center gap-2 rounded-[var(--radius-sm)] px-2 text-start text-[var(--danger)] hover:bg-[var(--surface-alt)]"
                onClick={() => {
                  const id = contextMenu.elementId
                  setContextMenu(null)
                  if (id) onDeleteElement?.(id)
                }}
              >
                حذف {elementLabel(data, contextMenu.elementId)}
              </button>
            ) : (
              <button
                type="button"
                role="menuitem"
                data-context-clear-all="true"
                className="flex min-h-9 items-center gap-2 rounded-[var(--radius-sm)] px-2 text-start text-[var(--danger)] hover:bg-[var(--surface-alt)]"
                onClick={() => {
                  setContextMenu(null)
                  onClearAll?.()
                }}
              >
                پاک‌کردن همهٔ عناصر…
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              className="flex min-h-9 items-center gap-2 rounded-[var(--radius-sm)] px-2 text-start hover:bg-[var(--surface-alt)]"
              onClick={() => setContextMenu(null)}
            >
              بستن منو
            </button>
          </div>
        </>
      )}

      {editable && data.display.showCursor && cursor && (
        <div className="pointer-events-none absolute bottom-2 left-2 rounded px-2 py-1 font-mono text-[11px] shadow-sm" dir="ltr" data-cursor-readout="true" data-snapped={cursorSnapped ? 'true' : 'false'} style={{ backgroundColor: theme.readoutBackground, color: theme.readoutText }}>
          {cursorSnapped ? '⌖ ' : ''}({formatNumber(cursor.x)}, {formatNumber(cursor.y)})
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
  onContextMenu,
  editable,
}: {
  data: CartesianChartData
  layout: PlotLayout
  idPrefix: string
  selectedId: string | null
  hoveredId: string | null
  onSelect: (event: ReactPointerEvent<SVGElement>, id: string) => void
  onHover: (id: string | null) => void
  onContextMenu: (event: { clientX: number; clientY: number; preventDefault: () => void; stopPropagation: () => void }, id: string) => void
  editable: boolean
}) {
  return (
    <g data-shapes="true">
      {data.shapes.map((shape) => {
        if (shape.hidden && !editable) return null
        const selected = selectedId === shape.id
        const hovered = hoveredId === shape.id
        const dash = shapeDashArray(shape.dash, shape.width)
        const baseOpacity = hovered ? Math.min(1, shape.opacity + 0.2) : shape.opacity
        const opacity = shape.hidden && editable ? Math.min(baseOpacity, 0.18) : baseOpacity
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
          <g key={shape.id} data-shape-id={shape.id} data-shape-kind={shape.kind} data-hidden={shape.hidden ? 'true' : 'false'} aria-label={shape.label} onContextMenu={(event) => onContextMenu(event, shape.id)}>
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
            ) : shape.kind === 'curve' ? (
              <CurvePath shape={shape} layout={layout} common={common} />
            ) : shape.kind === 'bezier' ? (
              <BezierShape shape={shape} layout={layout} common={common} />
            ) : shape.kind === 'text' ? (
              <TextShape shape={shape} layout={layout} common={common} fontSize={data.display.fontSize} font={fontStack(data.display.fontFamily)} />
            ) : (
              <ShapeLine shape={shape} layout={layout} common={common} markerPrefix={idPrefix} />
            )}
          </g>
        )
      })}
    </g>
  )
}

function BezierShape({
  shape,
  layout,
  common,
}: {
  shape: ChartShape
  layout: PlotLayout
  common: Record<string, unknown>
}) {
  const mapSide = (handle?: { x: number; y: number } | null) => (handle ? toSvg(layout, handle) : null)
  const points = shape.points.map((point) => toSvg(layout, point))
  const handles = shape.handles?.map((handle) => ({ in: mapSide(handle.in), out: mapSide(handle.out) }))
  const d = bezierPath(points, handles, shape.closed === true)
  if (!d) return null
  const closed = shape.closed === true
  return (
    <>
      <path d={d} {...common} fill={closed && shape.fill ? shape.color : 'none'} fillOpacity={closed && shape.fill ? 0.12 : 0} strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} {...common} stroke="transparent" strokeWidth={Math.max(14, shape.width + 10)} strokeDasharray={undefined} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  )
}

/**
 * SVG <text> is laid out LTR by default, which scrambles Arabic-script labels
 * (e.g. a trailing ٪ jumps ahead of its number). For such text use
 * direction:rtl and swap start/end anchors so the visual box stays exactly
 * where the author placed it. Non-Arabic text is returned unchanged.
 */
function persianTextProps(text: string, anchor?: 'start' | 'middle' | 'end'): { textAnchor?: 'start' | 'middle' | 'end'; style?: CSSProperties } {
  if (!/[\u0621-\u064A\u066E-\u06D3\u06F0-\u06F9\uFB50-\uFEFF]/.test(text)) return { textAnchor: anchor, style: undefined }
  // Pure Persian-numeric tokens (e.g. ۲۵٪) keep LTR order in SVG under plain
  // direction:rtl, so force their level with bidi-override. Text containing
  // letters (or Latin runs) uses normal RTL bidi, which resolves correctly.
  const numericOnly = !/[\u0621-\u064A\u066E-\u06D3\uFB50-\uFEFFA-Za-z0-9]/.test(text)
  return {
    textAnchor: anchor === 'middle' ? 'middle' : anchor === 'end' ? 'start' : 'end',
    style: numericOnly ? { direction: 'rtl', unicodeBidi: 'bidi-override' } : { direction: 'rtl', unicodeBidi: 'isolate' },
  }
}

function TextShape({
  shape,
  layout,
  common,
  fontSize,
  font,
}: {
  shape: ChartShape
  layout: PlotLayout
  common: Record<string, unknown>
  fontSize: number
  font: string
}) {
  const position = toSvg(layout, shape.points[0] ?? { x: 0, y: 0 })
  const text = shape.text?.trim() || 'برچسب'
  const rtlProps = persianTextProps(text)
  return (
    <text
      x={position.x}
      y={position.y}
      fontFamily={font}
      fontSize={fontSize + 2}
      fontWeight="700"
      fill={shape.color}
      opacity={common.opacity as number}
      textAnchor={rtlProps.textAnchor}
      style={{ cursor: 'pointer', userSelect: 'none', ...rtlProps.style }}
      onPointerDown={common.onPointerDown as (event: ReactPointerEvent<SVGTextElement>) => void}
      onPointerEnter={common.onPointerEnter as () => void}
      onPointerLeave={common.onPointerLeave as () => void}
    >
      {text}
    </text>
  )
}

/**
 * Photoshop-style direct-manipulation handles for the selected shape (editor only): every anchor gets a square,
 * bezier anchors additionally get round control handles (mirrored on drag), and a circle gets a radius handle.
 * Handles sit above everything else so they stay grabbable on a busy canvas.
 */
function ShapeHandles({
  shape,
  layout,
  onHandleDown,
}: {
  shape: ChartShape
  layout: PlotLayout
  onHandleDown: (event: ReactPointerEvent<SVGElement>, id: string, kind: 'anchor' | 'in' | 'out' | 'radius', index?: number) => void
  theme?: unknown
}) {
  if (shape.hidden) return null
  const positions = shape.points.map((point) => toSvg(layout, point))
  return (
    <g data-shape-handles="true">
      {shape.kind === 'bezier' && shape.handles?.map((handle, index) => {
        const anchorPosition = positions[index]
        if (!anchorPosition) return null
        const sides: Array<'in' | 'out'> = ['in', 'out']
        return (
          <g key={index}>
            {sides.map((side) => {
              const end = handle[side]
              if (!end) return null
              const handlePosition = toSvg(layout, end)
              return (
                <g key={side}>
                  <line x1={anchorPosition.x} y1={anchorPosition.y} x2={handlePosition.x} y2={handlePosition.y} stroke={shape.color} strokeWidth="1.2" strokeDasharray="3 3" opacity="0.9" pointerEvents="none" />
                  <circle
                    cx={handlePosition.x}
                    cy={handlePosition.y}
                    r="5"
                    fill="#ffffff"
                    stroke={shape.color}
                    strokeWidth="1.6"
                    style={{ cursor: 'grab' }}
                    data-shape-handle={side === 'in' ? 'handle-in' : 'handle-out'}
                    data-index={index}
                    onPointerDown={(event) => onHandleDown(event, shape.id, side, index)}
                  />
                </g>
              )
            })}
          </g>
        )
      })}
      {positions.map((position, index) => (
        <rect
          key={index}
          x={position.x - 5.5}
          y={position.y - 5.5}
          width="11"
          height="11"
          rx="1.5"
          fill="#ffffff"
          stroke={shape.color}
          strokeWidth="1.6"
          style={{ cursor: 'grab' }}
          data-shape-handle="anchor"
          data-index={index}
          onPointerDown={(event) => onHandleDown(event, shape.id, 'anchor', index)}
        />
      ))}
      {shape.kind === 'circle' && shape.points[0] && (() => {
        const centre = positions[0]
        const handleX = centre.x + shape.radius * layout.scale
        return (
          <rect
            x={handleX - 6}
            y={centre.y - 6}
            width="12"
            height="12"
            rx="1.5"
            fill={shape.color}
            stroke="#ffffff"
            strokeWidth="1.6"
            style={{ cursor: 'ew-resize' }}
            data-shape-handle="radius"
            onPointerDown={(event) => onHandleDown(event, shape.id, 'radius')}
          />
        )
      })()}
    </g>
  )
}

function ShapeSelection({ shape, layout }: { shape: ChartShape; layout: PlotLayout }) {
  if (shape.kind === 'bezier' && shape.points.length >= 2) {
    const d = bezierPath(shape.points.map((point) => toSvg(layout, point)), shape.handles?.map((handle) => ({
      in: handle.in ? toSvg(layout, handle.in) : null,
      out: handle.out ? toSvg(layout, handle.out) : null,
    })), shape.closed === true)
    return <path d={d} fill="none" stroke={shape.color} strokeDasharray="3 3" strokeWidth="1.5" opacity="0.7" pointerEvents="none" />
  }
  if (shape.kind === 'text' && shape.points[0]) {
    const position = toSvg(layout, shape.points[0])
    const width = Math.max(24, (shape.text?.length ?? 1) * 9 + 10)
    return <rect x={position.x - 5} y={position.y - 17} width={width} height="22" rx="3" fill="none" stroke={shape.color} strokeDasharray="3 3" strokeWidth="1" opacity="0.8" pointerEvents="none" />
  }
  if (shape.kind === 'curve' && shape.points.length >= 2) {
    const d = smoothCurvePath(shape.points.map((point) => toSvg(layout, point)))
    return <path d={d} fill="none" stroke={shape.color} strokeDasharray="3 3" strokeWidth="1.5" opacity="0.7" pointerEvents="none" />
  }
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

function CurvePath({
  shape,
  layout,
  common,
}: {
  shape: ChartShape
  layout: PlotLayout
  common: Record<string, unknown>
}) {
  const d = smoothCurvePath(shape.points.map((point) => toSvg(layout, point)))
  if (!d) return null
  return (
    <>
      <path d={d} {...common} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} {...common} stroke="transparent" strokeWidth={Math.max(14, shape.width + 10)} strokeDasharray={undefined} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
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
  onContextMenu,
}: {
  data: CartesianChartData
  layout: PlotLayout
  selectedId: string | null
  hoveredId: string | null
  onSelect: (event: ReactPointerEvent<SVGElement>, id: string) => void
  onHover: (id: string | null) => void
  onContextMenu: (event: { clientX: number; clientY: number; preventDefault: () => void; stopPropagation: () => void }, id: string) => void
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
          <g key={item.id} data-function-id={item.id} aria-label={item.label} onContextMenu={(event) => onContextMenu(event, item.id)}>
            {sampled.segments.map((segment, index) => {
              const path = segment.points.map((point, pointIndex) => {
                const position = toSvg(layout, point)
                return `${pointIndex === 0 ? 'M' : 'L'} ${position.x.toFixed(2)} ${position.y.toFixed(2)}`
              }).join(' ')
              return (
                <g key={`${item.id}-${index}`}>
                  {selected && <path d={path} fill="none" stroke={item.color} strokeWidth={item.width + 6} opacity="0.32" strokeDasharray="4 4" pointerEvents="none" />}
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
                {...persianTextProps(item.label)}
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

/** Human-readable name of a selectable element, used by the right-click menu. */
function elementLabel(data: CartesianChartData, id: string | null): string {
  if (!id) return ''
  const point = data.points.find((entry) => entry.id === id)
  if (point) return `نقطهٔ «${point.label}»`
  const shape = data.shapes.find((entry) => entry.id === id)
  if (shape) return `«${shape.label}»`
  const fn = data.functions.find((entry) => entry.id === id)
  if (fn) return `تابع «${fn.label}»`
  return 'عنصر'
}
