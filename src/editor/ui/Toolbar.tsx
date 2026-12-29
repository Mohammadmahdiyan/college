import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useEditorState } from '@tiptap/react'
import type { Editor } from '@tiptap/core'
import {
  Bold,
  Check,
  ChevronDown,
  Code,
  Eye,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Palette,
  Quote,
  Redo2,
  Sigma,
  Sparkles,
  Strikethrough,
  Table,
  Trash2,
  Underline,
  Undo2,
  X,
  Shapes,
  ListCollapse,
  Copy,
} from 'lucide-react'
import { clsx } from 'clsx'
import { EDITOR_ELEMENTS, GROUP_LABELS as ELEMENT_GROUP_LABELS, type EditorElement, type GroupId } from '../../lib/editorElements'
import { QUICK_MATH_ACTIONS, QUICK_BUTTONS, type QuickMathAction } from '../math/quick'
import { controlClassName } from '../../components/editor/ui.styles'

/**
 * The editor toolbar. Every button acts on the current selection (or at the caret) through ProseMirror commands, so
 * formatting never loses the selection and never spills into unrelated text. Buttons show their active state and
 * are reachable with the keyboard (`aria-pressed`, real <button> elements, a labelled group for each category).
 */

const TEXT_COLORS = ['#111827', '#b91c1c', '#c2410c', '#a16207', '#15803d', '#0e7490', '#1d4ed8', '#6d28d9', '#be185d']
const BACKGROUND_COLORS = ['#fde68a', '#bbf7d0', '#bfdbfe', '#fecaca', '#e9d5ff', '#e5e7eb']
const FONT_SIZES: ReadonlyArray<{ label: string; value: string }> = [
  { label: 'کوچک', value: '0.85em' },
  { label: 'معمولی', value: '1em' },
  { label: 'بزرگ', value: '1.2em' },
  { label: 'خیلی بزرگ', value: '1.5em' },
]

function ToolGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex shrink-0 flex-nowrap items-center gap-0.5 border-e border-[var(--border-light)] pe-1.5 last:border-e-0 last:pe-0 sm:flex-wrap">
      {children}
    </div>
  )
}

function ToolButton({
  label,
  hint,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string
  hint?: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={hint ? `${label} — ${hint}` : label}
      aria-pressed={active}
      title={hint ? `${label} (${hint})` : label}
      disabled={disabled}
      // The selection must stay in the editor: never steal focus when pressing a toolbar button.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={clsx(
        'inline-flex min-h-10 min-w-10 items-center justify-center gap-1 rounded-[var(--radius-sm)] px-2 text-sm transition-colors',
        active ? 'bg-[var(--brand)] text-[var(--brand-contrast)]' : 'text-[var(--text)] hover:bg-[var(--surface-alt)]',
        disabled && 'cursor-not-allowed opacity-40 hover:bg-transparent',
      )}
    >
      {children}
    </button>
  )
}

function Popover({
  label,
  open,
  onOpenChange,
  trigger,
  children,
  align = 'start',
}: {
  label: string
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: ReactNode
  children: ReactNode
  align?: 'start' | 'end'
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onOpenChange(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onOpenChange(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [onOpenChange, open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={label}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onOpenChange(!open)}
        className={clsx(
          'inline-flex min-h-10 items-center gap-1 rounded-[var(--radius-sm)] px-2 text-sm hover:bg-[var(--surface-alt)]',
          open && 'bg-[var(--surface-alt)]',
        )}
      >
        {trigger}
        <ChevronDown aria-hidden="true" className="size-3 opacity-70" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={label}
          className={clsx(
            'absolute top-full z-40 mt-1 grid gap-2 rounded-[var(--radius-md)] border border-[var(--border-light)] bg-[var(--surface)] p-3 shadow-[var(--shadow-card)]',
            align === 'end' ? 'end-0' : 'start-0',
          )}
        >
          {children}
        </div>
      )}
    </div>
  )
}

