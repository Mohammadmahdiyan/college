import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Check, ChevronDown, Plus, Trash2 } from 'lucide-react'
import { Button, Field, Modal } from '../../components/editor/ui'
import { checkboxClassName, controlClassName } from '../../components/editor/ui.styles'
import { MarkdownRenderer } from '../../components/MarkdownRenderer'
import { MiniMarkdownField } from './MiniMarkdownField'
import {
  buildChat,
  buildDirective,
  buildDivider,
  buildFootnote,
  buildLinkDefinition,
  buildLongQuote,
  parseChat,
  parseDirective,
  parseDivider,
  parseLongQuote,
  parseNamedBlock,
  type ChatMessage,
  type DirectiveItem,
} from '../blocks/syntax'
import type { RichTextEditorProps } from './RichTextEditor'

/**
 * Edits a project construct with fields and prose, not with its syntax.
 *
 * Chat threads are bubbles with a side and a name; an accordion is a list of titled items whose bodies are written in
 * the same rich text as the article; a quote, a divider and a footnote are a few fields. Only the constructs that have
 * no visual form at all (raw HTML, an unknown directive) offer their source, and even then behind an explicit
 * «پیشرفته» disclosure — never as the first thing the author sees.
 */

const TITLES: Record<string, string> = {
  chat: 'گفتگوی پرسش و پاسخ',
  longquote: 'نقل‌قول بلند',
  divider: 'جداکننده با متن',
  footnote: 'پانویس',
  footnoteDefinition: 'پانویس',
  definition: 'تعریف پیوند',
  html: 'بلوک HTML',
  directive: 'بلوک ساختاری',
  block: 'بلوک ویژه',
}

export function BlockEditorDialog({
  kind,
  source,
  onClose,
  onSubmit,
  onDelete,
  resolveAsset,
}: {
  kind: string
  source: string
  onClose: () => void
  onSubmit: (source: string) => void
  onDelete: () => void
  resolveAsset?: RichTextEditorProps['resolveAsset']
}) {
  const [deleteRequested, setDeleteRequested] = useState(false)
  const directive = kind === 'directive' || kind === 'block' ? parseDirective(source) : null
  const title = directive ? DIRECTIVE_LABELS[directive.name] ?? 'بلوک ساختاری' : TITLES[kind] ?? 'بلوک ویژه'

  const footer = (submit: (() => void) | null) => (
    <div className="flex w-full flex-wrap items-center justify-between gap-2">
      <Button variant="danger" size="sm" icon={<Trash2 aria-hidden="true" className="size-4" />} onClick={() => setDeleteRequested(true)}>
        حذف این بلوک
      </Button>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={onClose}>انصراف</Button>
        {submit && (
          <Button variant="primary" icon={<Check aria-hidden="true" className="size-4" />} onClick={submit}>
            ذخیرهٔ بلوک
          </Button>
        )}
      </div>
    </div>
  )

  return (
    <>
      <Modal title={title} open onClose={onClose} className="max-w-3xl" footer={footer(null)}>
        <EditorBody kind={kind} source={source} onSubmit={onSubmit} resolveAsset={resolveAsset} />
      </Modal>
      {deleteRequested && (
        <Modal
          open
          title="حذف بلوک"
          onClose={() => setDeleteRequested(false)}
          className="max-w-md"
          footer={
            <div className="flex w-full justify-end gap-2">
              <Button variant="ghost" onClick={() => setDeleteRequested(false)}>انصراف</Button>
              <Button variant="danger" icon={<Trash2 aria-hidden="true" className="size-4" />} onClick={onDelete}>حذف</Button>
            </div>
          }
        >
          <p className="m-0 text-sm">این بلوک کامل از نوشته حذف می‌شود. پس از آن هم می‌توانید با «واگرد» بازش گردانید.</p>
        </Modal>
      )}
    </>
  )
}

