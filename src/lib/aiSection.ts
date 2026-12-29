/**
 * Per-accordion AI prompts. Each prompt carries the text of ONE accordion of the mathematics course article, so the
 * assistant works on exactly that section — never on the whole article, never on another topic.
 *
 * Both prompts follow the same conventions as `summaryAi`'s page prompt: English instructions (assistants follow them
 * more reliably), Persian answers, and the section text fenced in triple quotes.
 */
export type AiSectionMode = 'continue' | 'summarize'

export const buildContinuePrompt = (sectionTitle: string, sectionText: string): string =>
  [
    'You are an expert, patient Persian mathematics tutor for absolute beginners, teaching a student who is reading a Persian mathematics course article titled «مقدمه‌ای بر ریاضیات».',
    '',
    `The text below is ONLY the following section of that article: «${sectionTitle}». Read it carefully, word by word, and work out how far the lesson has gone.`,
    '',
    'Then continue the lesson EXACTLY from that point:',
    '- Do not repeat anything the text already taught, not even as a short recap.',
    '- Do not switch to another topic or another section.',
    '- Keep the same teaching style: a concrete everyday example first, then the concept, then the formal definition, in Persian.',
    '- Explain every new symbol, term and formula before using it.',
    '- Give full worked steps for every new example; do not skip steps.',
    '- Add a few new examples and finish with two or three short practice exercises (with brief answers at the very end).',
    '- Raise the level gradually — a little above the current text, never beyond what this section prepares the student for.',
    '- Use LaTeX for mathematics ($...$ inline, $$...$$ display).',
    '- Answer in Persian (Farsi).',
    '',
    'Here is the section:',
    '"""',
    sectionText.trim(),
    '"""',
  ].join('\n')

export const buildSummarizePrompt = (sectionTitle: string, sectionText: string): string =>
  [
    'You are an expert Persian mathematics tutor.',
    '',
    `The text below is ONLY one section of a Persian mathematics course article titled «مقدمه‌ای بر ریاضیات»: the section «${sectionTitle}». Summarize ONLY this section; never pull in other sections, other topics, or outside material.`,
    '',
    'Write the summary in Persian (Farsi) and cover, in this order, only what the text actually contains:',
    '- the main idea (مفهوم اصلی),',
    '- the definitions and terminology (تعریف‌ها، اصطلاحات و نمادها),',
    '- the formulas and rules, with short explanations (فرمول‌ها و قوانین مهم),',
    '- the solving methods (روش‌های حل),',
    '- the important examples (مثال‌های مهم),',
    '- the common mistakes (اشتباهات رایج),',
    '- exam tips (نکات امتحانی).',
    '',
    'Be faithful: no opinions, no judgement, nothing invented, nothing added. Keep it short and structured. Use LaTeX for mathematics ($...$ inline, $$...$$ display).',
    '',
    'Here is the section:',
    '"""',
    sectionText.trim(),
    '"""',
  ].join('\n')

export const buildSectionPrompt = (mode: AiSectionMode, sectionTitle: string, sectionText: string): string =>
  mode === 'continue' ? buildContinuePrompt(sectionTitle, sectionText) : buildSummarizePrompt(sectionTitle, sectionText)
