/**
 * «شکل هندسی» — the visual figure editor of the article editor.
 *
 * Two steps: pick a shape (with a live preview), then edit it on an SVG canvas.
 * Every change is structured data (never an image); the same model is stored in the
 * article as a versioned `geometry` fence and rendered on the public page.
 */
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import {
  Undo2, Redo2, Trash2, MousePointer2, Type, Slash, Ruler, Plus, Check, X, RotateCcw,
} from 'lucide-react'
import { clsx } from 'clsx'
import { Button, Modal } from '../components/editor/ui'
import {
  decodeFigureData,
  encodeFigureData,
  newElementId,
  FIGURE_VB_WIDTH,
  FIGURE_VB_HEIGHT,
  MIN_FIGURE_WIDTH,
  MAX_FIGURE_WIDTH,
  AUTO_COLOR,
  type GeometryFigureData,
  type GeometryElement,
  type MarkKind,
} from './model'
import { SHAPE_CATALOG, CATEGORY_LABELS, createFigureFromCatalog, type GeometryCategory } from './catalog'
import { BaseShapeSvg } from './baseShapes'
import { ElementSvg, FigureSvg, useFigureColors, MARK_LABEL } from './render'

export interface GeometryEditorProps {
  open: boolean
  mode: 'insert' | 'edit'
  initialData: GeometryFigureData
  onClose: () => void
  onSave: (data: GeometryFigureData) => void
  onDelete?: () => void
}

type Tool =
  | 'select'
  | 'text'
  | 'line'
  | 'measure'
  | 'mark-rightAngle'
  | 'mark-angleArc'
  | 'mark-tick'
  | 'mark-parallel'
  | 'mark-perpendicular'
  | 'mark-arrow'
  | 'mark-point'

