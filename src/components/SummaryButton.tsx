import { useState } from 'react'
import { Sparkles, X } from 'lucide-react'
import { toast } from 'react-toastify'
import { copyToClipboard } from '../lib/clipboard'
import {
  buildSummaryPrompt,
  prefillsPrompt,
  readSummaryAi,
  saveSummaryAi,
  summaryAiAddress,
  summaryAis,
  type SummaryAi,
  type SummaryAiId,
  type SummaryKind,
} from '../lib/summaryAi'
import { AiIcon } from './AiIcons'
import { AiPicker } from './AiPicker'

/**
 * «بده هوش مصنوعی برام خلاصش کنه». The first click asks which assistant the reader prefers and remembers it; after
 * that the button carries that assistant's mark, with an × that asks again. Choosing runs the summary at once,
 * except when it was asked for through the ×: that only changes the preferred assistant.
 */
export function SummaryButton({ url, kind }: { url: string; kind: SummaryKind }) {
  const [choice, setChoice] = useState<SummaryAi | undefined>(() => readSummaryAi())
  const [picker, setPicker] = useState<'first' | 'change' | null>(null)

  function run(ai: SummaryAi) {
    const prompt = buildSummaryPrompt(url, kind)
    // Both happen inside the click, so the browser lets the new tab open: the copy is started, not awaited.
    const copied = copyToClipboard({ html: '', text: prompt })
    window.open(summaryAiAddress(ai, prompt), '_blank', 'noopener,noreferrer')
    copied.then(
      () =>
        toast.success(
          prefillsPrompt(ai, prompt)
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
    <>
      <div className="summary-ai inline-flex max-w-full items-stretch overflow-hidden rounded-full border border-[var(--border-strong)] bg-[var(--surface)] text-sm text-[var(--text)]">
        <button
          type="button"
          onClick={() => (choice ? run(choice) : setPicker('first'))}
          className="inline-flex cursor-pointer items-center gap-2 border-0 bg-transparent px-4 py-2 font-medium hover:bg-[var(--surface-alt)]"
        >
          <Sparkles aria-hidden="true" className="size-4 text-[var(--brand)]" />
          بده هوش مصنوعی برام خلاصش کنه
          {choice && (
            <span className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)]" title={choice.name}>
              <AiIcon id={choice.id} className="size-5" />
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
            className="inline-flex cursor-pointer items-center border-0 border-s border-[var(--border-light)] bg-transparent px-2.5 text-[var(--text-secondary)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        )}
      </div>
      {picker && <AiPicker title="کدوم هوش مصنوعی رو ترجیح میدی برات خلاصه کنه؟" current={choice?.id} onChoose={choose} onClose={() => setPicker(null)} />}
    </>
  )
}