function EditorBody({
  kind,
  source,
  onSubmit,
  resolveAsset,
}: {
  kind: string
  source: string
  onSubmit: (source: string) => void
  resolveAsset?: RichTextEditorProps['resolveAsset']
}) {
  if (kind === 'chat') {
    const thread = parseChat(source)
    if (thread) return <ChatEditor thread={thread} onSubmit={onSubmit} resolveAsset={resolveAsset} />
  }
  if (kind === 'longquote') {
    const quote = parseLongQuote(source)
    if (quote) return <LongQuoteEditor quote={quote} onSubmit={onSubmit} resolveAsset={resolveAsset} />
  }
  if (kind === 'divider') {
    const divider = parseDivider(source)
    if (divider) return <DividerEditor divider={divider} onSubmit={onSubmit} />
  }
  if (kind === 'footnote' || kind === 'footnoteDefinition' || kind === 'definition') {
    const named = parseNamedBlock(source)
    if (named) return <NamedBlockEditor named={named} onSubmit={onSubmit} resolveAsset={resolveAsset} />
  }
  if (kind === 'directive' || kind === 'block') {
    const directive = parseDirective(source)
    if (directive) return <DirectiveEditor block={directive} onSubmit={onSubmit} resolveAsset={resolveAsset} />
  }
  return <AdvancedEditor source={source} onSubmit={onSubmit} />
}

function Preview({ source }: { source: string }) {
  return (
    <div className="grid gap-1">
      <span className="text-xs font-medium text-[var(--text-secondary)]">پیش‌نمایش</span>
      <div className="max-h-64 overflow-auto rounded-[var(--radius-md)] border border-[var(--border-light)] bg-[var(--surface-alt)] p-3">
        <MarkdownRenderer markdown={source} />
      </div>
    </div>
  )
}

function SaveBar({ disabled, onSave }: { disabled?: boolean; onSave: () => void }) {
  return (
    <div className="flex justify-end">
      <Button variant="primary" disabled={disabled} icon={<Check aria-hidden="true" className="size-4" />} onClick={onSave}>
        ذخیرهٔ بلوک
      </Button>
    </div>
  )
}

// ───────────────────────────── chat

