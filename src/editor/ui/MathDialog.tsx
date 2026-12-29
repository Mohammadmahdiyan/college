import { useMemo, useState } from 'react'
import { Check, Trash2 } from 'lucide-react'
import { Button, Field, Modal } from '../../components/editor/ui'
import { MathFieldInput } from '../../components/editor/MathFieldInput'
import { Formula } from '../../components/math/Formula'
import { cleanEditableLatex, latexProblem, normalizeLatex } from '../math/latex'

/**
 * The full formula builder: the MathLive field (with the university symbol palette — fractions, roots, integrals,
 * matrices, statistics, physics, Greek), a live preview through the same MathJax renderer as the page, the
 * inline/display choice, and — optionally — the LaTeX source for people who want it.
 */
export function MathDialog({
  open,
  mode,
  initialLatex,
  initialDisplay,
  initialGroup,
  onClose,
  onSubmit,
  onDelete,
}: {
  open: boolean
  mode: 'insert' | 'edit'
  initialLatex: string
  initialDisplay: boolean
  initialGroup?: string
  onClose: () => void
  onSubmit: (latex: string, display: boolean) => void
  onDelete?: () => void
}) {
  const [latex, setLatex] = useState(initialLatex)
  const [display, setDisplay] = useState(initialDisplay)
  const cleaned = useMemo(() => cleanEditableLatex(latex), [latex])
  const problem = useMemo(() => (cleaned ? latexProblem(cleaned) : null), [cleaned])
  // A template shows its empty slots as squares, so the author sees where to type.
  const preview = useMemo(() => normalizeLatex(latex.replace(/#\?/g, '\\square')), [latex])
  const canSubmit = Boolean(cleaned) && !problem

  return (
    <Modal
      title={mode === 'insert' ? 'ساخت فرمول' : 'ویرایش فرمول'}
      open={open}
      onClose={onClose}
      className="max-w-2xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div>
            {mode === 'edit' && onDelete && (
              <Button type="button" variant="danger" size="sm" icon={<Trash2 aria-hidden="true" className="size-4" />} onClick={onDelete}>
                حذف فرمول
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>انصراف</Button>
            <Button
              type="button"
              variant="primary"
              icon={<Check aria-hidden="true" className="size-4" />}
              disabled={!canSubmit}
              onClick={() => {
                if (!canSubmit) return
                onSubmit(cleaned, display)
              }}
            >
              {mode === 'insert' ? 'درج فرمول' : 'ذخیرهٔ فرمول'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="grid gap-4">
        <div role="radiogroup" aria-label="نوع فرمول" className="flex flex-wrap gap-2">
          {[
            { value: false, label: 'داخل خط', hint: 'در میان نوشته، مثل $x^2$' },
            { value: true, label: 'جدا و وسط‌چین', hint: 'در خط خودش، برای فرمول‌های بزرگ' },
          ].map((option) => (
            <label
              key={String(option.value)}
              className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border px-3 text-sm ${
                display === option.value ? 'border-[var(--brand)] bg-[var(--surface-alt)] font-bold' : 'border-[var(--border-light)]'
              }`}
            >
              <input
                type="radio"
                name="math-display"
                checked={display === option.value}
                onChange={() => setDisplay(option.value)}
                className="accent-[var(--brand)]"
              />
              <span>{option.label}</span>
              <span className="text-xs text-[var(--text-secondary)]">{option.hint}</span>
            </label>
          ))}
        </div>

        <Field label="فرمول" htmlFor="math-dialog-field" hint="با دکمه‌های نماد یا صفحه‌کلید بنویسید؛ نتیجه همان لحظه نمایش داده می‌شود.">
          <MathFieldInput
            key={`${mode}-${initialLatex}-${initialGroup ?? ''}`}
            id="math-dialog-field"
            value={latex}
            onChange={setLatex}
            initialGroup={initialGroup}
          />
        </Field>

        <div className="grid gap-1 rounded-[var(--radius-md)] border border-[var(--border-light)] bg-[var(--surface-alt)] p-3">
          <span className="text-xs font-medium text-[var(--text-secondary)]">پیش‌نمایش (همان نمایش صفحهٔ منتشرشده)</span>
          <div className="overflow-x-auto py-2 text-center">
            {preview ? <Formula latex={preview} display={display} /> : <span className="text-sm text-[var(--text-muted)]">هنوز فرمولی نوشته نشده است.</span>}
          </div>
        </div>

        {problem && (
          <p role="alert" className="m-0 rounded-[var(--radius-sm)] bg-[var(--surface-alt)] px-3 py-2 text-sm text-[var(--danger)]">
            {problem}
          </p>
        )}
      </div>
    </Modal>
  )
}
