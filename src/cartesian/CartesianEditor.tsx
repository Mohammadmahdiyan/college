import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { Minus, Plus, Redo2, RotateCcw, Trash2, Undo2 } from 'lucide-react'
import { clsx } from 'clsx'
import { Button, Modal } from '../components/editor/ui'
import { checkboxClassName, controlClassName } from '../components/editor/ui.styles'
import {
  defaultFunction,
  defaultPoint,
  defaultShape,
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
import { CartesianChart, type ChartTool } from './CartesianChart'
import { compileExpression, hasVisibleValues, sampleExpression } from './expression'
import { formatNumber, zoomView } from './geometry'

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

function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : '#334155'
  return (
    <Field label={label}>
      <span className="flex items-center gap-2">
        <input
          type="color"
          aria-label={label}
          value={hex}
          onChange={(event) => onChange(sanitizeColor(event.target.value, hex))}
          className="h-10 w-12 shrink-0 cursor-pointer rounded border border-[var(--border-strong)] bg-[var(--surface)]"
        />
        <input
          type="text"
          dir="ltr"
          aria-label={`${label} (کد رنگ)`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={controlClassName}
        />
      </span>
    </Field>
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
  const [tab, setTab] = useState<PanelTab>('grid')
  const [tool, setTool] = useState<ChartTool>('select')
  const [pendingPoint, setPendingPoint] = useState<Coordinate | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const initialView = useRef<ChartView>(normalizeChartData(initialData).view)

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

  const deleteSelected = useCallback(() => {
    if (!selectedId) return
    apply((current) => ({
      ...current,
      points: current.points.filter((point) => point.id !== selectedId),
      shapes: current.shapes.filter((shape) => shape.id !== selectedId),
      functions: current.functions.filter((item) => item.id !== selectedId),
    }))
    setSelectedId(null)
  }, [apply, selectedId])

  const onCanvasClick = useCallback((point: Coordinate) => {
    if (tool === 'point') {
      addPoint(point)
      return
    }
    if (tool === 'segment' || tool === 'circle') {
      if (!pendingPoint) {
        setPendingPoint(point)
        setNotice(tool === 'segment' ? 'نقطهٔ دوم پاره‌خط را انتخاب کنید.' : 'نقطه‌ای روی دایره را انتخاب کنید.')
        return
      }
      let newId = ''
      apply((current) => {
        const shape = defaultShape(tool, current.shapes)
        shape.points = tool === 'circle'
          ? [pendingPoint]
          : [pendingPoint, point]
        shape.radius = Math.max(0.1, Math.hypot(point.x - pendingPoint.x, point.y - pendingPoint.y))
        shape.label = tool === 'circle' ? `دایره ${formatNumber(shape.radius)}` : 'پاره‌خط'
        newId = shape.id
        return { ...current, shapes: [...current.shapes, shape] }
      })
      setPendingPoint(null)
      setNotice(null)
      setSelectedId(newId)
      setTab('shapes')
    }
  }, [addPoint, apply, pendingPoint, tool])

  const onPointChange = useCallback((id: string, x: number, y: number, phase: 'start' | 'move' | 'end') => {
    if (phase === 'start') {
      remember()
      setSelectedId(id)
      return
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

  const onKeyDown = (event: ReactKeyboardEvent) => {
    const target = event.target as HTMLElement
    const typing = target.matches('input, textarea, select')
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault()
      if (event.shiftKey) redo()
      else undo()
      return
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
      event.preventDefault()
      redo()
      return
    }
    if (!typing && (event.key === 'Delete' || event.key === 'Backspace') && selectedId) {
      event.preventDefault()
      deleteSelected()
    }
  }

  const save = () => {
    const normalized = normalizeChartData(dataRef.current)
    if (normalized.view.xMax <= normalized.view.xMin || normalized.view.yMax <= normalized.view.yMin) {
      setNotice('بازهٔ محورها معتبر نیست.')
      return
    }
    onSave(normalized)
  }

  const chartHint = pendingPoint
    ? 'نقطهٔ دوم را روی نمودار انتخاب کنید.'
    : tool === 'point'
      ? 'برای افزودن نقطه روی نمودار کلیک کنید.'
      : tool === 'segment' || tool === 'circle'
        ? 'روی نمودار کلیک کنید تا شکل ساخته شود.'
        : 'نقاط را بکشید، شکل‌ها را انتخاب کنید یا با ابزار جابه‌جایی نمودار را حرکت دهید.'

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
      <div className="grid gap-4" dir="rtl" onKeyDown={onKeyDown}>
        <div className="flex flex-wrap items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border-light)] bg-[var(--surface-alt)] p-1" role="toolbar" aria-label="ابزارهای نمودار">
          {([
            ['select', 'انتخاب', 'ابزار انتخاب'],
            ['pan', 'جابه‌جایی', 'ابزار جابه‌جایی'],
            ['point', 'نقطه', 'ابزار نقطه'],
            ['segment', 'پاره‌خط', 'ابزار پاره‌خط'],
            ['circle', 'دایره', 'ابزار دایره'],
          ] as const).map(([value, label, aria]) => (
            <button
              key={value}
              type="button"
              aria-pressed={tool === value}
              aria-label={aria}
              data-tool={value}
              onClick={() => { setTool(value); setPendingPoint(null); setNotice(null) }}
              className={clsx('min-h-9 rounded-[var(--radius-sm)] px-2 text-xs', tool === value ? 'bg-[var(--brand)] text-[var(--brand-contrast)]' : 'hover:bg-[var(--surface)]')}
            >
              {label}
            </button>
          ))}
          <span className="mx-1 h-5 w-px bg-[var(--border-light)]" aria-hidden="true" />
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

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="grid gap-2">
            <CartesianChart
              data={data}
              editable
              selectedId={selectedId}
              tool={tool}
              onSelect={selectElement}
              onPointChange={onPointChange}
              onViewChange={(view) => changeView(view, false)}
              onCanvasClick={onCanvasClick}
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
                    <ColorInput label="رنگ شبکه" value={data.grid.color} onChange={(value) => apply((current) => ({ ...current, grid: { ...current.grid, color: value } }))} />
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
                      <ColorInput label="رنگ محور X" value={data.axes.colorX} onChange={(value) => apply((current) => ({ ...current, axes: { ...current.axes, colorX: value } }))} />
                      <ColorInput label="رنگ محور Y" value={data.axes.colorY} onChange={(value) => apply((current) => ({ ...current, axes: { ...current.axes, colorY: value } }))} />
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
                      <ColorInput label="پس‌زمینه" value={data.display.background} onChange={(value) => apply((current) => ({ ...current, display: { ...current.display, background: value } }))} />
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
                        <button type="button" aria-label={`حذف نقطه ${point.label}`} onClick={() => { apply((current) => ({ ...current, points: current.points.filter((item) => item.id !== point.id) })); if (selectedId === point.id) setSelectedId(null) }} className="rounded p-1 text-[var(--danger)] hover:bg-[var(--surface)]"><Trash2 aria-hidden="true" className="size-3.5" /></button>
                      </div>
                    ))}
                  </div>
                  {selectedPoint && (
                    <Section title={`ویرایش نقطه ${selectedPoint.label}`} actions={<span className="text-xs text-[var(--text-secondary)]">انتخاب‌شده</span>}>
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
                      <div key={shape.id} className={clsx('flex items-center gap-2 rounded border p-1.5', selectedId === shape.id ? 'border-[var(--brand)] bg-[var(--surface-alt)]' : 'border-[var(--border-light)]')}>
                        <button type="button" aria-label={`انتخاب ${shape.label}`} onClick={() => setSelectedId(shape.id)} className="flex min-w-0 flex-1 items-center gap-2 text-start text-sm">
                          <span className="inline-block h-0.5 w-4 shrink-0" style={{ backgroundColor: shape.color }} />
                          <span className="truncate">{shape.label}</span>
                          <span className="shrink-0 text-[11px] text-[var(--muted)]">{SHAPE_LABELS[shape.kind]}</span>
                        </button>
                        <button type="button" aria-label={`حذف ${shape.label}`} onClick={() => { apply((current) => ({ ...current, shapes: current.shapes.filter((item) => item.id !== shape.id) })); if (selectedId === shape.id) setSelectedId(null) }} className="rounded p-1 text-[var(--danger)] hover:bg-[var(--surface)]"><Trash2 aria-hidden="true" className="size-3.5" /></button>
                      </div>
                    ))}
                  </div>
                  {selectedShape && (
                    <Section title={`ویرایش ${SHAPE_LABELS[selectedShape.kind]}`} actions={<span className="text-xs text-[var(--text-secondary)]">{selectedShape.label}</span>}>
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
                      {(selectedShape.kind === 'polygon' || selectedShape.kind === 'triangle' || selectedShape.kind === 'rectangle') && (
                        <Toggle label="پر کردن شکل" checked={selectedShape.fill} onChange={(value) => updateShape(selectedShape.id, { fill: value })} />
                      )}
                      <div className="grid gap-2">
                        {selectedShape.points.map((point, index) => {
                          const label = selectedShape.kind === 'parallel' || selectedShape.kind === 'perpendicular'
                            ? index === 0 ? 'نقطهٔ اول خط پایه' : index === 1 ? 'نقطهٔ دوم خط پایه' : 'نقطهٔ گذر'
                            : selectedShape.kind === 'circle' ? 'مرکز' : `رأس ${index + 1}`
                          return (
                            <div key={`${selectedShape.id}-${index}`} className="grid grid-cols-[1fr_auto] items-end gap-2">
                              <div className="grid grid-cols-2 gap-2">
                                <NumberInput label={`${label} — X`} value={point.x} step={0.5} onChange={(value) => {
                                  const points = selectedShape.points.map((item, itemIndex) => itemIndex === index ? { ...item, x: value } : item)
                                  updateShape(selectedShape.id, { points })
                                }} />
                                <NumberInput label={`${label} — Y`} value={point.y} step={0.5} onChange={(value) => {
                                  const points = selectedShape.points.map((item, itemIndex) => itemIndex === index ? { ...item, y: value } : item)
                                  updateShape(selectedShape.id, { points })
                                }} />
                              </div>
                              {selectedShape.kind === 'polygon' && selectedShape.points.length > 3 && (
                                <button type="button" aria-label={`حذف رأس ${index + 1}`} onClick={() => updateShape(selectedShape.id, { points: selectedShape.points.filter((_, itemIndex) => itemIndex !== index) })} className="rounded p-2 text-[var(--danger)] hover:bg-[var(--surface-alt)]"><Minus aria-hidden="true" className="size-3.5" /></button>
                              )}
                            </div>
                          )
                        })}
                        {selectedShape.kind === 'polygon' && (
                          <Button type="button" size="sm" variant="ghost" icon={<Plus aria-hidden="true" className="size-3.5" />} onClick={() => {
                            const last = selectedShape.points[selectedShape.points.length - 1] ?? { x: 0, y: 0 }
                            updateShape(selectedShape.id, { points: [...selectedShape.points, { x: last.x + 1, y: last.y + 1 }] })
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
                          <button type="button" aria-label={`حذف تابع ${item.label}`} onClick={() => { apply((current) => ({ ...current, functions: current.functions.filter((entry) => entry.id !== item.id) })); if (selectedId === item.id) setSelectedId(null) }} className="rounded p-1 text-[var(--danger)] hover:bg-[var(--surface)]"><Trash2 aria-hidden="true" className="size-3.5" /></button>
                        </div>
                      )
                    })}
                  </div>
                  {selectedFunction && (
                    <Section title={`ویرایش تابع ${selectedFunction.label}`}>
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

