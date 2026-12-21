/** Helpers for the LaTeX stored in formula nodes. Nothing here renders; it only cleans and recognises LaTeX. */

/** Removes surrounding math delimiters (`$…$`, `$$…$$`, `\(…\)`, `\[…\]`). */
export function unwrapLatexDelimiters(input: string): string {
  let value = input.trim()
  for (;;) {
    if (value.startsWith('$$') && value.endsWith('$$') && value.length >= 4) value = value.slice(2, -2).trim()
    else if (value.startsWith('\\[') && value.endsWith('\\]') && value.length >= 4) value = value.slice(2, -2).trim()
    else if (value.startsWith('\\(') && value.endsWith('\\)') && value.length >= 4) value = value.slice(2, -2).trim()
    else if (value.startsWith('$') && value.endsWith('$') && value.length >= 2) value = value.slice(1, -1).trim()
    else return value
  }
}

/** A formula is stored without its delimiters and without line breaks that only came from the file format. */
export function normalizeLatex(input: string): string {
  return unwrapLatexDelimiters(input.replace(/\r\n?/g, '\n'))
    .split('\n')
    .map((line) => line.trim())
    .filter((line, index, all) => line !== '' || (index > 0 && index < all.length - 1))
    .join('\n')
    .trim()
}

/** Replaces a bare `$` so it cannot end the `$…$` it is written inside. */
export function escapeDollarInLatex(latex: string): string {
  return latex.replace(/(?<!\\)\$/g, '\\$')
}

/** Formulas that are written inline but are really a block (matrices, aligned systems, big operators). */
export function prefersDisplay(latex: string): boolean {
  return /\\begin\{(?:matrix|pmatrix|bmatrix|vmatrix|Vmatrix|Bmatrix|cases|aligned|align|gathered|array)\}/.test(latex)
}

/**
 * Is this whole string LaTeX rather than prose with a formula in it? Used for clipboard text that has no delimiters
 * (some tools copy `\frac{1}{2}` alone). Deliberately conservative: prose in Persian/Arabic or a normal sentence of
 * several words is never taken for LaTeX.
 */
export function looksLikeBareLatex(value: string): boolean {
  const text = value.trim()
  if (!text) return false
  if (/[\u0600-\u06FF]/.test(text)) return false
  if (text.length > 400) return false
  const hasCommand = /\\[A-Za-z]+/.test(text)
  const hasScript = /\^\{|_\{|\^[0-9A-Za-z]|_[0-9A-Za-z]/.test(text)
  const hasEnvironment = /\\begin\{/.test(text)
  if (!hasCommand && !hasScript && !hasEnvironment) return false
  // A sentence with a formula in it is not a formula: allow only whitespace, braces, digits, operators and commands.
  return /^[\s0-9A-Za-z\\{}()[\]^_+\-*/=<>.,:;!|'"&%$~]+$/.test(text)
}

/** What MathLive can leave behind after an editing session (an unfilled placeholder). */
export function cleanEditableLatex(input: string): string {
  let text = normalizeLatex(
    input
      .replace(/\\placeholder\{\}/g, '')
      .replace(/#\?/g, '')
      .replace(/#0/g, ''),
  )
  // A slot that was never filled leaves an empty command (`\frac{}{}`, `\sqrt{}`) or an empty script (`x^{}`):
  // they are not a formula, so they disappear instead of being saved as broken LaTeX.
  let previous = ''
  while (previous !== text) {
    previous = text
    text = text.replace(/\\[A-Za-z]+(?:\{\s*\})+/g, '')
    text = text.replace(/[\^_]\{\s*\}/g, '')
    text = text.replace(/\s{2,}/g, ' ')
  }
  // Nothing but punctuation was left: the author closed the field without writing a formula.
  return /^[^\p{L}\p{N}]*$/u.test(text) ? '' : text.trim()
}

/** A quick, non-fatal check used before saving a formula: unbalanced braces/fences are almost always a typo. */
export function latexProblem(latex: string): string | null {
  const text = latex.trim()
  if (!text) return 'فرمول خالی است.'
  let depth = 0
  for (const character of text.replace(/\\[{}]/g, '')) {
    if (character === '{') depth += 1
    else if (character === '}') depth -= 1
    if (depth < 0) return 'آکولاد بسته بدون آکولاد باز.'
  }
  if (depth !== 0) return 'آکولاد باز بدون آکولاد بسته.'
  const left = (text.match(/\\left(?![a-zA-Z])/g) ?? []).length
  const right = (text.match(/\\right(?![a-zA-Z])/g) ?? []).length
  if (left !== right) return 'تعداد \\left و \\right برابر نیست.'
  const environments: string[] = []
  for (const match of text.matchAll(/\\(begin|end)\{([^}]+)\}/g)) {
    if (match[1] === 'begin') environments.push(match[2])
    else if (environments.pop() !== match[2]) return `محیط ${match[2]} درست بسته نشده است.`
  }
  if (environments.length) return `محیط ${environments[environments.length - 1]} بسته نشده است.`
  return null
}