function ChatEditor({
  thread,
  onSubmit,
  resolveAsset,
}: {
  thread: { names: { a: string; b: string }; messages: ChatMessage[] }
  onSubmit: (source: string) => void
  resolveAsset?: RichTextEditorProps['resolveAsset']
}) {
  const [names, setNames] = useState(thread.names)
  const [messages, setMessages] = useState(thread.messages)
  const built = useMemo(() => buildChat({ names, messages }), [names, messages])

  const update = (index: number, patch: Partial<ChatMessage>) =>
    setMessages((current) => current.map((message, item) => (item === index ? { ...message, ...patch } : message)))
  const move = (index: number, direction: -1 | 1) =>
    setMessages((current) => {
      const next = [...current]
      const target = index + direction
      if (target < 0 || target >= next.length) return current
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })

  return (
    <div className="grid gap-4">
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="نام طرف اول (اختیاری)" htmlFor="chat-name-a" hint="با نام، پیام‌ها مثل گفتگوی گروهی نمایش داده می‌شوند.">
          <input id="chat-name-a" value={names.a} onChange={(event) => setNames({ ...names, a: event.target.value })} className={controlClassName} />
        </Field>
        <Field label="نام طرف دوم (اختیاری)" htmlFor="chat-name-b">
          <input id="chat-name-b" value={names.b} onChange={(event) => setNames({ ...names, b: event.target.value })} className={controlClassName} />
        </Field>
      </div>

      <div className="grid gap-2">
        <span className="text-sm font-bold">پیام‌ها</span>
        {messages.length === 0 && <p className="m-0 text-sm text-[var(--text-muted)]">هنوز پیامی ندارد.</p>}
        {messages.map((message, index) => (
          <div key={index} className="grid gap-2 rounded-[var(--radius-md)] border border-[var(--border-light)] p-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div role="group" aria-label={`فرستندهٔ پیام ${index + 1}`} className="flex gap-1">
                {(['a', 'b'] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    aria-pressed={message.side === side}
                    onClick={() => update(index, { side })}
                    className={`min-h-8 rounded-[var(--radius-sm)] px-2 text-xs ${message.side === side ? 'bg-[var(--brand)] text-[var(--brand-contrast)]' : 'bg-[var(--surface-alt)]'}`}
                  >
                    {side === 'a' ? names.a || 'طرف اول' : names.b || 'طرف دوم'}
                  </button>
                ))}
              </div>
              <div className="flex gap-1">
                <button type="button" aria-label="بالا" disabled={index === 0} onClick={() => move(index, -1)} className="min-h-8 min-w-8 rounded-[var(--radius-sm)] hover:bg-[var(--surface-alt)] disabled:opacity-40">
                  <ArrowUp aria-hidden="true" className="mx-auto size-3.5" />
                </button>
                <button type="button" aria-label="پایین" disabled={index === messages.length - 1} onClick={() => move(index, 1)} className="min-h-8 min-w-8 rounded-[var(--radius-sm)] hover:bg-[var(--surface-alt)] disabled:opacity-40">
                  <ArrowDown aria-hidden="true" className="mx-auto size-3.5" />
                </button>
                <button type="button" aria-label="حذف پیام" onClick={() => setMessages((current) => current.filter((_, item) => item !== index))} className="min-h-8 min-w-8 rounded-[var(--radius-sm)] text-[var(--danger)] hover:bg-[var(--surface-alt)]">
                  <Trash2 aria-hidden="true" className="mx-auto size-3.5" />
                </button>
              </div>
            </div>
            <MiniMarkdownField
              label={`متن پیام ${index + 1}`}
              value={message.text}
              onChange={(text) => update(index, { text })}
              minHeight="3.5rem"
              resolveAsset={resolveAsset}
            />
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {(['a', 'b'] as const).map((side) => (
            <Button key={side} size="sm" variant="secondary" icon={<Plus aria-hidden="true" className="size-4" />} onClick={() => setMessages((current) => [...current, { side, text: '' }])}>
              افزودن پیام {side === 'a' ? names.a || 'طرف اول' : names.b || 'طرف دوم'}
            </Button>
          ))}
        </div>
      </div>

      <Preview source={built} />
      <SaveBar onSave={() => onSubmit(built)} />
    </div>
  )
}

// ───────────────────────────── long quote and divider

function LongQuoteEditor({
  quote,
  onSubmit,
  resolveAsset,
}: {
  quote: { text: string; form: 'flag' | 'pair' }
  onSubmit: (source: string) => void
  resolveAsset?: RichTextEditorProps['resolveAsset']
}) {
  const [text, setText] = useState(quote.text)
  const [form, setForm] = useState(quote.form)
  const built = useMemo(() => buildLongQuote({ text, form }), [form, text])

  return (
    <div className="grid gap-4">
      <div role="radiogroup" aria-label="نوع نقل‌قول" className="flex flex-wrap gap-2">
        {[
          { value: 'flag' as const, label: 'بازشدنی', hint: 'چند خط اول دیده می‌شود و با کلیک باز می‌شود' },
          { value: 'pair' as const, label: 'کامل', hint: 'همهٔ متن از ابتدا دیده می‌شود' },
        ].map((option) => (
          <label key={option.value} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border px-3 text-sm ${form === option.value ? 'border-[var(--brand)] bg-[var(--surface-alt)] font-bold' : 'border-[var(--border-light)]'}`}>
            <input type="radio" name="quote-form" checked={form === option.value} onChange={() => setForm(option.value)} className="accent-[var(--brand)]" />
            <span>{option.label}</span>
            <span className="text-xs text-[var(--text-secondary)]">{option.hint}</span>
          </label>
        ))}
      </div>
      <Field label="متن نقل‌قول" htmlFor="quote-text" hint="می‌توانید پررنگ، فهرست و فرمول هم بنویسید.">
        <MiniMarkdownField label="متن نقل‌قول" value={text} onChange={setText} minHeight="8rem" resolveAsset={resolveAsset} />
      </Field>
      <Preview source={built} />
      <SaveBar onSave={() => onSubmit(built)} />
    </div>
  )
}

function DividerEditor({ divider, onSubmit }: { divider: { text: string; id: string }; onSubmit: (source: string) => void }) {
  const [text, setText] = useState(divider.text)
  const [id, setId] = useState(divider.id)
  const built = useMemo(() => buildDivider({ text, id }), [id, text])

  return (
    <div className="grid gap-4">
      <Field label="متن جداکننده" htmlFor="divider-text" hint="این متن در میان خط دیده می‌شود.">
        <input id="divider-text" value={text} onChange={(event) => setText(event.target.value)} className={controlClassName} />
      </Field>
      <Field label="شناسه (اختیاری)" htmlFor="divider-id" hint="برای اینکه بتوان از جای دیگری به این بخش پیوند داد.">
        <input id="divider-id" dir="ltr" value={id} onChange={(event) => setId(event.target.value)} className={controlClassName} />
      </Field>
      <Preview source={built} />
      <SaveBar disabled={!text.trim()} onSave={() => onSubmit(built)} />
    </div>
  )
}

// ───────────────────────────── footnote / link definition

function NamedBlockEditor({
  named,
  onSubmit,
  resolveAsset,
}: {
  named: { kind: 'footnote' | 'definition'; label: string; value: string; title?: string }
  onSubmit: (source: string) => void
  resolveAsset?: RichTextEditorProps['resolveAsset']
}) {
  const [label, setLabel] = useState(named.label)
  const [value, setValue] = useState(named.value)
  const [title, setTitle] = useState(named.title ?? '')

  const built = useMemo(
    () => (named.kind === 'footnote' ? buildFootnote({ label, value }) : buildLinkDefinition({ label, value, title })),
    [label, named.kind, title, value],
  )

  return (
    <div className="grid gap-4">
      <Field
        label={named.kind === 'footnote' ? 'شماره یا نام پانویس' : 'نام تعریف'}
        htmlFor="named-label"
        hint={named.kind === 'footnote' ? 'همین نام را در متن با [^نام] به کار ببرید.' : 'همین نام را در متن با [متن][نام] به کار ببرید.'}
      >
        <input id="named-label" dir="ltr" value={label} onChange={(event) => setLabel(event.target.value)} className={controlClassName} />
      </Field>

      {named.kind === 'footnote' ? (
        <Field label="متن پانویس" htmlFor="named-value">
          <MiniMarkdownField label="متن پانویس" value={value} onChange={setValue} minHeight="5rem" resolveAsset={resolveAsset} />
        </Field>
      ) : (
        <>
          <Field label="نشانی" htmlFor="named-value">
            <input id="named-value" dir="ltr" value={value} onChange={(event) => setValue(event.target.value)} className={controlClassName} placeholder="https://" />
          </Field>
          <Field label="عنوان (اختیاری)" htmlFor="named-title">
            <input id="named-title" value={title} onChange={(event) => setTitle(event.target.value)} className={controlClassName} />
          </Field>
        </>
      )}

      <Preview source={built} />
      <SaveBar disabled={!label.trim() || !value.trim()} onSave={() => onSubmit(built)} />
    </div>
  )
}

// ───────────────────────────── directives (accordion, alert, …)

const FLAGS = [
  { key: 'faq', label: 'پرسش‌های متداول (برای موتور جست‌وجو)', names: ['accordion'] },
  { key: 'single', label: 'هر بار فقط یک مورد باز باشد', names: ['accordion'] },
  { key: 'ai', label: 'دکمه‌های «ادامه آموزش» و «خلاصه‌کردن» با هوش مصنوعی در این آکاردئون', names: ['accordion'] },
] as const

const DIRECTIVE_LABELS: Record<string, string> = {
  accordion: 'آکاردئون پرسش‌ها',
  quiz: 'آزمون سنجش یادگیری',
  question: 'پرسش آزمون',
  alert: 'پیام برجسته',
  tabs: 'زبانه‌ها',
  columns: 'ستون‌ها',
  gallery: 'گالری تصویر',
  figure: 'تصویر با توضیح',
  video: 'ویدئو',
  audio: 'صدا',
  embed: 'محتوای جای‌گذاشته',
  details: 'بخش بازشدنی',
  steps: 'مراحل',
  card: 'کارت',
  note: 'یادداشت',
}

const ALERT_TYPES = [
  { value: 'info', label: 'اطلاع‌رسانی' },
  { value: 'success', label: 'موفق' },
  { value: 'warning', label: 'هشدار' },
  { value: 'danger', label: 'خطر' },
]

/** Persian name of a directive attribute, so the settings form is not a list of technical keys. */
const ATTRIBUTE_LABELS: Record<string, string> = {
  link: 'نشانی فایل یا صفحه',
  src: 'نشانی فایل یا صفحه',
  url: 'نشانی صفحه',
  image: 'نشانی تصویر',
  cover: 'نشانی تصویر جلد',
  poster: 'نشانی تصویر پوستر',
  href: 'نشانی پیوند',
  caption: 'توضیح زیر تصویر یا ویدیو',
  alt: 'متن جایگزین تصویر',
  name: 'نام',
  label: 'برچسب',
  cta: 'متن دکمه',
  trigger: 'متن دکمهٔ بازکردن',
  title: 'عنوان',
  type: 'نوع',
  size: 'اندازه',
  color: 'رنگ',
  variant: 'حالت نمایش',
  'icon-name': 'نام نماد',
  options: 'گزینه‌ها (با کاما جدا کنید)',
  value: 'مقدار',
  min: 'کمینه',
  max: 'بیشینه',
  start: 'زمان شروع',
  total: 'تعداد کل',
  current: 'شمارهٔ کنونی',
  lines: 'تعداد خط',
  id: 'شناسه',
}

const ATTRIBUTE_ADDRESSES = new Set(['link', 'src', 'url', 'image', 'cover', 'poster', 'href'])
const attributeLabel = (key: string): string => ATTRIBUTE_LABELS[key] ?? `تنظیم «${key}»`
const isAddressAttribute = (key: string): boolean => ATTRIBUTE_ADDRESSES.has(key)

function DirectiveEditor({
  block,
  onSubmit,
  resolveAsset,
}: {
  block: { name: string; attributes: Record<string, string>; items: DirectiveItem[]; content: string }
  onSubmit: (source: string) => void
  resolveAsset?: RichTextEditorProps['resolveAsset']
}) {
  const [attributes, setAttributes] = useState(block.attributes)
  const [items, setItems] = useState(block.items)
  const [content, setContent] = useState(block.content)

  const built = useMemo(
    () => buildDirective({ name: block.name, attributes, items, content }),
    [attributes, block.name, content, items],
  )

  const setAttribute = (key: string, value: string, remove = false) =>
    setAttributes((current) => {
      const next = { ...current }
      if (remove) delete next[key]
      else next[key] = value
      return next
    })

  const visibleFlags = FLAGS.filter((flag) => (flag.names as readonly string[]).includes(block.name) || flag.key in attributes)

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-[var(--radius-pill)] bg-[var(--surface-alt)] px-3 py-1 text-xs font-bold">
          {DIRECTIVE_LABELS[block.name] ?? 'بلوک ساختاری'}
        </span>
      </div>

      {'title' in attributes || block.items.length === 0 ? (
        <Field label="عنوان (اختیاری)" htmlFor="directive-title">
          <input
            id="directive-title"
            value={attributes.title ?? ''}
            onChange={(event) => setAttribute('title', event.target.value, !event.target.value)}
            className={controlClassName}
          />
        </Field>
      ) : null}

      {block.name === 'alert' && (
        <Field label="نوع پیام" htmlFor="directive-alert-type">
          <select
            id="directive-alert-type"
            value={attributes.type ?? 'info'}
            onChange={(event) => setAttribute('type', event.target.value)}
            className={controlClassName}
          >
            {ALERT_TYPES.map((type) => (
              <option key={type.value} value={type.value}>{type.label}</option>
            ))}
          </select>
        </Field>
      )}

      {visibleFlags.length > 0 && (
        <fieldset className="grid gap-2 rounded-[var(--radius-md)] border border-[var(--border-light)] p-3">
          <legend className="px-1 text-xs font-bold">تنظیمات</legend>
          {visibleFlags.map((flag) => (
            <label key={flag.key} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className={checkboxClassName}
                checked={flag.key in attributes}
                onChange={(event) => setAttribute(flag.key, '', !event.target.checked)}
              />
              {flag.label}
            </label>
          ))}
        </fieldset>
      )}

      {block.items.length > 0 ? (
        <div className="grid gap-2">
          <span className="text-sm font-bold">موردها</span>
          {items.map((item, index) => (
            <div key={index} className="grid gap-2 rounded-[var(--radius-md)] border border-[var(--border-light)] p-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  aria-label={`عنوان مورد ${index + 1}`}
                  value={item.title}
                  onChange={(event) => setItems((current) => current.map((entry, position) => (position === index ? { ...entry, title: event.target.value } : entry)))}
                  className={`${controlClassName} min-h-9 flex-1 text-sm`}
                  placeholder="عنوان مورد"
                />
                <label className="flex items-center gap-1 text-xs" title="دکمهٔ «کپی محتوا» را به این مورد اضافه می‌کند؛ کلیک روی آن آکاردئون را باز و بسته نمی‌کند.">
                  <input
                    type="checkbox"
                    className={checkboxClassName}
                    checked={item.copy}
                    onChange={(event) => setItems((current) => current.map((entry, position) => (position === index ? { ...entry, copy: event.target.checked } : entry)))}
                  />
                  کپی محتوا
                </label>
                <label className="flex items-center gap-1 text-xs">
                  <input
                    type="checkbox"
                    className={checkboxClassName}
                    checked={item.open}
                    onChange={(event) => setItems((current) => current.map((entry, position) => (position === index ? { ...entry, open: event.target.checked } : entry)))}
                  />
                  باز باشد
                </label>
                <button type="button" aria-label={`حذف مورد ${index + 1}`} onClick={() => setItems((current) => current.filter((_, position) => position !== index))} className="min-h-8 min-w-8 rounded-[var(--radius-sm)] text-[var(--danger)] hover:bg-[var(--surface-alt)]">
                  <Trash2 aria-hidden="true" className="mx-auto size-3.5" />
                </button>
              </div>
              <MiniMarkdownField
                label={`محتوای مورد ${index + 1}`}
                value={item.content}
                onChange={(markdown) => setItems((current) => current.map((entry, position) => (position === index ? { ...entry, content: markdown } : entry)))}
                minHeight="4rem"
                resolveAsset={resolveAsset}
              />
            </div>
          ))}
          <Button size="sm" variant="secondary" icon={<Plus aria-hidden="true" className="size-4" />} onClick={() => setItems((current) => [...current, { title: '', open: false, copy: false, content: '' }])}>
            افزودن مورد
          </Button>
          <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">
            SVG اختیاری: اگر می‌خواهید کنار عنوانِ مورد یک SVG نمایش داده شود، داخل محتوای همان مورد یک بلوک کد با زبان{' '}
            <code dir="ltr">svg-title</code> بگذارید؛ برای SVG انتهای محتوا (مثلاً در محتوای طولانی) از زبان{' '}
            <code dir="ltr">svg-foot</code> استفاده کنید. نبود هرکدام هیچ فضای اضافه‌ای نمی‌سازد.
          </p>
        </div>
      ) : (
        <Field label="متن بلوک" htmlFor="directive-content">
          <MiniMarkdownField label="متن بلوک" value={content} onChange={setContent} minHeight="7rem" resolveAsset={resolveAsset} />
        </Field>
      )}

      <details className="rounded-[var(--radius-md)] border border-[var(--border-light)] p-2 text-sm">
        <summary className="cursor-pointer text-[var(--text-secondary)]">تنظیمات بیشتر این بلوک</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {Object.entries(attributes)
            .filter(([key]) => key !== 'title' && key !== 'type' && !visibleFlags.some((flag) => flag.key === key))
            .map(([key, value]) => (
              <Field key={key} label={attributeLabel(key)} htmlFor={`directive-attribute-${key}`}>
                <div className="flex items-center gap-1">
                  <input
                    id={`directive-attribute-${key}`}
                    dir={isAddressAttribute(key) ? 'ltr' : 'auto'}
                    value={value}
                    onChange={(event) => setAttribute(key, event.target.value)}
                    className={`${controlClassName} min-h-9 flex-1 text-sm`}
                  />
                  <button type="button" aria-label={`حذف ${attributeLabel(key)}`} className="min-h-9 min-w-9 rounded-[var(--radius-sm)] text-[var(--danger)] hover:bg-[var(--surface-alt)]" onClick={() => setAttribute(key, '', true)}>
                    <Trash2 aria-hidden="true" className="mx-auto size-3.5" />
                  </button>
                </div>
              </Field>
            ))}
          {Object.keys(attributes).filter((key) => key !== 'title' && key !== 'type' && !visibleFlags.some((flag) => flag.key === key)).length === 0 && (
            <span className="text-xs text-[var(--text-muted)] sm:col-span-2">تنظیم دیگری ندارد.</span>
          )}
        </div>
      </details>

      <Preview source={built} />
      <SaveBar onSave={() => onSubmit(built)} />
    </div>
  )
}

// ───────────────────────────── constructs without a visual form

function AdvancedEditor({ source, onSubmit }: { source: string; onSubmit: (source: string) => void }) {
  const [text, setText] = useState(source)
  const [open, setOpen] = useState(false)

  return (
    <div className="grid gap-3">
      <p className="m-0 text-sm text-[var(--text-secondary)]">
        این بلوک ساختار ویژه‌ای دارد که ویرایشگر فرم اختصاصی برایش ندارد؛ پیش‌نمایش آن همان چیزی است که خواننده
        می‌بیند. اگر لازم بود، کد آن را در بخش پیشرفته ویرایش کنید.
      </p>
      <Preview source={source} />
      <div className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-light)] p-2">
        <span className="text-xs text-[var(--text-secondary)]">ویرایش کد (برای کاربران آشنا به ساختار این بلوک)</span>
        <button type="button" onClick={() => setOpen((current) => !current)} className="inline-flex items-center gap-1 text-xs text-[var(--info)] underline">
          <ChevronDown aria-hidden="true" className={`size-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
          {open ? 'بستن' : 'باز کردن'}
        </button>
      </div>
      {open && (
        <Field label="ساختار بلوک" htmlFor="advanced-source" hint="تنها جایی که ساختار خام دیده می‌شود، و فقط وقتی خودتان بخواهید.">
          <textarea id="advanced-source" dir="auto" rows={12} value={text} onChange={(event) => setText(event.target.value)} className={`${controlClassName} font-mono text-xs`} />
        </Field>
      )}
      <Preview source={text} />
      <SaveBar disabled={!text.trim()} onSave={() => onSubmit(text.trim())} />
    </div>
  )
}