const MARK_TOOLS: Array<{ tool: Tool; mark: MarkKind; label: string; glyph: ReactNode }> = [
  { tool: 'mark-rightAngle', mark: 'rightAngle', label: 'زاویهٔ قائمه (R)', glyph: <path d="M 6 17 L 6 7 L 16 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /> },
  { tool: 'mark-angleArc', mark: 'angleArc', label: 'کمان زاویه (A)', glyph: <path d="M 17 19 A 13 13 0 0 0 19 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /> },
  { tool: 'mark-tick', mark: 'tick', label: 'علامت مساویِ ضلع‌ها (K)', glyph: <line x1="5" y1="12" x2="19" y2="12" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /> },
  { tool: 'mark-parallel', mark: 'parallel', label: 'علامت موازی بودن (G)', glyph: <><polyline points="7,5 13,12 7,19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /><polyline points="13,5 19,12 13,19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></> },
  { tool: 'mark-perpendicular', mark: 'perpendicular', label: 'علامت عمود بودن (P)', glyph: <path d="M 12 4 V 15 M 6 15 H 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /> },
  { tool: 'mark-arrow', mark: 'arrow', label: 'پیکان / نشانگر (F)', glyph: <><line x1="4" y1="12" x2="14" y2="12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><polygon points="14,7 21,12 14,17" fill="currentColor" /></> },
  { tool: 'mark-point', mark: 'point', label: 'نقطهٔ مشخص (N)', glyph: <circle cx="12" cy="12" r="4.5" fill="currentColor" /> },
]

const ELEMENT_TYPE_LABEL: Record<GeometryElement['type'], string> = {
  text: 'متن',
  line: 'خط',
  measure: 'اندازه',
  mark: 'نشانه',
}

const snap = (figure: GeometryFigureData) => encodeFigureData(figure)
const clampNumber = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

function pointToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1
  const dy = y2 - y1
  const lengthSquared = dx * dx + dy * dy
  if (lengthSquared === 0) return Math.hypot(px - x1, py - y1)
  const t = clampNumber(((px - x1) * dx + (py - y1) * dy) / lengthSquared, 0, 1)
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}

function hitElement(element: GeometryElement, x: number, y: number, threshold: number): boolean {
  switch (element.type) {
    case 'text':
      return Math.hypot(x - element.x, y - element.y) <= Math.max(threshold + element.size * 0.4, element.size * 0.8)
    case 'line':
    case 'measure':
      return pointToSegment(x, y, element.x1, element.y1, element.x2, element.y2) <= threshold
    case 'mark':
      return Math.hypot(x - element.x, y - element.y) <= Math.max(threshold, element.size * 0.8)
    default:
      return false
  }
}

export function GeometryEditor({ open, mode, initialData, onClose, onSave, onDelete }: GeometryEditorProps) {
  const colors = useFigureColors()
  const [step, setStep] = useState<'pick' | 'edit'>(mode === 'insert' ? 'pick' : 'edit')
  const [category, setCategory] = useState<GeometryCategory>('2d')
  const [data, setData] = useState<GeometryFigureData>(() => decodeFigureData(snap(initialData)))
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [tool, setTool] = useState<Tool>('select')
  const [past, setPast] = useState<string[]>([])
  const [future, setFuture] = useState<string[]>([])
  const [draft, setDraft] = useState<{ x1: number; y1: number; x2: number; y2: number; kind: 'line' | 'measure' } | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)

  const svgRef = useRef<SVGSVGElement | null>(null)
  const dragRef = useRef<{
    pointerId: number
    mode: 'move' | 'draw'
    id?: string
    originX: number
    originY: number
    elementStart?: GeometryElement
    originData: GeometryFigureData
    moved: boolean
    armed: boolean
  } | null>(null)
  const armSnapshotRef = useRef<string | null>(null)

  const selected = data.elements.find((element) => element.id === selectedId) ?? null
  const baseLabel = useMemo(
    () => SHAPE_CATALOG.find((entry) => entry.base === data.base.kind)?.label ?? 'شکل',
    [data.base.kind],
  )
  const previews = useMemo(
    () => SHAPE_CATALOG.filter((entry) => entry.category === category).map((entry) => ({ entry, figure: createFigureFromCatalog(entry) })),
    [category],
  )

  // ── history: one entry per discrete action, or on the first real move of a drag
  const pushHistory = (figure: GeometryFigureData) => {
    setPast((current) => [...current.slice(-99), snap(figure)])
    setFuture([])
  }
  const commit = (next: GeometryFigureData) => {
    pushHistory(data)
    setData(next)
  }
  /** Arm a continuous control (typing, colour, range): the pre-change snapshot is pushed on the first change only. */
  const armControl = () => {
    if (!armSnapshotRef.current) armSnapshotRef.current = snap(data)
  }
  const applyArmed = (fn: (figure: GeometryFigureData) => GeometryFigureData) => {
    const snapshot = armSnapshotRef.current
    if (snapshot) {
      setPast((current) => [...current.slice(-99), snapshot])
      setFuture([])
      armSnapshotRef.current = null
    }
    setData((current) => fn(current))
  }
  const releaseControl = () => {
    armSnapshotRef.current = null
  }
  const applyField = (fn: (figure: GeometryFigureData) => GeometryFigureData) => commit(fn(data))
  const undo = () => {
    if (past.length === 0) return
    const previous = past[past.length - 1]
    setFuture((queue) => [...queue, snap(data)])
    setPast((current) => current.slice(0, -1))
    setData(decodeFigureData(previous))
    setSelectedId(null)
  }
  const redo = () => {
    if (future.length === 0) return
    const next = future[future.length - 1]
    setPast((queue) => [...queue, snap(data)])
    setFuture((current) => current.slice(0, -1))
    setData(decodeFigureData(next))
    setSelectedId(null)
  }
  const duplicateSelected = () => {
    if (!selected) return
    const copy = { ...structuredClone(selected), id: newElementId('dup') } as GeometryElement
    if (copy.type === 'line' || copy.type === 'measure') {
      copy.x1 += 8
      copy.y1 += 8
      copy.x2 += 8
      copy.y2 += 8
    } else {
      copy.x += 8
      copy.y += 8
    }
    commit({ ...data, elements: [...data.elements, copy] })
    setSelectedId(copy.id)
  }
  const deleteSelected = () => {
    if (!selected) return
    commit({ ...data, elements: data.elements.filter((element) => element.id !== selected.id) })
    setSelectedId(null)
  }
  const resetFigure = () => {
    commit({ ...data, elements: [] })
    setSelectedId(null)
    setConfirmReset(false)
  }
  const patchElement = (id: string, patch: Partial<GeometryElement>) =>
    commit({ ...data, elements: data.elements.map((element) => (element.id === id ? ({ ...element, ...patch } as GeometryElement) : element)) })
  const patchElementLive = (id: string, fn: (element: GeometryElement) => GeometryElement) =>
    applyArmed((figure) => ({ ...figure, elements: figure.elements.map((element) => (element.id === id ? fn(element) : element)) }))

  // ── pointer geometry
  const toFigurePoint = (event: ReactPointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return { x: FIGURE_VB_WIDTH / 2, y: FIGURE_VB_HEIGHT / 2 }
    const scale = rect.width / FIGURE_VB_WIDTH
    return {
      x: clampNumber((event.clientX - rect.left) / scale, -400, FIGURE_VB_WIDTH + 400),
      y: clampNumber((event.clientY - rect.top) / scale, -400, FIGURE_VB_HEIGHT + 400),
    }
  }

  const elementAt = (point: { x: number; y: number }): GeometryElement | null => {
    const rect = svgRef.current?.getBoundingClientRect()
    const threshold = rect && rect.width > 0 ? 9 / (rect.width / FIGURE_VB_WIDTH) : 6
    for (let index = data.elements.length - 1; index >= 0; index -= 1) {
      if (hitElement(data.elements[index], point.x, point.y, threshold)) return data.elements[index]
    }
    return null
  }

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return
    const point = toFigurePoint(event)
    try {
      svgRef.current?.setPointerCapture(event.pointerId)
    } catch {
      // A pointer that is already released can fail to capture; the drag simply ends on pointerup.
    }

    if (tool === 'select') {
      const hit = elementAt(point)
      setSelectedId(hit?.id ?? null)
      if (hit) {
        dragRef.current = {
          pointerId: event.pointerId,
          mode: 'move',
          id: hit.id,
          originX: point.x,
          originY: point.y,
          elementStart: structuredClone(hit),
          originData: data,
          moved: false,
          armed: false,
        }
      }
      return
    }
    if (tool === 'text') {
      const text: GeometryElement = {
        id: newElementId('text'), type: 'text',
        x: Math.round(point.x), y: Math.round(point.y),
        text: 'x', size: 18, color: AUTO_COLOR, rotation: 0,
      }
      commit({ ...data, elements: [...data.elements, text] })
      setSelectedId(text.id)
      return
    }
    if (tool === 'line' || tool === 'measure') {
      dragRef.current = {
        pointerId: event.pointerId,
        mode: 'draw',
        originX: point.x,
        originY: point.y,
        originData: data,
        moved: false,
        armed: false,
      }
      setDraft({ x1: point.x, y1: point.y, x2: point.x, y2: point.y, kind: tool })
      return
    }
    // mark tools: place immediately; staying on the tool makes repeated marks fast
    const markTool = MARK_TOOLS.find((entry) => entry.tool === tool)
    if (markTool) {
      const mark: GeometryElement = {
        id: newElementId('mark'), type: 'mark', mark: markTool.mark,
        x: Math.round(point.x), y: Math.round(point.y),
        rotation: 0, size: markTool.mark === 'point' ? 16 : 22, color: AUTO_COLOR,
      }
      commit({ ...data, elements: [...data.elements, mark] })
      setSelectedId(mark.id)
    }
  }

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const point = toFigurePoint(event)

    if (drag.mode === 'move' && drag.elementStart) {
      const dx = point.x - drag.originX
      const dy = point.y - drag.originY
      if (!drag.moved && Math.abs(dx) < 0.4 && Math.abs(dy) < 0.4) return
      if (!drag.armed) {
        pushHistory(drag.originData)
        drag.armed = true
      }
      drag.moved = true
      const start = drag.elementStart
      setData((current) => ({
        ...current,
        elements: current.elements.map((element) => {
          if (element.id !== drag.id) return element
          if (start.type === 'line' || start.type === 'measure') {
            return { ...start, id: element.id, x1: start.x1 + dx, y1: start.y1 + dy, x2: start.x2 + dx, y2: start.y2 + dy }
          }
          return { ...start, id: element.id, x: start.x + dx, y: start.y + dy }
        }),
      }))
      return
    }
    if (drag.mode === 'draw') {
      drag.moved = true
      setDraft((current) => (current ? { ...current, x2: point.x, y2: point.y } : current))
    }
  }

  const onPointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null

    if (drag.mode === 'draw') {
      const current = draft
      setDraft(null)
      if (current) {
        const length = Math.hypot(current.x2 - current.x1, current.y2 - current.y1)
        if (length >= 6) {
          const base = {
            id: newElementId(current.kind),
            x1: Math.round(current.x1),
            y1: Math.round(current.y1),
            x2: Math.round(current.x2),
            y2: Math.round(current.y2),
            color: AUTO_COLOR,
          }
          const element: GeometryElement = current.kind === 'line'
            ? { ...base, type: 'line', strokeWidth: 2, dash: 'solid', arrow: 'none' }
            : { ...base, type: 'measure', label: 'x', size: 14 }
          commit({ ...data, elements: [...data.elements, element] })
          setSelectedId(element.id)
        }
      }
    }
  }

  // ── keyboard shortcuts (document-level like the coordinate editor; ignored while typing in a field)
  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return
      const mod = event.ctrlKey || event.metaKey
      const key = event.key.toLowerCase()
      if (mod && key === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
        return
      }
      if (mod && key === 'y') {
        event.preventDefault()
        redo()
        return
      }
      if (mod && key === 'd') {
        event.preventDefault()
        duplicateSelected()
        return
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selectedId) {
          event.preventDefault()
          deleteSelected()
        }
        return
      }
      if (event.key === 'Escape') {
        if (selectedId) setSelectedId(null)
        else if (tool !== 'select') setTool('select')
        return
      }
      const shortcuts: Record<string, Tool> = {
        v: 'select', t: 'text', l: 'line', m: 'measure',
        r: 'mark-rightAngle', a: 'mark-angleArc', k: 'mark-tick', g: 'mark-parallel', p: 'mark-perpendicular', f: 'mark-arrow', n: 'mark-point',
      }
      const shortcut = shortcuts[key]
      if (shortcut) setTool(shortcut)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  })

  if (!open) return null

  const ink = data.base.stroke === AUTO_COLOR ? colors.ink : data.base.stroke
  const baseFill = data.base.fill === 'none' ? 'none' : data.base.fill === AUTO_COLOR ? colors.fillAuto : data.base.fill

  const save = () => onSave(decodeFigureData(snap(data)))

  const modalTitle = step === 'pick' ? 'شکل هندسی — انتخاب شکل' : `شکل هندسی — ${baseLabel}`
  const footer = step === 'pick' ? (
    <div className="flex w-full items-center justify-between gap-2">
      <span className="text-xs text-[var(--text-secondary)]">ابتدا یک شکل انتخاب کنید؛ سپس اجزای آن را ویرایش می‌کنید.</span>
      <Button variant="ghost" onClick={onClose}>انصراف</Button>
    </div>
  ) : (
    <div className="flex w-full flex-wrap items-center justify-between gap-2">
      <div>
        {mode === 'edit' && onDelete && (
          <Button type="button" variant="ghost" onClick={onDelete} icon={<Trash2 aria-hidden="true" className="size-4" />}>حذف شکل</Button>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Button variant="secondary" onClick={onClose} icon={<X aria-hidden="true" className="size-4" />}>انصراف</Button>
        <Button variant="primary" onClick={save} icon={<Check aria-hidden="true" className="size-4" />}>
          {mode === 'insert' ? 'افزودن به مقاله' : 'ذخیرهٔ تغییرات'}
        </Button>
      </div>
    </div>
  )

  return (
    <Modal title={modalTitle} open onClose={onClose} className="max-w-5xl" footer={footer}>
      {step === 'pick' ? (
        <div className="grid gap-3">
          <div role="tablist" aria-label="دسته‌های شکل" className="flex flex-wrap items-center gap-1">
            {(Object.keys(CATEGORY_LABELS) as GeometryCategory[]).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={category === key}
                onClick={() => setCategory(key)}
                className={clsx(
                  'min-h-10 rounded-[var(--radius-sm)] px-4 text-sm font-semibold transition-colors',
                  category === key
                    ? 'bg-[var(--brand)] text-[var(--brand-foreground)]'
                    : 'bg-[var(--surface-alt)] text-[var(--text)] hover:bg-[var(--surface-strong)]',
                )}
              >
                {CATEGORY_LABELS[key]}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
            {previews.map(({ entry, figure }) => (
              <button
                key={entry.key}
                type="button"
                onClick={() => {
                  setData(createFigureFromCatalog(entry))
                  setSelectedId(null)
                  setPast([])
                  setFuture([])
                  setTool('select')
                  setStep('edit')
                }}
                className="group grid justify-items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-light)] bg-[var(--surface)] p-2 transition-colors hover:border-[var(--brand)] hover:bg-[var(--surface-alt)] focus-visible:outline-2 focus-visible:outline-[var(--info)]"
              >
                <FigureSvg data={figure} className="w-full" decorative />
                <span className="text-center text-[11px] font-semibold leading-4 text-[var(--text)]">{entry.label}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid items-start gap-3 lg:grid-cols-[1fr_16.5rem]">
          {/* ── canvas column */}
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border-light)] bg-[var(--surface-alt)] p-1" role="toolbar" aria-label="ابزارهای شکل">
              <CanvasToolButton label="انتخاب و جابه‌جایی (V)" active={tool === 'select'} onClick={() => setTool('select')}><MousePointer2 className="size-4" aria-hidden="true" /></CanvasToolButton>
              <CanvasToolButton label="متن — x، y، h، زاویه (T)" active={tool === 'text'} onClick={() => setTool('text')}><Type className="size-4" aria-hidden="true" /></CanvasToolButton>
              <CanvasToolButton label="خط — ساده، خط‌چین، فلش‌دار (L)" active={tool === 'line'} onClick={() => setTool('line')}><Slash className="size-4" aria-hidden="true" /></CanvasToolButton>
              <CanvasToolButton label="اندازه — ضلع، ارتفاع، شعاع (M)" active={tool === 'measure'} onClick={() => setTool('measure')}><Ruler className="size-4" aria-hidden="true" /></CanvasToolButton>
              <span className="mx-0.5 h-5 w-px bg-[var(--border-strong)]" aria-hidden="true" />
              {MARK_TOOLS.map((entry) => (
                <CanvasToolButton key={entry.tool} label={entry.label} active={tool === entry.tool} onClick={() => setTool(entry.tool)}>
                  <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">{entry.glyph}</svg>
                </CanvasToolButton>
              ))}
              <span className="mx-0.5 h-5 w-px bg-[var(--border-strong)]" aria-hidden="true" />
              <CanvasToolButton label="واگرد (Ctrl+Z)" disabled={past.length === 0} onClick={undo}><Undo2 className="size-4" aria-hidden="true" /></CanvasToolButton>
              <CanvasToolButton label="ازنو (Ctrl+Y)" disabled={future.length === 0} onClick={redo}><Redo2 className="size-4" aria-hidden="true" /></CanvasToolButton>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-light)] bg-[var(--surface-alt)] p-2">
              <svg
                ref={svgRef}
                viewBox={`0 0 ${FIGURE_VB_WIDTH} ${FIGURE_VB_HEIGHT}`}
                className="h-auto w-full select-none"
                style={{ touchAction: 'none' }}
                role="application"
                aria-label="بوم ویرایش شکل"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
              >
                <BaseShapeSvg base={data.base} ink={ink} fill={baseFill} />
                {data.elements.map((element) => (
                  <ElementSvg key={element.id} element={element} colors={colors} />
                ))}
                {draft && (
                  <line x1={draft.x1} y1={draft.y1} x2={draft.x2} y2={draft.y2}
                    stroke="#2563eb" strokeWidth={2} strokeDasharray="6 5" strokeLinecap="round" />
                )}
                {selected && <SelectionOverlay element={selected} />}
              </svg>
            </div>
            <p className="m-0 text-center text-[11px] text-[var(--text-muted)]">ابزار متن: روی بوم کلیک کنید · خط و اندازه: بکشید · Delete: حذف جزء انتخاب‌شده · Ctrl+D: تکثیر</p>
          </div>

          {/* ── properties column */}
          <aside className="grid gap-3">
            {selected ? (
              <div className="grid gap-2 rounded-[var(--radius-md)] border border-[var(--brand)] bg-[var(--surface)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm">{ELEMENT_TYPE_LABEL[selected.type]} انتخاب‌شده</strong>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={duplicateSelected} title="تکثیر (Ctrl+D)" aria-label="تکثیر جزء" className="min-h-8 min-w-8 rounded-[var(--radius-sm)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-alt)]"><Plus className="size-4" aria-hidden="true" /></button>
                    <button type="button" onClick={deleteSelected} title="حذف (Delete)" aria-label="حذف جزء" className="min-h-8 min-w-8 rounded-[var(--radius-sm)] p-1.5 text-[var(--danger)] hover:bg-[var(--surface-alt)]"><Trash2 className="size-4" aria-hidden="true" /></button>
                  </div>
                </div>

                {selected.type === 'text' && (
                  <>
                    <Field label="متن" htmlFor="geometry-text">
                      <input id="geometry-text" dir="auto" value={selected.text}
                        onChange={(event) => patchElementLive(selected.id, (element) => ({ ...element, type: 'text' as const, text: event.target.value } as GeometryElement))}
                        onFocus={armControl} onBlur={releaseControl}
                        className={controlClassName} placeholder="x، y، h، ۳۰°، …" />
                    </Field>
                    <Field label={`اندازهٔ فونت (${Math.round(selected.size)})`} htmlFor="geometry-text-size">
                      <input id="geometry-text-size" type="range" min={8} max={64} value={selected.size}
                        onChange={(event) => patchElementLive(selected.id, (element) => ({ ...element, type: 'text' as const, size: Number(event.target.value) } as GeometryElement))}
                        onPointerDown={armControl} onBlur={releaseControl}
                        className="w-full" />
                    </Field>
                    <Field label="چرخش (درجه)" htmlFor="geometry-text-rotation">
                      <input id="geometry-text-rotation" type="number" min={0} max={360} dir="ltr"
                        value={Math.round(selected.rotation)}
                        onChange={(event) => patchElement(selected.id, { rotation: clampNumber(Number(event.target.value) || 0, 0, 360) })}
                        className={controlClassName} />
                    </Field>
                  </>
                )}

                {selected.type === 'line' && (
                  <>
                    <Field label="نوع خط" htmlFor="geometry-line-dash">
                      <select id="geometry-line-dash" value={selected.dash}
                        onChange={(event) => patchElement(selected.id, { dash: event.target.value as 'solid' | 'dashed' | 'dotted' })}
                        className={controlClassName}>
                        <option value="solid">خط ممتد</option>
                        <option value="dashed">خط‌چین</option>
                        <option value="dotted">نقطه‌چین</option>
                      </select>
                    </Field>
                    <Field label="پیکان" htmlFor="geometry-line-arrow">
                      <select id="geometry-line-arrow" value={selected.arrow}
                        onChange={(event) => patchElement(selected.id, { arrow: event.target.value as 'none' | 'end' | 'both' })}
                        className={controlClassName}>
                        <option value="none">بدون پیکان</option>
                        <option value="end">یک پیکان (نیم‌خط)</option>
                        <option value="both">دو پیکان (خط)</option>
                      </select>
                    </Field>
                    <Field label={`ضخامت (${selected.strokeWidth})`} htmlFor="geometry-line-width">
                      <input id="geometry-line-width" type="range" min={1} max={12} value={selected.strokeWidth}
                        onChange={(event) => patchElementLive(selected.id, (element) => ({ ...element, type: 'line' as const, strokeWidth: Number(event.target.value) } as GeometryElement))}
                        onPointerDown={armControl} onBlur={releaseControl}
                        className="w-full" />
                    </Field>
                  </>
                )}

                {selected.type === 'measure' && (
                  <>
                    <Field label="برچسب اندازه" htmlFor="geometry-measure-label">
                      <input id="geometry-measure-label" dir="auto" value={selected.label}
                        onChange={(event) => patchElementLive(selected.id, (element) => ({ ...element, type: 'measure' as const, label: event.target.value } as GeometryElement))}
                        onFocus={armControl} onBlur={releaseControl}
                        className={controlClassName} placeholder="۵، x، h، r، …" />
                    </Field>
                    <Field label={`اندازهٔ متن (${selected.size})`} htmlFor="geometry-measure-size">
                      <input id="geometry-measure-size" type="range" min={8} max={36} value={selected.size}
                        onChange={(event) => patchElementLive(selected.id, (element) => ({ ...element, type: 'measure' as const, size: Number(event.target.value) } as GeometryElement))}
                        onPointerDown={armControl} onBlur={releaseControl}
                        className="w-full" />
                    </Field>
                  </>
                )}

                {selected.type === 'mark' && (
                  <>
                    <Field label={`اندازهٔ ${MARK_LABEL[selected.mark]} (${Math.round(selected.size)})`} htmlFor="geometry-mark-size">
                      <input id="geometry-mark-size" type="range" min={6} max={64} value={selected.size}
                        onChange={(event) => patchElementLive(selected.id, (element) => ({ ...element, type: 'mark' as const, size: Number(event.target.value) } as GeometryElement))}
                        onPointerDown={armControl} onBlur={releaseControl}
                        className="w-full" />
                    </Field>
                    <Field label="چرخش (درجه)" htmlFor="geometry-mark-rotation">
                      <input id="geometry-mark-rotation" type="number" min={0} max={360} dir="ltr"
                        value={Math.round(selected.rotation)}
                        onChange={(event) => patchElement(selected.id, { rotation: clampNumber(Number(event.target.value) || 0, 0, 360) })}
                        className={controlClassName} />
                    </Field>
                  </>
                )}

                {/* shared colour control for every element */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <label htmlFor="geometry-element-color" className="text-xs font-semibold">رنگ</label>
                  <input id="geometry-element-color" type="color" aria-label="رنگ جزء انتخاب‌شده"
                    value={selected.color === AUTO_COLOR ? (colors.ink === '#e8eaed' ? '#e8eaed' : '#111827') : selected.color}
                    onChange={(event) => patchElementLive(selected.id, (element) => ({ ...element, color: event.target.value } as GeometryElement))}
                    onPointerDown={armControl} onBlur={releaseControl}
                    className="h-9 w-12 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--border-light)] bg-transparent p-0.5" />
                  <button type="button" onClick={() => patchElement(selected.id, { color: AUTO_COLOR })} className="rounded-[var(--radius-sm)] border border-[var(--border-light)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--surface-alt)]">خودکار</button>
                </div>
              </div>
            ) : (
              <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--surface)] p-3 text-center text-xs text-[var(--text-secondary)]">
                چیزی انتخاب نشده است؛ روی یک جزء بزنید، یا با ابزارها اضافه کنید.
              </div>
            )}

            {/* ── base shape settings */}
            <div className="grid gap-2 rounded-[var(--radius-md)] border border-[var(--border-light)] bg-[var(--surface)] p-3">
              <strong className="text-sm">شکل پایه</strong>
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="geometry-stroke" className="text-xs font-semibold">رنگ خطوط</label>
                <input id="geometry-stroke" type="color" aria-label="رنگ خطوط شکل" value={ink}
                  onChange={(event) => applyArmed((figure) => ({ ...figure, base: { ...figure.base, stroke: event.target.value } }))}
                  onPointerDown={armControl} onBlur={releaseControl}
                  className="h-9 w-12 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--border-light)] bg-transparent p-0.5" />
                <button type="button" onClick={() => applyField((figure) => ({ ...figure, base: { ...figure.base, stroke: AUTO_COLOR } }))} className="rounded-[var(--radius-sm)] border border-[var(--border-light)] px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--surface-alt)]">خودکار</button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="geometry-fill-none" className="flex items-center gap-1 text-xs font-semibold">
                  <input id="geometry-fill-none" type="checkbox" checked={data.base.fill === 'none'}
                    onChange={(event) => applyField((figure) => ({ ...figure, base: { ...figure.base, fill: event.target.checked ? 'none' : AUTO_COLOR } }))} />
                  بدون پس‌زمینه
                </label>
                <input id="geometry-fill" type="color" aria-label="رنگ پس‌زمینه" disabled={data.base.fill === 'none'}
                  value={baseFill === 'none' ? '#e9edf3' : baseFill}
                  onChange={(event) => applyArmed((figure) => ({ ...figure, base: { ...figure.base, fill: event.target.value } }))}
                  onPointerDown={armControl} onBlur={releaseControl}
                  className="h-9 w-12 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--border-light)] bg-transparent p-0.5 disabled:opacity-40" />
              </div>
              <Field label={`ضخامت خطوط (${data.base.strokeWidth})`} htmlFor="geometry-stroke-width">
                <input id="geometry-stroke-width" type="range" min={1} max={8} value={data.base.strokeWidth}
                  onChange={(event) => applyArmed((figure) => ({ ...figure, base: { ...figure.base, strokeWidth: Number(event.target.value) } }))}
                  onPointerDown={armControl} onBlur={releaseControl}
                  className="w-full" />
              </Field>
              {data.base.kind === 'polygon' && (
                <Field label="تعداد ضلع‌های چندضلعی" htmlFor="geometry-polygon-sides">
                  <input id="geometry-polygon-sides" type="number" min={3} max={12} dir="ltr" value={data.base.sides}
                    onChange={(event) => applyField((figure) => ({ ...figure, base: { ...figure.base, sides: clampNumber(Math.round(Number(event.target.value) || 6), 3, 12) } }))}
                    className={controlClassName} />
                </Field>
              )}
              <Field label={`اندازهٔ شکل در مقاله (${Math.round(data.width)}px)`} htmlFor="geometry-width">
                <input id="geometry-width" type="range" min={MIN_FIGURE_WIDTH} max={MAX_FIGURE_WIDTH} step={10} value={data.width}
                  onChange={(event) => applyArmed((figure) => ({ ...figure, width: Number(event.target.value) }))}
                  onPointerDown={armControl} onBlur={releaseControl}
                  className="w-full" />
              </Field>
              {confirmReset ? (
                <div className="grid gap-1.5 rounded-[var(--radius-md)] border border-[var(--danger)] p-2">
                  <span className="text-[11px] font-semibold text-[var(--danger)]">همهٔ اجزای اضافه‌شده حذف شوند؟</span>
                  <div className="flex justify-end gap-1">
                    <button type="button" onClick={() => setConfirmReset(false)} className="min-h-8 rounded-[var(--radius-sm)] px-2 text-[11px]">انصراف</button>
                    <button type="button" onClick={resetFigure} className="min-h-8 rounded-[var(--radius-sm)] bg-[var(--danger)] px-2 text-[11px] font-bold text-white">بازنشانی</button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirmReset(true)} className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-light)] px-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-alt)]">
                  <RotateCcw aria-hidden="true" className="size-3.5" /> بازگرداندن شکل به حالت اولیه
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </Modal>
  )
}

