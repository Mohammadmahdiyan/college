/**
 * Shared «تمرین با هوش مصنوعی» logic: the default prompt, its localStorage key, and the run flow
 * (prompt always copied to the clipboard; opened in the assistant chat as well).
 * Used by the green section of step 3 and the toolbar quick button, so both always use the same text.
 */
import { toast } from 'react-toastify'
import { copyToClipboard } from './clipboard'
import { prefillsPrompt, summaryAiAddress, type SummaryAi } from './summaryAi'

/** پیش‌فرض متن دکمه: همان متنی که کاربر بیشتر وقت‌ها می‌خواهد به هوش مصنوعی بگوید. */
export const DEFAULT_AI_PRACTICE_PROMPT = 'این مبحث رو یاد نگرفتم؛ برم هوش مصنوعی بیشتر باهام تمرین کنه.'
export const AI_PRACTICE_LABEL_KEY = 'ai-practice-label'

/** The prompt text (the stored one, or the default). Raw; the caller trims for empty checks. */
export function readAiPracticePrompt(): string {
  try {
    return localStorage.getItem(AI_PRACTICE_LABEL_KEY) ?? DEFAULT_AI_PRACTICE_PROMPT
  } catch {
    return DEFAULT_AI_PRACTICE_PROMPT
  }
}

export function saveAiPracticePrompt(value: string): void {
  try {
    localStorage.setItem(AI_PRACTICE_LABEL_KEY, value)
  } catch {
    // Private mode: the custom text just is not remembered.
  }
}

/**
 * Copy the prompt and open the assistant's chat with it. Starts the copy without awaiting it so the popup
 * is not blocked. Both happen inside the click.
 */
export function runWithAi(promptText: string, ai: SummaryAi): void {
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
