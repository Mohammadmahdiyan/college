import { useState } from 'react'
import { Check, Trash2, Upload } from 'lucide-react'
import { Button, Field, Modal } from '../../components/editor/ui'
import { checkboxClassName, controlClassName } from '../../components/editor/ui.styles'

/** A link on the selected words, or new linked text when nothing is selected. */
export function LinkDialog({
  open,
  initialUrl,
  initialText,
  hasSelection,
  onClose,
  onSubmit,
  onRemove,
}: {
  open: boolean
  initialUrl: string
  initialText: string
  hasSelection: boolean
  onClose: () => void
  onSubmit: (url: string, text: string) => void
  onRemove?: () => void
}) {
  const [url, setUrl] = useState(initialUrl)
  const [text, setText] = useState(initialText)
  const [error, setError] = useState<string | null>(null)

  const submit = () => {
    const clean = url.trim()
    if (!clean) {
      setError('نشانی پیوند را بنویسید.')
      return
    }
    if (!/^(https?:\/\/|mailto:|tel:|\/|\.\/|#)/i.test(clean)) {
      setError('نشانی باید با https:// یا mailto: یا ./ (فایل کنار نوشته) شروع شود.')
      return
    }
    if (!hasSelection && !text.trim()) {
      setError('متنی که پیوند شود را بنویسید.')
      return
    }
    onSubmit(clean, text.trim())
  }

  return (
    <Modal
      title={hasSelection ? 'پیوند روی متن انتخاب‌شده' : 'افزودن پیوند'}
      open={open}
      onClose={onClose}
      className="max-w-lg"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div>
            {initialUrl && onRemove && (
              <Button variant="danger" size="sm" icon={<Trash2 aria-hidden="true" className="size-4" />} onClick={onRemove}>
                حذف پیوند
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>انصراف</Button>
            <Button variant="primary" icon={<Check aria-hidden="true" className="size-4" />} onClick={submit}>
              {hasSelection ? 'پیوند کردن' : 'درج پیوند'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="grid gap-3">
        {!hasSelection && (
          <Field label="متن پیوند" htmlFor="link-text">
            <input
              id="link-text"
              value={text}
              onChange={(event) => setText(event.target.value)}
              className={controlClassName}
              placeholder="مثلاً: این نوشته"
              autoFocus
            />
          </Field>
        )}
        <Field
          label="نشانی پیوند"
          htmlFor="link-url"
          error={error ?? undefined}
          hint="برای نوشته‌های دیگر همین سایت، نشانی نسبی مانند /college/p/… هم پذیرفته است."
        >
          <input
            id="link-url"
            dir="ltr"
            value={url}
            onChange={(event) => {
              setUrl(event.target.value)
              setError(null)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                submit()
              }
            }}
            className={controlClassName}
            placeholder="https://"
            autoFocus={hasSelection}
          />
        </Field>
      </div>
    </Modal>
  )
}

export function ImageDialog({
  open,
  mode = 'insert',
  initialSrc = '',
  initialAlt = '',
  initialTitle = '',
  onClose,
  onSubmit,
  registerFile,
}: {
  open: boolean
  mode?: 'insert' | 'edit'
  initialSrc?: string
  initialAlt?: string
  initialTitle?: string
  onClose: () => void
  onSubmit: (image: { src: string; alt: string; title: string }) => void
  registerFile?: (file: File) => string
}) {
  const [src, setSrc] = useState(initialSrc)
  const [alt, setAlt] = useState(initialAlt)
  const [title, setTitle] = useState(initialTitle)
  const [error, setError] = useState<string | null>(null)

  const submit = () => {
    const clean = src.trim()
    if (!clean) {
      setError('نشانی تصویر یا فایل آن را انتخاب کنید.')
      return
    }
    if (!/^(https?:\/\/|data:image\/|blob:|\/?\.?\/|\.\/)/i.test(clean)) {
      setError('نشانی تصویر باید با https:// یا ./ (فایل کنار نوشته) شروع شود.')
      return
    }
    onSubmit({ src: clean, alt: alt.trim(), title: title.trim() })
  }

  return (
    <Modal
      title={mode === 'edit' ? 'ویرایش تصویر' : 'درج تصویر'}
      open={open}
      onClose={onClose}
      className="max-w-lg"
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>انصراف</Button>
          <Button variant="primary" icon={<Check aria-hidden="true" className="size-4" />} onClick={submit}>
            {mode === 'edit' ? 'ذخیرهٔ تصویر' : 'درج تصویر'}
          </Button>
        </div>
      }
    >
      <div className="grid gap-3">
        <Field label="نشانی تصویر" htmlFor="image-url" error={error ?? undefined} hint="تصویر می‌تواند از اینترنت باشد یا فایلی که همین‌جا بارگذاری می‌کنید.">
          <input
            id="image-url"
            dir="ltr"
            value={src}
            onChange={(event) => {
              setSrc(event.target.value)
              setError(null)
            }}
            className={controlClassName}
            placeholder="https://…"
          />
        </Field>
        {registerFile && (
          <label className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] px-3 text-sm">
            <Upload aria-hidden="true" className="size-4" />
            بارگذاری تصویر از رایانه
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (!file) return
                const path = registerFile(file)
                setSrc(path)
                if (!alt.trim()) setAlt(file.name.replace(/\.[^.]+$/, ''))
                setError(null)
                event.target.value = ''
              }}
            />
          </label>
        )}
        <Field label="توضیح تصویر (برای دسترس‌پذیری)" htmlFor="image-alt" hint="برای کسانی که تصویر را نمی‌بینند؛ خالی نگذارید.">
          <input id="image-alt" value={alt} onChange={(event) => setAlt(event.target.value)} className={controlClassName} />
        </Field>
        <Field label="عنوان (اختیاری)" htmlFor="image-title" hint="زیرنویسی که با نگه‌داشتن نشانگر روی تصویر دیده می‌شود.">
          <input id="image-title" value={title} onChange={(event) => setTitle(event.target.value)} className={controlClassName} />
        </Field>
      </div>
    </Modal>
  )
}

export function TableDialog({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean
  onClose: () => void
  onSubmit: (options: { rows: number; cols: number; withHeaderRow: boolean }) => void
}) {
  const [rows, setRows] = useState(3)
  const [cols, setCols] = useState(3)
  const [withHeaderRow, setWithHeaderRow] = useState(true)

  return (
    <Modal
      title="درج جدول"
      open={open}
      onClose={onClose}
      className="max-w-sm"
      footer={
        <div className="flex w-full justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>انصراف</Button>
          <Button variant="primary" onClick={() => onSubmit({ rows, cols, withHeaderRow })}>درج جدول</Button>
        </div>
      }
    >
      <div className="grid gap-3">
        <Field label="تعداد سطر" htmlFor="table-rows">
          <input
            id="table-rows"
            type="number"
            min={2}
            max={30}
            value={rows}
            onChange={(event) => setRows(Math.min(30, Math.max(2, Number(event.target.value) || 2)))}
            className={controlClassName}
          />
        </Field>
        <Field label="تعداد ستون" htmlFor="table-cols">
          <input
            id="table-cols"
            type="number"
            min={2}
            max={10}
            value={cols}
            onChange={(event) => setCols(Math.min(10, Math.max(2, Number(event.target.value) || 2)))}
            className={controlClassName}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={withHeaderRow} onChange={(event) => setWithHeaderRow(event.target.checked)} className={checkboxClassName} />
          سطر اول سرستون باشد
        </label>
      </div>
    </Modal>
  )
}