const controlClassName =
  'min-h-10 w-full rounded-[var(--radius-sm)] border border-[var(--border-light)] bg-[var(--surface)] px-2 text-sm text-[var(--text)] focus:border-[var(--brand)] focus:outline-none'

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="grid gap-1 text-xs font-semibold text-[var(--text-secondary)]">
      <span>{label}</span>
      {children}
    </label>
  )
}

function CanvasToolButton({ label, active, disabled, onClick, children }: {
  label: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={clsx(
        'inline-flex min-h-9 min-w-9 items-center justify-center rounded-[var(--radius-sm)] p-1.5 transition-colors disabled:opacity-35',
        active ? 'bg-[var(--brand)] text-[var(--brand-foreground)]' : 'text-[var(--text)] hover:bg-[var(--surface-strong)]',
      )}
    >
      {children}
    </button>
  )
}

/** A dashed accent outline over the selected element — «clear selection outlines» without handle noise. */
function SelectionOverlay({ element }: { element: GeometryElement }) {
  const common = { stroke: '#2563eb', strokeWidth: 1.6, strokeDasharray: '5 4', fill: 'none' as const, pointerEvents: 'none' as const }
  switch (element.type) {
    case 'line':
    case 'measure':
      return <line x1={element.x1} y1={element.y1} x2={element.x2} y2={element.y2} {...common} />
    case 'text': {
      const width = Math.max(24, element.text.length * element.size * 0.62 + 10)
      return <rect x={element.x - width / 2} y={element.y - element.size * 0.75} width={width} height={element.size * 1.5} rx={4} {...common} />
    }
    case 'mark':
      return <circle cx={element.x} cy={element.y} r={Math.max(10, element.size * 0.85)} {...common} />
    default:
      return null
  }
}
