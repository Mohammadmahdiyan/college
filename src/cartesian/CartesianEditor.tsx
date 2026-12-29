import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowUpRight, Circle, CircleDot, Copy, Eraser, Eye, EyeOff, Hand, Hexagon, Magnet, Maximize, Minus, MousePointer2, PenTool, Pencil, Plus, Redo2, RotateCcw, Slash, Square, Trash2, Type, Undo2 } from 'lucide-react'
import { clsx } from 'clsx'
import { Button, Modal } from '../components/editor/ui'
import { checkboxClassName, controlClassName } from '../components/editor/ui.styles'
import {
  AUTO_COLOR,
  defaultFunction,
  defaultPoint,
  defaultShape,
  duplicateChartElement,
  normalizeChartData,
  sanitizeColor,
  type CartesianChartData,
  type ChartFunction,
  type ChartPoint,
  type ChartShape,
  type ChartView,
  type Coordinate,
  type FontFamily,
  type LineDash,
  type OriginPosition,
  type ShapeKind,
} from './model'
import { CartesianChart, type ChartTool, type NewShapeDraft, type ShapeUpdate } from './CartesianChart'
import { compileExpression, hasVisibleValues, sampleExpression } from './expression'
import { contentBounds, fitViewToBounds, formatNumber, zoomView, DEFAULT_SNAP, SNAP_STEP_OPTIONS, type SnapSettings } from './geometry'
import { darkChartTheme, lightChartTheme, useEffectiveDark } from './theme'
import { parseQuickInput, quickLineLabel } from './quickAdd'

const SNAP_STORAGE_KEY = 'college:cartesian-snap'

function loadSnapSettings(): SnapSettings {
  try {
    const parsed = JSON.parse(localStorage.getItem(SNAP_STORAGE_KEY) ?? '') as Partial<SnapSettings>
    const step = SNAP_STEP_OPTIONS.includes(parsed.step as (typeof SNAP_STEP_OPTIONS)[number]) ? (parsed.step as number) : DEFAULT_SNAP.step
    const radiusPx = typeof parsed.radiusPx === 'number' && Number.isFinite(parsed.radiusPx) ? Math.min(30, Math.max(4, parsed.radiusPx)) : DEFAULT_SNAP.radiusPx
    return { enabled: parsed.enabled !== false, step, radiusPx }
  } catch {
    return DEFAULT_SNAP
  }
}

type PanelTab = 'grid' | 'points' | 'shapes' | 'functions'

export interface CartesianEditorProps {
  open: boolean
  mode: 'insert' | 'edit'
  initialData: CartesianChartData
  onClose: () => void
  onSave: (data: CartesianChartData) => void
  onDelete?: () => void
}

const SHAPE_LABELS: Record<ShapeKind, string> = {
  segment: 'پاره‌خط',
  line: 'خط',
  ray: 'نیم‌خط',
  vector: 'بردار',
  polygon: 'چندضلعی',
  triangle: 'مثلث',
  rectangle: 'مستطیل',
  circle: 'دایره',
  parallel: 'موازی',
  perpendicular: 'عمود',
  curve: 'منحنی',
  bezier: 'منحنی Bézier',
  text: 'برچسب',
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-xs font-medium text-[var(--text-secondary)]">
      <span>{label}{hint ? <span className="font-normal text-[var(--muted)]"> — {hint}</span> : null}</span>
      {children}
    </label>
  )
}

function NumberInput({
  label,
  value,
  onChange,
  min = -1e5,
  max = 1e5,
  step = 1,
}: {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
}) {
  return (
    <Field label={label}>
      <input
        type="number"
        dir="ltr"
        className={controlClassName}
        value={Number.isFinite(value) ? value : 0}
        min={min}
        max={max}
        step={step}
        onChange={(event) => {
          const next = Number(event.target.value)
          if (Number.isFinite(next)) onChange(Math.min(max, Math.max(min, next)))
        }}
      />
    </Field>
  )
}

function TextInput({ label, value, onChange, dir = 'rtl', placeholder }: { label: string; value: string; onChange: (value: string) => void; dir?: 'rtl' | 'ltr'; placeholder?: string }) {
  return (
    <Field label={label}>
      <input
        type="text"
        dir={dir}
        className={controlClassName}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  )
}

function ColorInput({ label, value, onChange, disabled = false, displayValue }: { label: string; value: string; onChange: (value: string) => void; disabled?: boolean; displayValue?: string }) {
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : '#334155'
  return (
    <Field label={label}>
      <span className={clsx('flex items-center gap-2', disabled && 'opacity-60')}>
        <input
          type="color"
          aria-label={label}
          value={hex}
          disabled={disabled}
          onChange={(event) => onChange(sanitizeColor(event.target.value, hex))}
          className="h-10 w-12 shrink-0 cursor-pointer rounded border border-[var(--border-strong)] bg-[var(--surface)] disabled:cursor-not-allowed"
        />
        <input
          type="text"
          dir="ltr"
          aria-label={`${label} (کد رنگ)`}
          value={displayValue ?? value}
          readOnly={disabled}
          onChange={(event) => onChange(event.target.value)}
          className={controlClassName}
        />
      </span>
    </Field>
  )
}

/**
 * A colour that may either follow the site theme (stored as `auto`) or be a fixed user choice. The custom colour is
 * never rewritten by a theme switch; the user opts back into the theme with one checkbox.
 */
function ThemeColorInput({ label, value, fallback, onChange }: { label: string; value: string; fallback: string; onChange: (value: string) => void }) {
  const auto = value.trim().toLowerCase() === AUTO_COLOR
  const described = auto ? `${label} — دنبالهٔ تم` : label
  return (
    <div className="grid gap-1">
      <ColorInput
        label={described}
        value={auto ? fallback : value}
        displayValue={auto ? fallback : value}
        disabled={auto}
        onChange={(next) => onChange(sanitizeColor(next, fallback))}
      />
      <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
        <input
          type="checkbox"
          className={checkboxClassName}
          checked={auto}
          aria-label={`${label} — پیروی از تم`}
          onChange={(event) => onChange(event.target.checked ? AUTO_COLOR : fallback)}
        />
        <span>پیروی از تم (روشن/تیره)</span>
      </label>
    </div>
  )
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex min-h-9 items-center gap-2 text-sm text-[var(--text)]">
      <input type="checkbox" className={checkboxClassName} checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

function RangeInput({ label, value, onChange, min = 0, max = 1, step = 0.01 }: { label: string; value: number; onChange: (value: number) => void; min?: number; max?: number; step?: number }) {
  return (
    <Field label={`${label} (${Math.round(value * 100) / 100})`}>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-10 w-full accent-[var(--brand)]"
      />
    </Field>
  )
}

function SelectInput<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <Field label={label}>
      <select className={controlClassName} value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </Field>
  )
}

function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="grid gap-2 border-b border-[var(--border-light)] pb-3 last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <h3 className="m-0 text-sm font-bold text-[var(--text)]">{title}</h3>
        {actions}
      </div>
      {children}
    </section>
  )
}

