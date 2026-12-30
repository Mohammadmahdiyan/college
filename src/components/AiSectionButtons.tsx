import { useState } from 'react'
import { Sparkles, ScrollText, X } from 'lucide-react'
import { readSummaryAi, saveSummaryAi, summaryAis, type SummaryAi, type SummaryAiId } from '../lib/summaryAi'
import { runWithAi } from '../lib/aiPractice'
import { buildSectionPrompt, type AiSectionMode } from '../lib/aiSection'
import { AiIcon } from './AiIcons'
import { AiPicker } from './AiPicker'

/**
 * The two per-section AI actions rendered at the bottom of every accordion of the mathematics course article:
 * «هنوز متوجه نشدم؛ ادامه آموزش با هوش مصنوعی» (the assistant reteaches the part the student did not get,
 * Socratically, until learned) and «خلاصه این مبحث» (the assistant summarizes only this section for exam review).
 *
 * The prompt always carries the text of THIS accordion, copied to the clipboard — exactly the flow of the site's
 * other AI buttons (shared assistant choice, shared picker, shared toasts).
 */
export function AiSectionButtons({ title, text }: { title: string; text: string }) {
  const [choice, setChoice] = useState<SummaryAi | undefined>(() => readSummaryAi())
  const [picker, setPicker] = useState<'first' | 'change' | null>(null)
  const [pending, setPending] = useState<AiSectionMode>('continue')

  const fire = (mode: AiSectionMode, ai?: SummaryAi) => {
    const target = ai ?? choice
    const prompt = buildSectionPrompt(mode, title, text)
    if (!target) {
      setPending(mode)
      setPicker('first')
      return
    }
    runWithAi(prompt, target)
  }

  function choose(id: SummaryAiId) {
    const ai = summaryAis.find((item) => item.id === id)
    if (!ai) return
    saveSummaryAi(id)
    setChoice(ai)
    const runNow = picker === 'first'
    setPicker(null)
    if (runNow) runWithAi(buildSectionPrompt(pending, title, text), ai)
  }

  return (
    <div className="not-prose mt-3 flex flex-wrap items-center justify-center gap-2 border-t border-[var(--border-light)] pt-3">
      <button
        type="button"
        onClick={() => fire('continue')}
        title={choice ? `ادامهٔ این بخش با ${choice.name}` : 'انتخاب هوش مصنوعی و ادامهٔ این بخش'}
        className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[color-mix(in_srgb,var(--brand)_70%,black)] bg-[var(--brand)] px-4 py-2 text-xs font-bold text-[var(--brand-contrast)] shadow-sm transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
      >
        <Sparkles aria-hidden="true" className="size-4 shrink-0" />
        هنوز متوجه نشدم؛ ادامه آموزش با هوش مصنوعی
      </button>
      <button
        type="button"
        onClick={() => fire('summarize')}
        title={choice ? `خلاصهٔ این بخش با ${choice.name}` : 'انتخاب هوش مصنوعی و خلاصهٔ این بخش'}
        className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2 text-xs font-semibold text-[var(--text)] transition hover:bg-[var(--surface-alt)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--info)]"
      >
        <ScrollText aria-hidden="true" className="size-4 shrink-0 text-[var(--brand)]" />
        خلاصه این مبحث
      </button>
      {choice && (
        <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]" title={choice.name}>
          <AiIcon id={choice.id} className="size-5" />
          <span className="sr-only">{choice.name}</span>
          <button
            type="button"
            onClick={() => setPicker('change')}
            aria-label="تغییر هوش مصنوعی"
            title="تغییر هوش مصنوعی"
            className="inline-flex cursor-pointer items-center rounded-full border-0 bg-transparent p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]"
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </span>
      )}
      {picker && (
        <AiPicker
          title="کدوم هوش مصنوعی رو ترجیح میدی؟"
          current={choice?.id}
          onChoose={choose}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  )
}
