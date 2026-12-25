import { useState } from 'react'
import { RotateCcw, Sparkles, X } from 'lucide-react'
import { toast } from 'react-toastify'
import { copyToClipboard } from '../lib/clipboard'
import {
  prefillsPrompt,
  readSummaryAi,
  saveSummaryAi,
  summaryAiAddress,
  summaryAis,
  type SummaryAi,
  type SummaryAiId,
} from '../lib/summaryAi'
import { AiIcon } from './AiIcons'
import { AiPicker } from './AiPicker'

/** پیش‌فرض دکمه: همان متنی که کاربر بیشتر وقت‌ها می‌خواهد به هوش مصنوعی بگوید. */
export const DEFAULT_AI_PRACTICE_PROMPT = 'این مبحث رو یاد نگرفتم؛ برم هوش مصنوعی بیشتر باهام تمرین کنه.'
const LABEL_STORAGE_KEY = 'ai-practice-label'

function readStoredLabel(): string {
  try {
    return localStorage.getItem(LABEL_STORAGE_KEY) ?? DEFAULT_AI_PRACTICE_PROMPT
  } catch {
    return DEFAULT_AI_PRACTICE_PROMPT
  }
}

/**
 * دکمهٔ سبز «برم با هوش مصنوعی تمرین کنم» در ویرایشگر. متن روی دکمه همان پراپمت است و کاربر می‌تواند عوضش کند؛
 * انتخاب هوش مصنوعی مشترک با دکمهٔ «بده هوش مصنوعی برام خلاصش کنه» است (همان کلید localStorage).
 */
export function EditorAiPracticeButton() {
  const [label, setLabel] = useState(readStoredLabel)
  const [choice, setChoice] = useState<SummaryAi | undefined>(() => readSummaryAi())
  const [picker, setPicker] = useState<'first' | 'change' | null>(null)

  const promptText = label.trim()
  const isDefault = promptText === DEFAULT_AI_PRACTICE_PROMPT

  function saveLabel(value: string) {
    setLabel(value)
    try {
      localStorage.setItem(LABEL_STORAGE_KEY, value)
    } catch {
      // Private mode: the custom text just is not remembered.
    }
  }

  function run(ai: SummaryAi) {
    if (!promptText) {
      toast.error('اول متن دکمه (و پراپمت) را بنویس.')
      return
    }
    // Both happen inside the click, so the browser lets the new tab open: the copy is started, not awaited.
    const copied = copyToClipboard({ html: '', text: promptText })
    window.open(summaryAiAddress(ai, promptText), '_blank', 'noopener,noreferrer')
    copied.then(
      () =>
        toast.success(
          prefillsPrompt(ai, promptText)
            ? `«${ai.name}» باز شد. اگر پراپمت در کادر نیامد، پیست کن (Ctrl+V).`
            : `پراپمت کپی شد؛ در «${ai.name}» پیست کن (Ctrl+V) و بفرست.`,
        ),
      () => toast.error('کپی کردن پراپمت با شکست مواجه شد.'),
    )
  }

  function choose(id: SummaryAiId) {
    const ai = summaryAis.find((item) => item.id === id)
    if (!ai) return
    saveSummaryAi(id)
    setChoice(ai)
    const runNow = picker === 'first'
    setPicker(null)
    if (runNow) run(ai)
  }

  return (
    <section
      aria-labelledby="ai-practice-heading"
      className="grid gap-3 rounded-[var(--radius-md)] border border-[color-mix(in_srgb,var(--brand)_40%,transparent)] bg-[color-mix(in_srgb,var(--brand)_7%,var(--surface-alt))] p-4"
    >
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-[color-mix(in_srgb,var(--brand)_18%,var(--surface))] text-[var(--brand)]">
          <Sparkles className="size-5" />
        </span>
        <div className="grid min-w-0 gap-1">
          <h3 id="ai-practice-heading" className="m-0 text-base font-bold">تمرین با هوش مصنوعی</h3>
          <p className="m-0 text-xs leading-6 text-[var(--text-secondary)]">
            متن دکمه را عوض کن تا همان، پراپمت تمرین با هوش مصنوعی شود؛ انتخاب هوش مصنوعی همان انتخاب دکمهٔ «بده هوش مصنوعی برام خلاصش کنه» است.
          </p>
        </div>
      </div>

      <div className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="ai-practice-label" className="text-xs font-semibold text-[var(--text-secondary)]">متن دکمه (و پراپمت)</label>
          {!isDefault && (
            <button
              type="button"
              onClick={() => saveLabel(DEFAULT_AI_PRACTICE_PROMPT)}
              title="بازگردانی متن پیش‌فرض"
              aria-label="بازگردانی متن پیش‌فرض"
              className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border-0 bg-transparent px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text)]"
            >
              <RotateCcw aria-hidden="true" className="size-4" />
              بازگردانی متن پیش‌فرض
            </button>
          )}
        </div>
        <textarea
          id="ai-practice-label"
          dir="rtl"
          rows={2}
          value={label}
          onChange={(event) => saveLabel(event.target.value)}
          className="min-h-16 w-full resize-y rounded-[var(--radius-sm)] border border-[var(--border-light)] bg-[var(--surface)] px-3 py-2 text-sm leading-6 text-[var(--text)] focus:border-[var(--brand)] focus:outline-2 focus:outline-offset-1 focus:outline-[var(--brand)]"
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="inline-flex max-w-full items-stretch overflow-hidden rounded-full border border-[color-mix(in_srgb,var(--brand)_70%,black)] bg-[var(--brand)] text-[var(--brand-contrast)] shadow-md shadow-[color-mix(in_srgb,var(--brand)_35%,transparent)]">
          <button
            type="button"
            aria-haspopup={choice ? undefined : 'dialog'}
            onClick={() => (choice ? run(choice) : setPicker('first'))}
            title={choice ? `ارسال این پراپمت به ${choice.name}` : 'انتخاب هوش مصنوعی و ارسال پراپمت'}
            className="inline-flex max-w-full cursor-pointer flex-wrap items-center justify-center gap-2 border-0 bg-transparent px-5 py-3 text-center text-sm font-bold leading-6 transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
          >
            <Sparkles aria-hidden="true" className="size-5 shrink-0" />
            <span className="whitespace-pre-wrap break-words">{promptText || 'متن دکمه را بنویس…'}</span>
            {choice && (
              <span className="inline-flex items-center opacity-90" title={choice.name}>
                <AiIcon id={choice.id} className="size-6" />
                <span className="sr-only">{choice.name}</span>
              </span>
            )}
          </button>
          {choice && (
            <button
              type="button"
              onClick={() => setPicker('change')}
              aria-label="تغییر هوش مصنوعی"
              title="تغییر هوش مصنوعی"
              className="inline-flex cursor-pointer items-center border-0 border-s border-[color-mix(in_srgb,var(--brand-contrast)_35%,transparent)] bg-transparent px-3 text-[var(--brand-contrast)] opacity-80 transition hover:bg-black/10 hover:opacity-100"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          )}
        </div>
        <p className="m-0 text-xs leading-6 text-[var(--text-secondary)]">
          پراپمت در کلیپ‌بورد کپی می‌شود؛ اگر کادر چت پر نشد، پیست کن (Ctrl+V) و بفرست.
        </p>
      </div>

      {picker && <AiPicker title="کدوم هوش مصنوعی می‌خوای پراپمت رو بدی؟" current={choice?.id} onChoose={choose} onClose={() => setPicker(null)} />}
    </section>
  )
}
