import { useState } from 'react'
import { Sparkles, X } from 'lucide-react'
import { readSummaryAi, saveSummaryAi, summaryAis, type SummaryAi, type SummaryAiId } from '../../lib/summaryAi'
import { DEFAULT_AI_PRACTICE_PROMPT, runWithAi } from '../../lib/aiPractice'
import { AiIcon } from '../AiIcons'
import { AiPicker } from '../AiPicker'

/**
 * The «دکمهٔ تمرین با هوش مصنوعی» block of an article: what the author inserts with the editor and the reader
 * clicks to practice the topic with an assistant. Same behaviour and same shared assistant choice as
 * «بده هوش مصنوعی برام خلاصش کنه»; the prompt and the button text come from the directive's attributes.
 */
export function AiPracticeDirective({ label, prompt }: { label?: string; prompt?: string }) {
  const buttonText = (label ?? '').trim() || DEFAULT_AI_PRACTICE_PROMPT
  const promptText = (prompt ?? '').trim() || buttonText
  const [choice, setChoice] = useState<SummaryAi | undefined>(() => readSummaryAi())
  const [picker, setPicker] = useState<'first' | 'change' | null>(null)

  function run() {
    if (!choice) {
      setPicker('first')
      return
    }
    runWithAi(promptText, choice)
  }

  function choose(id: SummaryAiId) {
    const ai = summaryAis.find((item) => item.id === id)
    if (!ai) return
    saveSummaryAi(id)
    setChoice(ai)
    const runNow = picker === 'first'
    setPicker(null)
    if (runNow) runWithAi(promptText, ai)
  }

  return (
    <div className="not-prose my-4 flex justify-center">
      <div className="inline-flex max-w-full items-stretch overflow-hidden rounded-full border border-[color-mix(in_srgb,var(--brand)_70%,black)] bg-[var(--brand)] text-[var(--brand-contrast)] shadow-md shadow-[color-mix(in_srgb,var(--brand)_35%,transparent)]">
        <button
          type="button"
          aria-haspopup={choice ? undefined : 'dialog'}
          onClick={run}
          title={choice ? `ارسال این پراپمت به ${choice.name}` : 'انتخاب هوش مصنوعی و ارسال پراپمت'}
          className="inline-flex max-w-full cursor-pointer flex-wrap items-center justify-center gap-2 border-0 bg-transparent px-5 py-3 text-center text-sm font-bold leading-6 transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
        >
          <Sparkles aria-hidden="true" className="size-5 shrink-0" />
          <span className="whitespace-pre-wrap break-words">{buttonText}</span>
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
      {picker && <AiPicker title="کدوم هوش مصنوعی می‌خوای پراپمت رو بدی؟" current={choice?.id} onChoose={choose} onClose={() => setPicker(null)} />}
    </div>
  )
}