export function CartesianEditor({ open, mode, initialData, onClose, onSave, onDelete }: CartesianEditorProps) {
  const [data, setData] = useState<CartesianChartData>(() => normalizeChartData(initialData))
  const dataRef = useRef(data)
  const pastRef = useRef<CartesianChartData[]>([])
  const futureRef = useRef<CartesianChartData[]>([])
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)
  const syncHistory = useCallback(() => {
    setCanUndo(pastRef.current.length > 0)
    setCanRedo(futureRef.current.length > 0)
  }, [])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const dragHistoryArmed = useRef(false)
  const [tab, setTab] = useState<PanelTab>('grid')
  const [tool, setTool] = useState<ChartTool>('select')
  const [notice, setNotice] = useState<string | null>(null)
  const [snap, setSnap] = useState<SnapSettings>(loadSnapSettings)
  const [quickInput, setQuickInput] = useState('')
  const [quickError, setQuickError] = useState<string | null>(null)
  const [confirmClearAll, setConfirmClearAll] = useState(false)
  const dark = useEffectiveDark()
  const chartTheme = dark ? darkChartTheme : lightChartTheme
  const initialView = useRef<ChartView>(normalizeChartData(initialData).view)

  useEffect(() => {
    try {
      localStorage.setItem(SNAP_STORAGE_KEY, JSON.stringify(snap))
    } catch {
      // Storage can be unavailable (private mode); snap still works for the session.
    }
  }, [snap])

  useEffect(() => {
    dataRef.current = data
  }, [data])

  const apply = useCallback((updater: (current: CartesianChartData) => CartesianChartData, record = true) => {
    const previous = dataRef.current
    const next = updater(previous)
    if (next === previous) return
    if (record) {
      pastRef.current = [...pastRef.current.slice(-79), previous]
      futureRef.current = []
      syncHistory()
    }
    dataRef.current = next
    setData(next)
  }, [syncHistory])

  const remember = useCallback(() => {
    pastRef.current = [...pastRef.current.slice(-79), dataRef.current]
    futureRef.current = []
    syncHistory()
  }, [syncHistory])

  const undo = useCallback(() => {
    const items = pastRef.current
    if (!items.length) return
    const previous = items[items.length - 1]
    pastRef.current = items.slice(0, -1)
    futureRef.current = [dataRef.current, ...futureRef.current].slice(0, 80)
    dataRef.current = previous
    setData(previous)
    syncHistory()
  }, [syncHistory])

  const redo = useCallback(() => {
    const items = futureRef.current
    if (!items.length) return
    const next = items[0]
    futureRef.current = items.slice(1)
    pastRef.current = [...pastRef.current.slice(-79), dataRef.current]
    dataRef.current = next
    setData(next)
    syncHistory()
  }, [syncHistory])

  const selectedPoint = data.points.find((point) => point.id === selectedId) ?? null
  const selectedShape = data.shapes.find((shape) => shape.id === selectedId) ?? null
  const selectedFunction = data.functions.find((item) => item.id === selectedId) ?? null

  const updatePoint = useCallback((id: string, patch: Partial<ChartPoint>) => {
    apply((current) => ({
      ...current,
      points: current.points.map((point) => (point.id === id ? { ...point, ...patch } : point)),
    }))
  }, [apply])

  const updateShape = useCallback((id: string, patch: Partial<ChartShape>) => {
    apply((current) => ({
      ...current,
      shapes: current.shapes.map((shape) => (shape.id === id ? { ...shape, ...patch } : shape)),
    }))
  }, [apply])

  const updateFunction = useCallback((id: string, patch: Partial<ChartFunction>) => {
    apply((current) => ({
      ...current,
      functions: current.functions.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }))
  }, [apply])

  /** Anchor editing in the panel that also translates the bezier handles, so dragging never distorts the curve. */
  const moveShapeAnchor = (shape: ChartShape, index: number, axis: 'x' | 'y', value: number) => {
    const previous = shape.points[index]
    if (!previous) return
    const target = { ...previous, [axis]: value }
    const delta = { x: target.x - previous.x, y: target.y - previous.y }
    const points = shape.points.map((point, itemIndex) => (itemIndex === index ? target : point))
    const handles = shape.handles?.map((handle, itemIndex) => (itemIndex === index
      ? {
          in: handle.in ? { x: handle.in.x + delta.x, y: handle.in.y + delta.y } : null,
          out: handle.out ? { x: handle.out.x + delta.x, y: handle.out.y + delta.y } : null,
        }
      : handle))
    updateShape(shape.id, { points, ...(handles ? { handles } : {}) })
  }

  const addPoint = useCallback((at: Coordinate = { x: 0, y: 0 }) => {
    let newId = ''
    apply((current) => {
      const point = defaultPoint(current.points, at)
      newId = point.id
      return { ...current, points: [...current.points, point] }
    })
    setSelectedId(newId)
    setTab('points')
  }, [apply])

  const addShape = useCallback((kind: ShapeKind) => {
    let newId = ''
    apply((current) => {
      const shape = defaultShape(kind, current.shapes)
      newId = shape.id
      return { ...current, shapes: [...current.shapes, shape] }
    })
    setSelectedId(newId)
    setTab('shapes')
  }, [apply])

  const addFunction = useCallback(() => {
    let newId = ''
    apply((current) => {
      const item = defaultFunction(current.functions)
      newId = item.id
      return { ...current, functions: [...current.functions, item] }
    })
    setSelectedId(newId)
    setTab('functions')
  }, [apply])

  const deleteElement = useCallback((id: string) => {
    apply((current) => {
      const exists = current.points.some((item) => item.id === id) || current.shapes.some((item) => item.id === id) || current.functions.some((item) => item.id === id)
      if (!exists) return current
      return {
        ...current,
        points: current.points.filter((point) => point.id !== id),
        shapes: current.shapes.filter((shape) => shape.id !== id),
        functions: current.functions.filter((item) => item.id !== id),
      }
    })
    setSelectedId((current) => (current === id ? null : current))
  }, [apply])

  const deleteSelected = useCallback(() => {
    if (!selectedId) return
    deleteElement(selectedId)
  }, [deleteElement, selectedId])

  const clearAllElements = useCallback(() => {
    apply((current) => {
      if (!current.points.length && !current.shapes.length && !current.functions.length) return current
      return { ...current, points: [], shapes: [], functions: [] }
    })
    setSelectedId(null)
    setConfirmClearAll(false)
    setNotice('همهٔ عناصر رسم‌شده حذف شدند؛ با پس‌وگرد قابل بازگشت است.')
  }, [apply])

  /** The typed box: (2, 3) → a point, x = 1 → a vertical line, y = 2 → a horizontal line, everything else → a function. */
  const submitQuickAdd = useCallback((event?: FormEvent) => {
    event?.preventDefault()
    const parsed = parseQuickInput(quickInput)
    if (!parsed.ok) {
      setQuickError(parsed.error)
      return
    }
    let newId = ''
    let nextTab: PanelTab = 'shapes'
    apply((current) => {
      if (parsed.kind === 'point') {
        const point = defaultPoint(current.points, { x: parsed.x, y: parsed.y })
        newId = point.id
        nextTab = 'points'
        return { ...current, points: [...current.points, point] }
      }
      if (parsed.kind === 'vertical-line' || parsed.kind === 'horizontal-line') {
        const at = parsed.at
        const shape = defaultShape('line', current.shapes)
        shape.points = parsed.kind === 'vertical-line'
          ? [{ x: at, y: 0 }, { x: at, y: 1 }]
          : [{ x: 0, y: at }, { x: 1, y: at }]
        shape.label = `${parsed.kind === 'vertical-line' ? 'x' : 'y'} = ${quickLineLabel(at)}`
        newId = shape.id
        nextTab = 'shapes'
        return { ...current, shapes: [...current.shapes, shape] }
      }
      const item = defaultFunction(current.functions)
      item.expression = parsed.expression
      newId = item.id
      nextTab = 'functions'
      return { ...current, functions: [...current.functions, item] }
    })
    setSelectedId(newId)
    setTab(nextTab)
    setQuickInput('')
    setQuickError(null)
    setNotice('عنصر جدید اضافه و انتخاب شد.')
  }, [apply, quickInput])

  const onCanvasClick = useCallback((point: Coordinate) => {
    // The point tool places points on click; every other drawing tool is handled inside the canvas itself.
    if (tool === 'point') addPoint(point)
  }, [tool, addPoint])

  /** A finished on-canvas drawing (line, rect, circle, polygon, bezier, freehand stroke, text) becomes a shape. */
  const onDrawComplete = useCallback((draft: NewShapeDraft) => {
    let newId = ''
    apply((current) => {
      const shape = defaultShape(draft.kind, current.shapes)
      const patched: ChartShape = {
        ...shape,
        points: draft.points.map((point) => ({ ...point })),
      }
      if (draft.radius !== undefined) patched.radius = draft.radius
      if (draft.handles) patched.handles = draft.handles.map((handle) => ({ in: handle.in ? { ...handle.in } : null, out: handle.out ? { ...handle.out } : null }))
      if (draft.closed !== undefined) patched.closed = draft.closed
      if (draft.text !== undefined) patched.text = draft.text
      newId = patched.id
      return { ...current, shapes: [...current.shapes, patched] }
    })
    setSelectedId(newId)
    setTab('shapes')
    setNotice(draft.kind === 'text' ? 'برچسب اضافه شد؛ متن آن را در پنل کنارش بنویسید.' : 'شکل رسم شد و انتخاب شد.')
  }, [apply])

  /** Drags on the canvas edit shapes live: remember() once at start, then apply without recording. */
  const onShapeUpdate = useCallback((id: string, update: ShapeUpdate, phase: 'start' | 'move' | 'end') => {
    if (phase === 'start') {
      // Arm the history push but do NOT snapshot yet: a bare click must not pollute the undo stack.
      dragHistoryArmed.current = true
      setSelectedId(id)
      return
    }
    if (phase === 'end') {
      dragHistoryArmed.current = false
      return
    }
    if (!update.points && !update.handles && update.radius === undefined) return
    if (dragHistoryArmed.current) {
      remember()
      dragHistoryArmed.current = false
    }
    apply((current) => ({
      ...current,
      shapes: current.shapes.map((shape) => (shape.id === id
        ? {
            ...shape,
            ...(update.points ? { points: update.points } : {}),
            ...(update.handles ? { handles: update.handles } : {}),
            ...(update.radius !== undefined ? { radius: update.radius } : {}),
          }
        : shape)),
    }), false)
  }, [apply, remember])

  /** Photoshop-style duplicate (Ctrl+D): the copy is selected right after. */
  const duplicateSelected = useCallback(() => {
    if (!selectedId) return
    let newId = ''
    apply((current) => {
      const result = duplicateChartElement(current, selectedId)
      if (!result) return current
      newId = result.newId
      return result.data
    })
    if (newId) {
      setSelectedId(newId)
      setNotice('یک کپی از عنصر ساخته و انتخاب شد.')
    }
  }, [apply, selectedId])

  /** Frame every drawn element; functions are not included (they have their own legend/labels). */
  const fitElementsInView = useCallback(() => {
    apply((current) => {
      const bounds = contentBounds(current)
      if (!bounds) {
        setNotice('عنصری برای جا دادن وجود ندارد.')
        return current
      }
      return { ...current, view: fitViewToBounds(bounds) }
    })
  }, [apply])

  const onPointChange = useCallback((id: string, x: number, y: number, phase: 'start' | 'move' | 'end') => {
    if (phase === 'start') {
      dragHistoryArmed.current = true
      setSelectedId(id)
      return
    }
    if (phase === 'end') {
      dragHistoryArmed.current = false
      return
    }
    if (dragHistoryArmed.current) {
      remember()
      dragHistoryArmed.current = false
    }
    apply((current) => ({
      ...current,
      points: current.points.map((point) => (point.id === id ? { ...point, x, y } : point)),
    }), false)
  }, [apply, remember])

  const changeView = useCallback((view: ChartView, record = false) => {
    apply((current) => ({ ...current, view }), record)
  }, [apply])

  const selectElement = useCallback((id: string | null) => {
    setSelectedId(id)
    if (!id) return
    if (id.startsWith('point')) setTab('points')
    else if (id.startsWith('shape')) setTab('shapes')
    else if (id.startsWith('function')) setTab('functions')
  }, [])

  /**
   * Global shortcuts for the open editor. Listening on the document (capture) is deliberate: when the Delete or Undo
   * toolbar button becomes disabled after its action, Chromium drops focus to <body>, and a div-scoped handler would
   * silently stop seeing the keys. Typing into a field never triggers history shortcuts.
   */
  useEffect(() => {
    if (!open) return undefined
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing = !!target && (target.matches('input, textarea, select') || target.isContentEditable)
      const ctrl = event.ctrlKey || event.metaKey
      const key = event.key.toLowerCase()
      if (ctrl && key === 'z') {
        if (typing) return
        event.preventDefault()
        event.stopPropagation()
        if (event.shiftKey) redo()
        else undo()
        return
      }
      if (ctrl && key === 'y') {
        if (typing) return
        event.preventDefault()
        event.stopPropagation()
        redo()
        return
      }
      if (ctrl && key === 'd') {
        if (typing) return
        if (!selectedId) return
        event.preventDefault()
        event.stopPropagation()
        duplicateSelected()
        return
      }
      if (!typing && event.key === 'Escape') {
        if (selectedId) {
          event.preventDefault()
          setSelectedId(null)
        }
        return
      }
      if (!typing && !ctrl && !event.metaKey && !event.altKey) {
        const toolShortcuts: Record<string, ChartTool> = {
          v: 'select', h: 'pan', n: 'point', l: 'line', s: 'segment', r: 'ray',
          p: 'pen', b: 'freehand', m: 'rectangle', c: 'circle', g: 'polygon', t: 'text', e: 'erase',
        }
        const shortcut = toolShortcuts[key]
        if (shortcut) {
          event.preventDefault()
          setTool(shortcut)
          setNotice(null)
          return
        }
      }
      if (!typing && (event.key === 'Delete' || event.key === 'Backspace')) {
        if (!selectedId) return
        event.preventDefault()
        event.stopPropagation()
        deleteSelected()
      }
    }
    document.addEventListener('keydown', handler, true)
    return () => document.removeEventListener('keydown', handler, true)
  }, [open, undo, redo, deleteSelected, selectedId, duplicateSelected])

  const save = () => {
    const normalized = normalizeChartData(dataRef.current)
    if (normalized.view.xMax <= normalized.view.xMin || normalized.view.yMax <= normalized.view.yMin) {
      setNotice('بازهٔ محورها معتبر نیست.')
      return
    }
    onSave(normalized)
  }

  const chartHint = tool === 'point'
    ? 'برای افزودن نقطه روی نمودار کلیک کنید.'
    : tool === 'line' || tool === 'segment' || tool === 'ray'
      ? 'با دو کلیک دو سر خط را مشخص کنید؛ Esc لغو می‌کند.'
      : tool === 'rectangle' || tool === 'circle'
        ? 'روی نمودار بکشید تا اندازهٔ شکل مشخص شود.'
        : tool === 'polygon'
          ? 'رئوس را با کلیک مشخص کنید؛ با کلیک روی نقطهٔ اول یا Enter ببندید؛ Esc لغو می‌کند.'
          : tool === 'pen'
            ? 'کلیک = رأس گوشه‌دار، کلیک و درگ = رأس صاف با دستهٔ کنترل؛ کلیک روی رأس اول مسیر را می‌بندد؛ Enter پایان، Esc لغو.'
            : tool === 'freehand'
              ? 'روی نمودار بکشید؛ رها کردن، منحنی را می‌سازد.'
              : tool === 'text'
                ? 'روی نمودار کلیک کنید تا برچسب اضافه شود.'
                : tool === 'erase'
                  ? 'روی هر عنصر کلیک کنید تا حذف شود.'
                  : 'هر عنصری را انتخاب کنید و لبه‌ها/رئوس آن را بکشید؛ Delete حذف می‌کند، Ctrl+D کپی می‌سازد.'

  const tabs: { id: PanelTab; label: string }[] = [
    { id: 'grid', label: 'شبکه و محور' },
    { id: 'points', label: `نقطه‌ها (${data.points.length})` },
    { id: 'shapes', label: `شکل‌ها (${data.shapes.length})` },
    { id: 'functions', label: `توابع (${data.functions.length})` },
  ]

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'insert' ? 'دستگاه مختصات — نمودار جدید' : 'دستگاه مختصات — ویرایش نمودار'}
      className="md-cartesian-dialog"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            {notice && <span role="status">{notice}</span>}
            {mode === 'edit' && onDelete && (
              <Button type="button" variant="ghost" onClick={onDelete} icon={<Trash2 aria-hidden="true" className="size-4" />}>حذف نمودار</Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>انصراف</Button>
            <Button type="button" variant="primary" onClick={save}>
              {mode === 'insert' ? 'درج نمودار' : 'ذخیرهٔ تغییرها'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="grid gap-4" dir="rtl">
        <div className="flex flex-wrap items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border-light)] bg-[var(--surface-alt)] p-1" role="toolbar" aria-label="ابزارهای نمودار">
          {([
            { dividerBefore: false, tools: [
              { value: 'select', aria: 'ابزار انتخاب', title: 'انتخاب (V)', Icon: MousePointer2 },
              { value: 'pan', aria: 'ابزار جابه‌جایی', title: 'جابه‌جایی (H)', Icon: Hand },
            ] },
            { dividerBefore: true, tools: [
              { value: 'point', aria: 'ابزار نقطه', title: 'نقطه (N)', Icon: CircleDot },
              { value: 'line', aria: 'ابزار خط', title: 'خط بی‌نهایت (L)', Icon: Slash },
              { value: 'segment', aria: 'ابزار پاره‌خط', title: 'پاره‌خط (S)', Icon: Minus },
              { value: 'ray', aria: 'ابزار نیم‌خط', title: 'نیم‌خط (R)', Icon: ArrowUpRight },
              { value: 'pen', aria: 'ابزار قلم', title: 'قلم Bézier — کلیک رأس گوشه‌دار، کلیک+درگ رأس صاف (P)', Icon: PenTool },
              { value: 'freehand', aria: 'ابزار رسم آزاد', title: 'رسم آزاد (B)', Icon: Pencil },
            ] },
            { dividerBefore: true, tools: [
              { value: 'rectangle', aria: 'ابزار مستطیل', title: 'مستطیل (M)', Icon: Square },
              { value: 'circle', aria: 'ابزار دایره', title: 'دایره (C)', Icon: Circle },
              { value: 'polygon', aria: 'ابزار چندضلعی', title: 'چندضلعی (G)', Icon: Hexagon },
              { value: 'text', aria: 'ابزار برچسب', title: 'برچسب متنی (T)', Icon: Type },
            ] },
            { dividerBefore: true, tools: [
              { value: 'erase', aria: 'ابزار پاک‌کن', title: 'پاک‌کن — کلیک روی هر عنصر حذف می‌کند (E)', Icon: Eraser },
            ] },
          ] as const).map((group, groupIndex) => (
            <span key={groupIndex} className="flex items-center gap-1">
              {group.dividerBefore && <span className="mx-0.5 h-5 w-px bg-[var(--border-light)]" aria-hidden="true" />}
              {group.tools.map(({ value, aria, title, Icon }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={tool === value}
                  aria-label={aria}
                  data-tool={value}
                  title={title}
                  onClick={() => { setTool(value as ChartTool); setNotice(null) }}
                  className={clsx('inline-flex size-9 items-center justify-center rounded-[var(--radius-sm)] hover:bg-[var(--surface)]', tool === value ? 'bg-[var(--brand)] text-[var(--brand-contrast)] hover:bg-[var(--brand)]' : '')}
                >
                  <Icon aria-hidden="true" className="size-4" />
                </button>
              ))}
            </span>
          ))}
          <button
            type="button"
            aria-label="گیرش شبکه (Snap)"
            title="گیرش شبکه: جذب موس به نزدیک‌ترین نقطهٔ شبکه"
            aria-pressed={snap.enabled}
            data-snap-toggle="true"
            onClick={() => setSnap((current) => ({ ...current, enabled: !current.enabled }))}
            className={clsx('inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-sm)] px-2 text-xs', snap.enabled ? 'bg-[var(--brand)] text-[var(--brand-contrast)]' : 'hover:bg-[var(--surface)]')}
          >
            <Magnet aria-hidden="true" className="size-4" /> گیرش
          </button>
          <span className="mx-1 h-5 w-px bg-[var(--border-light)]" aria-hidden="true" />
          <button type="button" aria-label="جا دادن عناصر در نما" title="جا دادن همهٔ عناصر در نما" onClick={fitElementsInView} className="inline-flex size-9 items-center justify-center rounded-[var(--radius-sm)] hover:bg-[var(--surface)]">
            <Maximize aria-hidden="true" className="size-4" />
          </button>
          <button type="button" aria-label="بزرگ‌نمایی" title="بزرگ‌نمایی" onClick={() => apply((current) => ({ ...current, view: zoomView(current.view, 0.8) }))} className="min-h-9 rounded-[var(--radius-sm)] px-2 text-xs hover:bg-[var(--surface)]">＋</button>
          <button type="button" aria-label="کوچک‌نمایی" title="کوچک‌نمایی" onClick={() => apply((current) => ({ ...current, view: zoomView(current.view, 1.25) }))} className="min-h-9 rounded-[var(--radius-sm)] px-2 text-xs hover:bg-[var(--surface)]">−</button>
          <button type="button" aria-label="بازنشانی نما" title="بازنشانی نما" onClick={() => apply((current) => ({ ...current, view: initialView.current }))} className="inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-sm)] px-2 text-xs hover:bg-[var(--surface)]">
            <RotateCcw aria-hidden="true" className="size-3.5" /> نما
          </button>
          <button type="button" aria-label="پس‌وگرد" title="پس‌وگرد (Ctrl+Z)" disabled={!canUndo} onClick={undo} className="inline-flex size-9 items-center justify-center rounded-[var(--radius-sm)] hover:bg-[var(--surface)] disabled:opacity-35">
            <Undo2 aria-hidden="true" className="size-4" />
          </button>
          <button type="button" aria-label="جلوگرد" title="جلوگرد (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo} className="inline-flex size-9 items-center justify-center rounded-[var(--radius-sm)] hover:bg-[var(--surface)] disabled:opacity-35">
            <Redo2 aria-hidden="true" className="size-4" />
          </button>
          <button type="button" aria-label="حذف انتخاب‌شده" title="حذف انتخاب‌شده" disabled={!selectedId} onClick={deleteSelected} className="ms-auto inline-flex size-9 items-center justify-center rounded-[var(--radius-sm)] text-[var(--danger)] hover:bg-[var(--surface)] disabled:opacity-35">
            <Trash2 aria-hidden="true" className="size-4" />
          </button>
        </div>

        <form onSubmit={submitQuickAdd} className="grid gap-1 rounded-[var(--radius-md)] border border-[var(--border-light)] bg-[var(--surface-alt)] p-2" data-quick-add-form="true">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="cartesian-quick-add" className="shrink-0 text-xs font-bold text-[var(--text)]">ورود سریع</label>
            <input
              id="cartesian-quick-add"
              type="text"
              dir="ltr"
              autoComplete="off"
              spellCheck={false}
              className={clsx(controlClassName, 'min-w-40 flex-1 font-mono')}
              placeholder="y = 2x + 3   ·   (2, 3)   ·   x = 1   ·   y = 2"
              aria-label="ورود سریع: مختصات نقطه، خط یا تابع"
              aria-invalid={quickError ? 'true' : undefined}
              value={quickInput}
              onChange={(event) => { setQuickInput(event.target.value); setQuickError(null) }}
            />
            <Button type="submit" size="sm" variant="secondary" icon={<Plus aria-hidden="true" className="size-4" />}>افزودن</Button>
          </div>
          {quickError ? <p role="alert" className="m-0 text-xs text-[var(--danger)]">{quickError}</p> : (
            <p className="m-0 text-[11px] leading-5 text-[var(--text-secondary)]">مختصات نقطه مثل <span dir="ltr" className="font-mono">(2, 3)</span>، خط عمودی مثل <span dir="ltr" className="font-mono">x = 1</span>، خط افقی مثل <span dir="ltr" className="font-mono">y = 2</span> یا یک تابع مثل <span dir="ltr" className="font-mono">y = x^2</span> را تایپ کنید و Enter بزنید؛ هر عبارت به‌عنوان یک عنصر مستقل به نمودار اضافه می‌شود.</p>
          )}
        </form>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="grid gap-2">
            <CartesianChart
              data={data}
              editable
              selectedId={selectedId}
              tool={tool}
              onSelect={selectElement}
              onPointChange={onPointChange}
              onShapeUpdate={onShapeUpdate}
              onDrawComplete={onDrawComplete}
              onViewChange={(view) => changeView(view, false)}
              onCanvasClick={onCanvasClick}
              onDeleteElement={deleteElement}
              onClearAll={() => setConfirmClearAll(true)}
              snap={snap}
              label="پیش‌نمایش زندهٔ دستگاه مختصات"
            />
            <p className="m-0 text-xs text-[var(--text-secondary)]" role="status">{chartHint}{selectedId ? ' یک عنصر انتخاب شده است.' : ''}</p>
          </div>

          <div className="grid min-w-0 gap-3 rounded-[var(--radius-md)] border border-[var(--border-light)] bg-[var(--surface)] p-2">
            <div className="flex flex-wrap gap-1" role="tablist" aria-label="تنظیمات دستگاه مختصات">
              {tabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.id}
                  onClick={() => setTab(item.id)}
                  className={clsx('min-h-9 rounded-[var(--radius-sm)] px-2 text-xs', tab === item.id ? 'bg-[var(--brand)] text-[var(--brand-contrast)]' : 'bg-[var(--surface-alt)] hover:bg-[var(--border-light)]')}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="max-h-[54vh] min-h-[22rem] overflow-y-auto pe-1">
              {tab === 'grid' && (
                <div className="grid gap-3">
                  <Section title="شبکه">
                    <Toggle label="نمایش شبکه" checked={data.grid.visible} onChange={(value) => apply((current) => ({ ...current, grid: { ...current.grid, visible: value } }))} />
                    <RangeInput label="شفافیت شبکه" value={data.grid.opacity} onChange={(value) => apply((current) => ({ ...current, grid: { ...current.grid, opacity: value } }))} />
                    <div className="grid grid-cols-2 gap-2">
                      <SelectInput label="فاصلهٔ خطوط شبکه" value={String(data.grid.step)} options={[{ value: '0.5', label: '۰٫۵' }, { value: '1', label: '۱' }, { value: '2', label: '۲' }, { value: '5', label: '۵' }]} onChange={(value) => apply((current) => ({ ...current, grid: { ...current.grid, step: Number(value) } }))} />
                      <NumberInput label="ضخامت خط شبکه" value={data.grid.width} min={0.25} max={8} step={0.25} onChange={(value) => apply((current) => ({ ...current, grid: { ...current.grid, width: value } }))} />
                    </div>
                    <ThemeColorInput label="رنگ شبکه" value={data.grid.color} fallback={chartTheme.grid} onChange={(value) => apply((current) => ({ ...current, grid: { ...current.grid, color: value } }))} />
                  </Section>

                  <Section title="گیرش (Snap)">
                    <Toggle label="جذب موس به نقاط شبکه" checked={snap.enabled} onChange={(value) => setSnap((current) => ({ ...current, enabled: value }))} />
                    <div className="grid grid-cols-2 gap-2">
                      <SelectInput label="گام شبکه" value={String(snap.step)} options={SNAP_STEP_OPTIONS.map((value) => ({ value: String(value), label: String(value) }))} onChange={(value) => setSnap((current) => ({ ...current, step: Number(value) }))} />
                      <NumberInput label="شعاع جذب (پیکسل)" value={snap.radiusPx} min={4} max={30} step={1} onChange={(value) => setSnap((current) => ({ ...current, radiusPx: value }))} />
                    </div>
                    <p className="m-0 text-xs leading-5 text-[var(--text-secondary)]">وقتی نشانگر به یک نقطهٔ شبکه نزدیک شود، به‌صورت خودکار به آن جذب می‌شود؛ خارج از شعاع جذب، حرکت آزاد است. شعاع جذب بر اساس فاصلهٔ واقعی روی صفحه محاسبه می‌شود، بنابراین با تغییر بزرگ‌نمایی هم درست می‌ماند.</p>
                  </Section>

                  <Section
                    title="بازهٔ محورها"
                    actions={<button type="button" className="text-xs text-[var(--info)] underline" onClick={() => apply((current) => ({ ...current, view: initialView.current }))}>بازنشانی نما</button>}
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <NumberInput label="X از" value={data.view.xMin} step={0.5} onChange={(value) => apply((current) => ({ ...current, view: { ...current.view, xMin: value, xMax: Math.max(value + 0.5, current.view.xMax) } }))} />
                      <NumberInput label="X تا" value={data.view.xMax} step={0.5} onChange={(value) => apply((current) => ({ ...current, view: { ...current.view, xMax: value, xMin: Math.min(value - 0.5, current.view.xMin) } }))} />
                      <NumberInput label="Y از" value={data.view.yMin} step={0.5} onChange={(value) => apply((current) => ({ ...current, view: { ...current.view, yMin: value, yMax: Math.max(value + 0.5, current.view.yMax) } }))} />
                      <NumberInput label="Y تا" value={data.view.yMax} step={0.5} onChange={(value) => apply((current) => ({ ...current, view: { ...current.view, yMax: value, yMin: Math.min(value - 0.5, current.view.yMin) } }))} />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <SelectInput label="گام شماره‌ها" value={String(data.axes.tickStep)} options={[{ value: '0.5', label: '۰٫۵' }, { value: '1', label: '۱' }, { value: '2', label: '۲' }, { value: '5', label: '۵' }]} onChange={(value) => apply((current) => ({ ...current, axes: { ...current.axes, tickStep: Number(value) } }))} />
                      <NumberInput label="اندازهٔ شماره‌ها" value={data.axes.tickSize} min={8} max={24} onChange={(value) => apply((current) => ({ ...current, axes: { ...current.axes, tickSize: value } }))} />
                    </div>
                    <Toggle label="نمایش اعداد محورها" checked={data.axes.showTicks} onChange={(value) => apply((current) => ({ ...current, axes: { ...current.axes, showTicks: value } }))} />
                    <div className="flex flex-wrap gap-3">
                      <Toggle label="سمت مثبت" checked={data.axes.positiveTicks} onChange={(value) => apply((current) => ({ ...current, axes: { ...current.axes, positiveTicks: value } }))} />
                      <Toggle label="سمت منفی" checked={data.axes.negativeTicks} onChange={(value) => apply((current) => ({ ...current, axes: { ...current.axes, negativeTicks: value } }))} />
                    </div>
                  </Section>

                  <Section title="محورها">
                    <div className="grid grid-cols-2 gap-2">
                      <ThemeColorInput label="رنگ محور X" value={data.axes.colorX} fallback={chartTheme.axis} onChange={(value) => apply((current) => ({ ...current, axes: { ...current.axes, colorX: value } }))} />
                      <ThemeColorInput label="رنگ محور Y" value={data.axes.colorY} fallback={chartTheme.axis} onChange={(value) => apply((current) => ({ ...current, axes: { ...current.axes, colorY: value } }))} />
                    </div>
                    <NumberInput label="ضخامت محورها" value={data.axes.width} min={0.25} max={8} step={0.25} onChange={(value) => apply((current) => ({ ...current, axes: { ...current.axes, width: value } }))} />
                    <div className="grid grid-cols-2 gap-2">
                      <Toggle label="پیکان محورها" checked={data.axes.arrows} onChange={(value) => apply((current) => ({ ...current, axes: { ...current.axes, arrows: value } }))} />
                      <Toggle label="نام X و Y" checked={data.axes.names} onChange={(value) => apply((current) => ({ ...current, axes: { ...current.axes, names: value } }))} />
                      <Toggle label="خطوط راهنما" checked={data.axes.helperLines} onChange={(value) => apply((current) => ({ ...current, axes: { ...current.axes, helperLines: value } }))} />
                    </div>
                  </Section>

                  <Section title="نمایش">
                    <div className="grid grid-cols-2 gap-2">
                      <ThemeColorInput label="پس‌زمینه" value={data.display.background} fallback={chartTheme.background} onChange={(value) => apply((current) => ({ ...current, display: { ...current.display, background: value } }))} />
                      <NumberInput label="اندازهٔ قلم" value={data.display.fontSize} min={8} max={24} onChange={(value) => apply((current) => ({ ...current, display: { ...current.display, fontSize: value } }))} />
                    </div>
                    <SelectInput<FontFamily> label="قلم نمودار" value={data.display.fontFamily} options={[{ value: 'sans', label: 'بدون دندانه' }, { value: 'serif', label: 'دندانه‌دار' }, { value: 'mono', label: 'مونو' }]} onChange={(value) => apply((current) => ({ ...current, display: { ...current.display, fontFamily: value } }))} />
                    <div className="flex flex-wrap gap-3">
                      <Toggle label="شمارهٔ ربع‌ها" checked={data.display.showQuadrants} onChange={(value) => apply((current) => ({ ...current, display: { ...current.display, showQuadrants: value } }))} />
                      <Toggle label="راهنمای توابع" checked={data.display.showLegend} onChange={(value) => apply((current) => ({ ...current, display: { ...current.display, showLegend: value } }))} />
                      <Toggle label="مختصات نشانگر" checked={data.display.showCursor} onChange={(value) => apply((current) => ({ ...current, display: { ...current.display, showCursor: value } }))} />
                      <Toggle label="نمایش مبدأ" checked={data.display.showOrigin} onChange={(value) => apply((current) => ({ ...current, display: { ...current.display, showOrigin: value } }))} />
                    </div>
                    <SelectInput<OriginPosition> label="جای برچسب مبدأ" value={data.display.originPosition} options={[{ value: 'sw', label: 'پایین چپ' }, { value: 'se', label: 'پایین راست' }, { value: 'nw', label: 'بالا چپ' }, { value: 'ne', label: 'بالا راست' }]} onChange={(value) => apply((current) => ({ ...current, display: { ...current.display, originPosition: value } }))} />
                  </Section>

                  <Section title="بازنشانی">
                    <p className="m-0 text-xs text-[var(--text-secondary)]">همهٔ نقطه‌ها، شکل‌ها، توابع و تنظیمات به حالت آغازین برمی‌گردند؛ با «پس‌وگرد» می‌توانید برگردید.</p>
                    <Button type="button" variant="secondary" size="sm" icon={<RotateCcw aria-hidden="true" className="size-4" />} onClick={() => apply(() => normalizeChartData(initialData))}>بازنشانی همهٔ نمودار</Button>
                    <div className="border-t border-[var(--border-light)] pt-2">
                      {confirmClearAll ? (
                        <div role="alertdialog" aria-label="تأیید پاک‌کردن همهٔ عناصر" className="grid gap-2 rounded-[var(--radius-sm)] border border-[var(--danger)] bg-[var(--surface-alt)] p-2">
                          <p className="m-0 text-xs leading-6 text-[var(--text)]">همهٔ نقطه‌ها، شکل‌ها و توابع رسم‌شده حذف شوند؟ تنظیمات شبکه و محورها باقی می‌ماند. با «پس‌وگرد» قابل بازگشت است.</p>
                          <div className="flex flex-wrap gap-2">
                            <Button type="button" variant="danger" size="sm" icon={<Trash2 aria-hidden="true" className="size-4" />} onClick={clearAllElements}>حذف همهٔ عناصر</Button>
                            <Button type="button" variant="secondary" size="sm" onClick={() => setConfirmClearAll(false)}>انصراف</Button>
                          </div>
                        </div>
                      ) : (
                        <Button type="button" variant="danger" size="sm" icon={<Trash2 aria-hidden="true" className="size-4" />} onClick={() => setConfirmClearAll(true)}>پاک‌کردن همهٔ عناصر…</Button>
                      )}
                    </div>
                  </Section>
                </div>
              )}

              {tab === 'points' && (
                <div className="grid gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="m-0 text-xs text-[var(--text-secondary)]">با کلیک روی نقطه آن را انتخاب کنید و با کشیدن، مختصاتش را تغییر دهید.</p>
                    <Button type="button" size="sm" variant="secondary" icon={<Plus aria-hidden="true" className="size-4" />} onClick={() => addPoint()}>افزودن نقطه</Button>
                  </div>
                  {!data.points.length && <p className="text-sm text-[var(--text-secondary)]">هنوز نقطه‌ای ندارید. با ابزار «نقطه» روی نمودار کلیک کنید.</p>}
                  <div className="grid gap-1">
                    {data.points.map((point) => (
                      <div key={point.id} className={clsx('flex items-center gap-2 rounded border p-1.5', selectedId === point.id ? 'border-[var(--brand)] bg-[var(--surface-alt)]' : 'border-[var(--border-light)]')}>
                        <button type="button" aria-label={`انتخاب نقطه ${point.label}`} onClick={() => { setSelectedId(point.id); }} className="flex min-w-0 flex-1 items-center gap-2 text-start text-sm">
                          <span className="inline-block size-3 shrink-0 rounded-full" style={{ backgroundColor: point.color }} />
                          <span className="font-bold">{point.label}</span>
                          <span dir="ltr" className="truncate font-mono text-xs text-[var(--text-secondary)]">({formatNumber(point.x)}, {formatNumber(point.y)})</span>
                        </button>
                        <button type="button" aria-label={`کپی نقطه ${point.label}`} title="کپی نقطه" onClick={() => { let newId = ''; apply((current) => { const result = duplicateChartElement(current, point.id); if (!result) return current; newId = result.newId; return result.data }); if (newId) setSelectedId(newId) }} className="rounded p-1 hover:bg-[var(--surface)]"><Copy aria-hidden="true" className="size-3.5" /></button>
                        <button type="button" aria-label={`حذف نقطه ${point.label}`} onClick={() => deleteElement(point.id)} className="rounded p-1 text-[var(--danger)] hover:bg-[var(--surface)]"><Trash2 aria-hidden="true" className="size-3.5" /></button>
                      </div>
                    ))}
                  </div>
                  {selectedPoint && (
                    <Section title={`ویرایش نقطه ${selectedPoint.label}`} actions={
                      <span className="flex items-center gap-2">
                        <span className="text-xs text-[var(--text-secondary)]">انتخاب‌شده</span>
                        <button type="button" aria-label={`حذف نقطهٔ ${selectedPoint.label}`} onClick={() => deleteElement(selectedPoint.id)} className="inline-flex items-center gap-1 text-xs text-[var(--danger)] underline-offset-2 hover:underline">
                          <Trash2 aria-hidden="true" className="size-3.5" /> حذف نقطه
                        </button>
                      </span>
                    }>
                      <div className="grid grid-cols-2 gap-2">
                        <TextInput label="نام نقطه" value={selectedPoint.label} onChange={(value) => updatePoint(selectedPoint.id, { label: value.slice(0, 20) })} />
                        <ColorInput label="رنگ نقطه" value={selectedPoint.color} onChange={(value) => updatePoint(selectedPoint.id, { color: value })} />
                        <NumberInput label="مختصات X" value={selectedPoint.x} step={0.5} onChange={(value) => updatePoint(selectedPoint.id, { x: value })} />
                        <NumberInput label="مختصات Y" value={selectedPoint.y} step={0.5} onChange={(value) => updatePoint(selectedPoint.id, { y: value })} />
                        <NumberInput label="اندازهٔ نقطه" value={selectedPoint.size} min={1} max={24} step={0.5} onChange={(value) => updatePoint(selectedPoint.id, { size: value })} />
                        <NumberInput label="فاصلهٔ برچسب افقی" value={selectedPoint.labelDx} min={-200} max={200} onChange={(value) => updatePoint(selectedPoint.id, { labelDx: value })} />
                        <NumberInput label="فاصلهٔ برچسب عمودی" value={selectedPoint.labelDy} min={-200} max={200} onChange={(value) => updatePoint(selectedPoint.id, { labelDy: value })} />
                      </div>
                      <div className="flex flex-wrap gap-3">
                        <Toggle label="نمایش نام" checked={selectedPoint.showLabel} onChange={(value) => updatePoint(selectedPoint.id, { showLabel: value })} />
                        <Toggle label="نمایش مختصات کنار نقطه" checked={selectedPoint.showCoords} onChange={(value) => updatePoint(selectedPoint.id, { showCoords: value })} />
                      </div>
                    </Section>
                  )}
                </div>
              )}

              {tab === 'shapes' && (
                <div className="grid gap-3">
                  <div className="flex flex-wrap gap-1">
                    {(Object.keys(SHAPE_LABELS) as ShapeKind[]).map((kind) => (
                      <button key={kind} type="button" onClick={() => addShape(kind)} className="rounded border border-[var(--border-light)] bg-[var(--surface-alt)] px-1.5 py-1 text-[11px] hover:border-[var(--brand)]">
                        + {SHAPE_LABELS[kind]}
                      </button>
                    ))}
                  </div>
                  {!data.shapes.length && <p className="text-sm text-[var(--text-secondary)]">شکلی وجود ندارد. با ابزارهای بالا یا دکمه‌ها شکل بسازید.</p>}
                  <div className="grid gap-1">
                    {data.shapes.map((shape) => (
                      <div key={shape.id} className={clsx('flex items-center gap-2 rounded border p-1.5', selectedId === shape.id ? 'border-[var(--brand)] bg-[var(--surface-alt)]' : 'border-[var(--border-light)]', shape.hidden && 'opacity-55')}>
                        <button type="button" aria-label={`انتخاب ${shape.label}`} onClick={() => setSelectedId(shape.id)} className="flex min-w-0 flex-1 items-center gap-2 text-start text-sm">
                          <span className="inline-block h-0.5 w-4 shrink-0" style={{ backgroundColor: shape.color }} />
                          <span className="truncate">{shape.label}</span>
                          <span className="shrink-0 text-[11px] text-[var(--muted)]">{SHAPE_LABELS[shape.kind]}</span>
                        </button>
                        <button type="button" aria-label={shape.hidden ? `نمایش ${shape.label}` : `پنهان‌کردن ${shape.label}`} title={shape.hidden ? 'نمایش' : 'پنهان‌کردن'} aria-pressed={shape.hidden === true} onClick={() => updateShape(shape.id, { hidden: shape.hidden ? undefined : true })} className="rounded p-1 hover:bg-[var(--surface)]">{shape.hidden ? <EyeOff aria-hidden="true" className="size-3.5" /> : <Eye aria-hidden="true" className="size-3.5" />}</button>
                        <button type="button" aria-label={`حذف ${shape.label}`} onClick={() => deleteElement(shape.id)} className="rounded p-1 text-[var(--danger)] hover:bg-[var(--surface)]"><Trash2 aria-hidden="true" className="size-3.5" /></button>
                      </div>
                    ))}
                  </div>
                  {selectedShape && (
                    <Section title={`ویرایش ${SHAPE_LABELS[selectedShape.kind]}`} actions={
                      <span className="flex items-center gap-1.5">
                        <span className="max-w-28 truncate text-xs text-[var(--text-secondary)]" title={selectedShape.label}>{selectedShape.label}</span>
                        <button type="button" aria-label={selectedShape.hidden ? `نمایش ${selectedShape.label}` : `پنهان‌کردن ${selectedShape.label}`} title={selectedShape.hidden ? 'نمایش' : 'پنهان‌کردن'} aria-pressed={selectedShape.hidden === true} onClick={() => updateShape(selectedShape.id, { hidden: selectedShape.hidden ? undefined : true })} className="rounded p-1.5 hover:bg-[var(--surface)]">
                          {selectedShape.hidden ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
                        </button>
                        <button type="button" aria-label={`کپی ${selectedShape.label}`} title="کپی عنصر (Ctrl+D)" onClick={duplicateSelected} className="rounded p-1.5 hover:bg-[var(--surface)]">
                          <Copy aria-hidden="true" className="size-4" />
                        </button>
                        <button type="button" aria-label={`حذف ${selectedShape.label}`} onClick={() => deleteElement(selectedShape.id)} className="inline-flex items-center gap-1 text-xs text-[var(--danger)] underline-offset-2 hover:underline">
                          <Trash2 aria-hidden="true" className="size-3.5" /> حذف
                        </button>
                      </span>
                    }>
                      <TextInput label="نام شکل" value={selectedShape.label} onChange={(value) => updateShape(selectedShape.id, { label: value.slice(0, 60) })} />
                      <div className="grid grid-cols-2 gap-2">
                        <ColorInput label="رنگ شکل" value={selectedShape.color} onChange={(value) => updateShape(selectedShape.id, { color: value })} />
                        <NumberInput label="ضخامت خط" value={selectedShape.width} min={0.25} max={20} step={0.25} onChange={(value) => updateShape(selectedShape.id, { width: value })} />
                        <RangeInput label="شفافیت شکل" value={selectedShape.opacity} onChange={(value) => updateShape(selectedShape.id, { opacity: value })} />
                        <SelectInput<LineDash> label="نوع خط" value={selectedShape.dash} options={[{ value: 'solid', label: 'پیوسته' }, { value: 'dashed', label: 'خط‌چین' }, { value: 'dotted', label: 'نقطه‌چین' }]} onChange={(value) => updateShape(selectedShape.id, { dash: value })} />
                      </div>
                      {selectedShape.kind === 'circle' && (
                        <NumberInput label="شعاع دایره" value={selectedShape.radius} min={0.1} max={1000} step={0.5} onChange={(value) => updateShape(selectedShape.id, { radius: value })} />
                      )}
                      {(selectedShape.kind === 'polygon' || selectedShape.kind === 'triangle' || selectedShape.kind === 'rectangle' || selectedShape.kind === 'circle' || (selectedShape.kind === 'bezier' && selectedShape.closed === true)) && (
                        <Toggle label="پر کردن شکل" checked={selectedShape.fill} onChange={(value) => updateShape(selectedShape.id, { fill: value })} />
                      )}
                      {selectedShape.kind === 'bezier' && (
                        <div className="grid gap-2">
                          <Toggle label="بستن مسیر (مسیر بسته)" checked={selectedShape.closed === true} onChange={(value) => updateShape(selectedShape.id, { closed: value ? true : undefined })} />
                          {selectedShape.handles && (
                            <Button type="button" size="sm" variant="ghost" onClick={() => updateShape(selectedShape.id, { handles: undefined })}>حذف دسته‌های کنترل</Button>
                          )}
                          <p className="m-0 text-[11px] leading-5 text-[var(--text-secondary)]">رأس‌ها را روی نمودار بکشید؛ برای رأس‌های صاف، دسته‌های کنترل را بکشید — رها کردن خودکار دستهٔ قرینه را می‌چرخاند.</p>
                        </div>
                      )}
                      {selectedShape.kind === 'text' && (
                        <TextInput label="متن برچسب" value={selectedShape.text ?? ''} onChange={(value) => updateShape(selectedShape.id, { text: value.slice(0, 120) })} placeholder="متن برچسب…" />
                      )}
                      <div className="grid gap-2">
                        {selectedShape.points.map((point, index) => {
                          const label = selectedShape.kind === 'parallel' || selectedShape.kind === 'perpendicular'
                            ? index === 0 ? 'نقطهٔ اول خط پایه' : index === 1 ? 'نقطهٔ دوم خط پایه' : 'نقطهٔ گذر'
                            : selectedShape.kind === 'circle' ? 'مرکز' : `رأس ${index + 1}`
                          return (
                            <div key={`${selectedShape.id}-${index}`} className="grid grid-cols-[1fr_auto] items-end gap-2">
                              <div className="grid grid-cols-2 gap-2">
                                <NumberInput label={`${label} — X`} value={point.x} step={0.5} onChange={(value) => moveShapeAnchor(selectedShape, index, 'x', value)} />
                                <NumberInput label={`${label} — Y`} value={point.y} step={0.5} onChange={(value) => moveShapeAnchor(selectedShape, index, 'y', value)} />
                              </div>
                              {(selectedShape.kind === 'polygon' || selectedShape.kind === 'curve' || selectedShape.kind === 'bezier') && selectedShape.points.length > (selectedShape.kind === 'polygon' ? 3 : 2) && (
                                <button type="button" aria-label={`حذف رأس ${index + 1}`} onClick={() => {
                                  const points = selectedShape.points.filter((_, itemIndex) => itemIndex !== index)
                                  const handles = selectedShape.handles?.filter((_, itemIndex) => itemIndex !== index)
                                  updateShape(selectedShape.id, { points, ...(handles ? { handles } : {}) })
                                }} className="rounded p-2 text-[var(--danger)] hover:bg-[var(--surface-alt)]"><Minus aria-hidden="true" className="size-3.5" /></button>
                              )}
                            </div>
                          )
                        })}
                        {(selectedShape.kind === 'polygon' || selectedShape.kind === 'curve' || selectedShape.kind === 'bezier') && (
                          <Button type="button" size="sm" variant="ghost" icon={<Plus aria-hidden="true" className="size-3.5" />} onClick={() => {
                            const last = selectedShape.points[selectedShape.points.length - 1] ?? { x: 0, y: 0 }
                            const points = [...selectedShape.points, { x: last.x + 1, y: last.y + 1 }]
                            const handles = selectedShape.kind === 'bezier' ? [...(selectedShape.handles ?? selectedShape.points.map(() => ({ in: null, out: null }))), { in: null, out: null }] : undefined
                            updateShape(selectedShape.id, { points, ...(handles ? { handles } : {}) })
                          }}>افزودن رأس</Button>
                        )}
                      </div>
                    </Section>
                  )}
                </div>
              )}

              {tab === 'functions' && (
                <div className="grid gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="m-0 text-xs text-[var(--text-secondary)]">مثال: <span dir="ltr" className="font-mono">y = 2x + 3</span>، <span dir="ltr" className="font-mono">x^2 - 4</span>، <span dir="ltr" className="font-mono">1/x</span></p>
                    <Button type="button" size="sm" variant="secondary" icon={<Plus aria-hidden="true" className="size-4" />} onClick={addFunction}>افزودن تابع</Button>
                  </div>
                  {!data.functions.length && <p className="text-sm text-[var(--text-secondary)]">تابعی اضافه نشده است.</p>}
                  <div className="grid gap-1">
                    {data.functions.map((item) => {
                      const compiled = compileExpression(item.expression)
                      return (
                        <div key={item.id} className={clsx('flex items-center gap-2 rounded border p-1.5', selectedId === item.id ? 'border-[var(--brand)] bg-[var(--surface-alt)]' : 'border-[var(--border-light)]')}>
                          <input type="checkbox" aria-label={`نمایش ${item.label}`} checked={item.visible} onChange={(event) => updateFunction(item.id, { visible: event.target.checked })} className={checkboxClassName} />
                          <button type="button" aria-label={`انتخاب تابع ${item.label}`} onClick={() => setSelectedId(item.id)} className="flex min-w-0 flex-1 items-center gap-2 text-start text-sm">
                            <span className="inline-block h-0.5 w-4 shrink-0" style={{ backgroundColor: item.color }} />
                            <span className="shrink-0 font-bold">{item.label}</span>
                            <span dir="ltr" className={clsx('truncate font-mono text-xs', compiled.ok ? 'text-[var(--text-secondary)]' : 'text-[var(--danger)]')}>{item.expression}</span>
                          </button>
                          <button type="button" aria-label={`کپی تابع ${item.label}`} title="کپی تابع" onClick={() => { let newId = ''; apply((current) => { const result = duplicateChartElement(current, item.id); if (!result) return current; newId = result.newId; return result.data }); if (newId) setSelectedId(newId) }} className="rounded p-1 hover:bg-[var(--surface)]"><Copy aria-hidden="true" className="size-3.5" /></button>
                          <button type="button" aria-label={`حذف تابع ${item.label}`} onClick={() => deleteElement(item.id)} className="rounded p-1 text-[var(--danger)] hover:bg-[var(--surface)]"><Trash2 aria-hidden="true" className="size-3.5" /></button>
                        </div>
                      )
                    })}
                  </div>
                  {selectedFunction && (
                    <Section title={`ویرایش تابع ${selectedFunction.label}`} actions={
                      <button type="button" aria-label={`حذف تابع ${selectedFunction.label}`} onClick={() => deleteElement(selectedFunction.id)} className="inline-flex items-center gap-1 text-xs text-[var(--danger)] underline-offset-2 hover:underline">
                        <Trash2 aria-hidden="true" className="size-3.5" /> حذف تابع
                      </button>
                    }>
                      <TextInput label="عبارت تابع" dir="ltr" value={selectedFunction.expression} onChange={(value) => updateFunction(selectedFunction.id, { expression: value.slice(0, 240) })} placeholder="y = 2x + 3" />
                      {(() => {
                        const compiled = compileExpression(selectedFunction.expression)
                        if (!compiled.ok) return <p className="m-0 text-xs text-[var(--danger)]" role="alert">عبارت معتبر نیست: {compiled.error}</p>
                        const sampled = sampleExpression(compiled, data.view, 500)
                        return (
                          <p className="m-0 text-xs text-[var(--text-secondary)]" role="status">
                            {sampled.hasGap ? 'شکستگی یا مجانب در نمودار شناسایی شد؛ خط در محل تعریف‌نشده قطع می‌شود.' : hasVisibleValues(sampled.segments, data.view) ? 'تابع در این نما تعریف شده و پیوسته است.' : 'تابع در بازهٔ فعلی مقدار قابل‌نمایشی ندارد.'}
                          </p>
                        )
                      })()}
                      <div className="grid grid-cols-2 gap-2">
                        <TextInput label="نام در راهنما" value={selectedFunction.label} onChange={(value) => updateFunction(selectedFunction.id, { label: value.slice(0, 40) })} />
                        <ColorInput label="رنگ تابع" value={selectedFunction.color} onChange={(value) => updateFunction(selectedFunction.id, { color: value })} />
                        <NumberInput label="ضخامت خط" value={selectedFunction.width} min={0.25} max={20} step={0.25} onChange={(value) => updateFunction(selectedFunction.id, { width: value })} />
                        <SelectInput<LineDash> label="نوع خط" value={selectedFunction.dash} options={[{ value: 'solid', label: 'پیوسته' }, { value: 'dashed', label: 'خط‌چین' }, { value: 'dotted', label: 'نقطه‌چین' }]} onChange={(value) => updateFunction(selectedFunction.id, { dash: value })} />
                      </div>
                      <RangeInput label="شفافیت تابع" value={selectedFunction.opacity} onChange={(value) => updateFunction(selectedFunction.id, { opacity: value })} />
                      <Toggle label="نمایش در نمودار و راهنما" checked={selectedFunction.visible} onChange={(value) => updateFunction(selectedFunction.id, { visible: value })} />
                    </Section>
                  )}
                  <div className="rounded-[var(--radius-sm)] border border-[var(--border-light)] bg-[var(--surface-alt)] p-2 text-xs text-[var(--text-secondary)]">
                    <p className="m-0 font-bold text-[var(--text)]">توابع پشتیبانی‌شده</p>
                    <p className="m-0" dir="ltr">sin, cos, tan, cot, asin, acos, atan, sinh, cosh, tanh, sqrt, cbrt, abs, exp, ln, log, log10, log2, floor, ceil, round, sign, min, max, pow</p>
                    <p className="m-0">ضرب ضمنی (<span dir="ltr">2x</span>)، توان (<span dir="ltr">x^2</span> یا <span dir="ltr">x²</span>)، رادیکال (<span dir="ltr">√x</span>) و کسرها پشتیبانی می‌شوند.</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
}