function QuickMathButtons({
  actions,
  onAction,
}: {
  actions: readonly QuickMathAction[]
  onAction: (action: QuickMathAction) => void
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {actions.map((action) => (
        <button
          key={action.id}
          type="button"
          title={`${action.label} — ${action.hint}`}
          aria-label={`${action.label} — ${action.hint}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onAction(action)}
          className="grid min-h-9 min-w-9 place-items-center rounded-[var(--radius-sm)] border border-[var(--border-light)] bg-[var(--surface)] px-2 text-xs hover:border-[var(--brand)] hover:bg-[var(--surface-alt)]"
        >
          <span className="font-mono text-[11px] leading-4" dir="ltr">{action.hint}</span>
          <span className="text-[10px] leading-4 text-[var(--text-secondary)]">{action.label}</span>
        </button>
      ))}
    </div>
  )
}

const quickById = new Map(QUICK_MATH_ACTIONS.map((action) => [action.id, action]))
const quickList = (ids: readonly string[]): QuickMathAction[] => ids.map((id) => quickById.get(id)).filter((item): item is QuickMathAction => Boolean(item))

function ElementMenu({ onPick }: { onPick: (element: EditorElement) => void }) {
  const groups: GroupId[] = ['text', 'heading', 'math', 'block', 'structure', 'media', 'embed', 'link']
  const [filter, setFilter] = useState('')
  return (
    <div className="grid max-h-[min(70vh,26rem)] w-[min(34rem,calc(100vw-4rem))] gap-2 overflow-y-auto">
      <input
        type="search"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        placeholder="جست‌وجوی ابزار…"
        aria-label="جست‌وجوی ابزار"
        className={`${controlClassName} min-h-9 text-sm`}
      />
      {groups.map((group) => {
        const items = EDITOR_ELEMENTS.filter(
          (element) => element.group === group && (filter.trim() === '' || `${element.label} ${element.hint ?? ''}`.includes(filter.trim())),
        )
        if (!items.length) return null
        return (
          <div key={group} className="grid gap-1">
            <span className="text-xs font-bold text-[var(--text-secondary)]">{ELEMENT_GROUP_LABELS[group]}</span>
            <div className="flex flex-wrap gap-1">
              {items.map((element) => (
                <button
                  key={element.id}
                  type="button"
                  title={element.hint}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onPick(element)}
                  className="min-h-9 rounded-[var(--radius-sm)] border border-[var(--border-light)] bg-[var(--surface)] px-2 text-xs hover:border-[var(--brand)] hover:bg-[var(--surface-alt)]"
                >
                  {element.label}
                </button>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function Toolbar({
  editor,
  onQuickMath,
  onOpenMathBuilder,
  onOpenLink,
  onOpenImage,
  onOpenTable,
  onInsertCartesian,
  onInsertGeometry,
  onPickElement,
  onPreview,
  onInsertAccordion,
}: {
  editor: Editor
  onQuickMath: (action: QuickMathAction) => void
  onOpenMathBuilder: (options?: { display?: boolean; group?: string }) => void
  onOpenLink: () => void
  onOpenImage: () => void
  onOpenTable: () => void
  onInsertCartesian: () => void
  onInsertGeometry: () => void
  onPickElement: (element: EditorElement) => void
  onPreview: () => void
  /** Inserts the standard accordion scaffold (`copy` = the item carries the «کپی محتوا» button). */
  onInsertAccordion: (copy: boolean) => void
}) {
  const [menu, setMenu] = useState<string | null>(null)
  const closeMenu = () => setMenu(null)

  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      underline: current.isActive('underline'),
      strike: current.isActive('strike'),
      code: current.isActive('code'),
      link: current.isActive('link'),
      bulletList: current.isActive('bulletList'),
      orderedList: current.isActive('orderedList'),
      blockquote: current.isActive('blockquote'),
      heading: ([1, 2, 3, 4, 5, 6] as const).find((level) => current.isActive('heading', { level })) ?? 0,
      table: current.isActive('table'),
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
      color: String(current.getAttributes('textStyle').color ?? ''),
      backgroundColor: String(current.getAttributes('textStyle').backgroundColor ?? ''),
      fontSize: String(current.getAttributes('textStyle').fontSize ?? ''),
    }),
  })

  const chain = () => editor.chain().focus()

  return (
    <div className="sticky top-0 z-30 -mx-1 grid gap-1 rounded-[var(--radius-md)] border border-[var(--border-light)] bg-[var(--surface)]/95 p-1.5 shadow-[var(--shadow-card)] backdrop-blur">
      <div
        role="toolbar"
        aria-label="ابزارهای نوشتن"
        className="flex flex-nowrap items-center gap-1 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible"
      >
        <ToolGroup label="تاریخچه">
          <ToolButton label="واگرد" hint="Ctrl+Z" disabled={!state.canUndo} onClick={() => chain().undo().run()}>
            <Undo2 aria-hidden="true" className="size-4" />
          </ToolButton>
          <ToolButton label="ازنو" hint="Ctrl+Shift+Z" disabled={!state.canRedo} onClick={() => chain().redo().run()}>
            <Redo2 aria-hidden="true" className="size-4" />
          </ToolButton>
        </ToolGroup>

        <ToolGroup label="پاراگراف">
          <label className="sr-only" htmlFor="editor-block-type">نوع پاراگراف</label>
          <select
            id="editor-block-type"
            value={state.heading ? `h${state.heading}` : 'p'}
            onChange={(event) => {
              const value = event.target.value
              if (value === 'p') chain().setParagraph().run()
              else chain().setHeading({ level: Number(value.slice(1)) as 1 | 2 | 3 | 4 | 5 | 6 }).run()
            }}
            className="min-h-10 rounded-[var(--radius-sm)] border border-[var(--border-light)] bg-[var(--surface)] px-2 text-sm"
            title="نوع عنوان"
          >
            <option value="p">پاراگراف</option>
            <option value="h1">عنوان ۱</option>
            <option value="h2">عنوان ۲</option>
            <option value="h3">عنوان ۳</option>
            <option value="h4">عنوان ۴</option>
            <option value="h5">عنوان ۵</option>
            <option value="h6">عنوان ۶</option>
          </select>
        </ToolGroup>

        <ToolGroup label="قالب‌بندی متن">
          <ToolButton label="پررنگ" hint="Ctrl+B" active={state.bold} onClick={() => chain().toggleBold().run()}>
            <Bold aria-hidden="true" className="size-4" />
          </ToolButton>
          <ToolButton label="کج" hint="Ctrl+I" active={state.italic} onClick={() => chain().toggleItalic().run()}>
            <Italic aria-hidden="true" className="size-4" />
          </ToolButton>
          <ToolButton label="زیرخط" hint="Ctrl+U" active={state.underline} onClick={() => chain().toggleUnderline().run()}>
            <Underline aria-hidden="true" className="size-4" />
          </ToolButton>
          <ToolButton label="خط‌خورده" hint="Ctrl+Shift+X" active={state.strike} onClick={() => chain().toggleStrike().run()}>
            <Strikethrough aria-hidden="true" className="size-4" />
          </ToolButton>
          <ToolButton label="کد" hint="Ctrl+E" active={state.code} onClick={() => chain().toggleCode().run()}>
            <Code aria-hidden="true" className="size-4" />
          </ToolButton>

          <Popover label="رنگ متن" open={menu === 'color'} onOpenChange={(open) => setMenu(open ? 'color' : null)} trigger={<Palette aria-hidden="true" className="size-4" />}>
            <span className="text-xs font-bold">رنگ متن</span>
            <div className="grid grid-cols-5 gap-1">
              {TEXT_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`رنگ ${color}`}
                  title={color}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => { chain().setColor(color).run(); closeMenu() }}
                  className="size-7 rounded-full border border-[var(--border-strong)]"
                  style={{ backgroundColor: color }}
                >
                  {state.color === color && <Check aria-hidden="true" className="mx-auto size-4 text-white" />}
                </button>
              ))}
            </div>
            <button type="button" className="justify-self-start text-xs text-[var(--info)] underline" onMouseDown={(event) => event.preventDefault()} onClick={() => { chain().unsetColor().run(); closeMenu() }}>
              رنگ خودکار
            </button>

            <span className="mt-1 text-xs font-bold">رنگ پس‌زمینه</span>
            <div className="grid grid-cols-6 gap-1">
              {BACKGROUND_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`پس‌زمینهٔ ${color}`}
                  title={color}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => { chain().setBackgroundColor(color).run(); closeMenu() }}
                  className="size-7 rounded border border-[var(--border-strong)]"
                  style={{ backgroundColor: color }}
                >
                  {state.backgroundColor === color && <Check aria-hidden="true" className="mx-auto size-4" />}
                </button>
              ))}
            </div>
            <button type="button" className="justify-self-start text-xs text-[var(--info)] underline" onMouseDown={(event) => event.preventDefault()} onClick={() => { chain().unsetBackgroundColor().run(); closeMenu() }}>
              بدون پس‌زمینه
            </button>
          </Popover>

          <Popover label="اندازهٔ نوشته" open={menu === 'size'} onOpenChange={(open) => setMenu(open ? 'size' : null)} trigger={<span className="text-xs font-bold">Aª</span>}>
            <span className="text-xs font-bold">اندازهٔ نوشته</span>
            {FONT_SIZES.map((size) => (
              <button
                key={size.value}
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => { chain().setFontSize(size.value).run(); closeMenu() }}
                className={clsx('rounded-[var(--radius-sm)] px-2 py-1 text-start text-sm hover:bg-[var(--surface-alt)]', state.fontSize === size.value && 'bg-[var(--surface-alt)] font-bold')}
              >
                {size.label}
              </button>
            ))}
            <button type="button" className="justify-self-start text-xs text-[var(--info)] underline" onMouseDown={(event) => event.preventDefault()} onClick={() => { chain().unsetFontSize().run(); closeMenu() }}>
              اندازهٔ معمولی
            </button>
          </Popover>

          <ToolButton
            label="پاک کردن قالب‌بندی"
            hint="متن ساده"
            onClick={() => chain().unsetAllMarks().clearNodes().run()}
          >
            <X aria-hidden="true" className="size-4" />
          </ToolButton>
        </ToolGroup>

        <ToolGroup label="فهرست و نقل‌قول">
          <ToolButton label="فهرست نشانه‌دار" hint="Ctrl+Shift+8" active={state.bulletList} onClick={() => chain().toggleBulletList().run()}>
            <List aria-hidden="true" className="size-4" />
          </ToolButton>
          <ToolButton label="فهرست شماره‌دار" hint="Ctrl+Shift+7" active={state.orderedList} onClick={() => chain().toggleOrderedList().run()}>
            <ListOrdered aria-hidden="true" className="size-4" />
          </ToolButton>
          <ToolButton label="نقل‌قول" hint="Ctrl+Shift+9" active={state.blockquote} onClick={() => chain().toggleBlockquote().run()}>
            <Quote aria-hidden="true" className="size-4" />
          </ToolButton>
          <ToolButton label="خط جداکننده" onClick={() => chain().setHorizontalRule().run()}>
            <Minus aria-hidden="true" className="size-4" />
          </ToolButton>
        </ToolGroup>

        <ToolGroup label="درج">
          <ToolButton label="پیوند" hint="Ctrl+K" active={state.link} onClick={onOpenLink}>
            <Link2 aria-hidden="true" className="size-4" />
          </ToolButton>
          <ToolButton label="تصویر" onClick={onOpenImage}>
            <ImageIcon aria-hidden="true" className="size-4" />
          </ToolButton>
          <ToolButton label="جدول" active={state.table} onClick={onOpenTable}>
            <Table aria-hidden="true" className="size-4" />
          </ToolButton>
          <Popover
            label="بلوک‌های ویژه"
            open={menu === 'elements'}
            onOpenChange={(open) => setMenu(open ? 'elements' : null)}
            trigger={<span className="text-xs">بلوک‌ها</span>}
            align="end"
          >
            <ElementMenu onPick={(element) => { closeMenu(); onPickElement(element) }} />
          </Popover>
        </ToolGroup>

        <ToolGroup label="آکاردئون">
          <ToolButton label="آکاردئون" hint="درج آکاردئون استاندارد در محل نشانگر" onClick={() => onInsertAccordion(false)}>
            <ListCollapse aria-hidden="true" className="size-4" />
          </ToolButton>
          <ToolButton label="آکاردئون + کپی" hint="آکاردئون با دکمهٔ «کپی محتوا» که فقط همان آکاردئون را کپی می‌کند" onClick={() => onInsertAccordion(true)}>
            <span className="relative inline-flex">
              <ListCollapse aria-hidden="true" className="size-4" />
              <Copy aria-hidden="true" className="absolute -bottom-1 -end-1 size-2.5 rounded-[3px] bg-[var(--surface)] p-[1px]" strokeWidth={2.5} />
            </span>
          </ToolButton>
        </ToolGroup>

        <ToolGroup label="فرمول ریاضی">
          {quickList(QUICK_BUTTONS).map((action) => (
            <ToolButton key={action.id} label={action.label} hint={action.hint} onClick={() => onQuickMath(action)}>
              <span className="font-mono text-xs" dir="ltr">{action.hint}</span>
            </ToolButton>
          ))}
          <ToolButton label="فرمول‌ساز" hint="همهٔ نمادها" onClick={() => onOpenMathBuilder()}>
            <Sigma aria-hidden="true" className="size-4" />
          </ToolButton>
          <ToolButton label="فرمول جدا" hint="وسط‌چین" onClick={() => onOpenMathBuilder({ display: true })}>
            <span className="text-xs font-bold">ƒ</span>
          </ToolButton>
          <ToolButton label="دستگاه مختصات" hint="نمودار تعاملی" onClick={onInsertCartesian}>
            <span className="font-mono text-[11px]" dir="ltr">x·y</span>
          </ToolButton>
          <ToolButton label="شکل هندسی" hint="کتابخانه و ویرایشگر شکل‌ها" onClick={onInsertGeometry}>
            <Shapes aria-hidden="true" className="size-4" />
          </ToolButton>
        </ToolGroup>

        <ToolGroup label="هوش مصنوعی">
          <ToolButton
            label="دکمهٔ تمرین با هوش مصنوعی"
            hint="درج دکمه"
            onClick={() => {
              const element = EDITOR_ELEMENTS.find((item) => item.id === 'ai-practice')
              if (element) onPickElement(element)
            }}
          >
            <Sparkles aria-hidden="true" className="size-4 text-[var(--brand)]" />
          </ToolButton>
        </ToolGroup>

        <ToolGroup label="فیزیک و آمار">
          <Popover label="فرمول‌های فیزیک" open={menu === 'physics'} onOpenChange={(open) => setMenu(open ? 'physics' : null)} trigger={<span className="text-xs">فیزیک</span>}>
            <QuickMathButtons actions={quickList(['vector', 'norm', 'scientific', 'derivative', 'integral', 'partial'])} onAction={(action) => { closeMenu(); onQuickMath(action) }} />
            <button type="button" className="justify-self-start text-xs text-[var(--info)] underline" onMouseDown={(event) => event.preventDefault()} onClick={() => { closeMenu(); onOpenMathBuilder({ group: 'physics' }) }}>
              همهٔ نمادهای فیزیک
            </button>
          </Popover>
          <Popover label="فرمول‌های آمار و احتمال" open={menu === 'stats'} onOpenChange={(open) => setMenu(open ? 'stats' : null)} trigger={<span className="text-xs">آمار</span>}>
            <QuickMathButtons actions={quickList(['mean', 'expectation', 'variance', 'std', 'probability', 'conditional', 'combination', 'permutation'])} onAction={(action) => { closeMenu(); onQuickMath(action) }} />
            <button type="button" className="justify-self-start text-xs text-[var(--info)] underline" onMouseDown={(event) => event.preventDefault()} onClick={() => { closeMenu(); onOpenMathBuilder({ group: 'stats' }) }}>
              همهٔ نمادهای آمار
            </button>
          </Popover>
        </ToolGroup>

        <ToolGroup label="نمایش">
          <ToolButton label="پیش‌نمایش صفحه" hint="همان خروجی سایت" onClick={onPreview}>
            <Eye aria-hidden="true" className="size-4" />
          </ToolButton>
        </ToolGroup>
      </div>

      {state.table && (
        <div role="toolbar" aria-label="ابزارهای جدول" className="flex flex-wrap items-center gap-1 border-t border-[var(--border-light)] pt-1">
          <span className="px-1 text-xs font-bold text-[var(--text-secondary)]">جدول:</span>
          {[
            { label: 'سطر بالا', action: () => chain().addRowBefore().run() },
            { label: 'سطر پایین', action: () => chain().addRowAfter().run() },
            { label: 'ستون چپ', action: () => chain().addColumnBefore().run() },
            { label: 'ستون راست', action: () => chain().addColumnAfter().run() },
            { label: 'حذف سطر', action: () => chain().deleteRow().run() },
            { label: 'حذف ستون', action: () => chain().deleteColumn().run() },
            { label: 'سرستون', action: () => chain().toggleHeaderRow().run() },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={item.action}
              className="min-h-8 rounded-[var(--radius-sm)] px-2 text-xs hover:bg-[var(--surface-alt)]"
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => chain().deleteTable().run()}
            className="ms-auto inline-flex min-h-8 items-center gap-1 rounded-[var(--radius-sm)] px-2 text-xs text-[var(--danger)] hover:bg-[var(--surface-alt)]"
          >
            <Trash2 aria-hidden="true" className="size-3.5" /> حذف جدول
          </button>
        </div>
      )}

    </div>
  )
}
