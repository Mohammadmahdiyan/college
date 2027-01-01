/**
 * Standalone math lines: a paragraph/table-cell/list-item whose whole content
 * is a math expression — optionally with a short Persian/English label —
 * gets centred (class `md-math-line`). A formula that is part of a sentence
 * keeps the normal alignment.
 *
 * Detection is purely structural and content-based (works on the rendered
 * DOM of our own `.md-formula` wrappers, never on MathJax internals):
 * - at least one formula,
 * - no nested block structure (multi-block content is never a single line),
 * - the remaining text (formulas and split-off edge operators excluded) is a
 *   short label: at most {@link MATH_LINE_MAX_WORDS} words containing a
 *   letter or digit and at most {@link MATH_LINE_MAX_CHARS} characters,
 * - no sentence punctuation, so explanatory sentences never match.
 *
 * Tables, quiz subtrees (`[data-mcq-question]`, `.quiz-block`) and chat
 * bubbles are excluded from marking: they have their own alignment (RTL
 * start) that must not be overridden (see {@link applyMathLineCentering}).
 */
const BLOCK_DESCENDANT =
  'p, ul, ol, li, table, div, blockquote, pre, figure, h1, h2, h3, h4, h5, h6, hr, section, article, header, footer, video, audio, iframe'
const SENTENCE_PUNCTUATION = /[.،,؛.!؟?‽…]/
const BIDI_CONTROLS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g
const WORD_CHARACTER = /[\p{L}\p{N}]/u

export const MATH_LINE_MAX_WORDS = 5
export const MATH_LINE_MAX_CHARS = 48
export const MATH_LINE_CLASS = 'md-math-line'

/** Text of a line outside its formulas and split-off edge operators. */
export function mathLineText(el: Element): string {
  let text = ''
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      text += node.textContent ?? ''
      return
    }
    if (node.nodeType !== 1) return
    const element = node as Element
    if (element.classList?.contains('md-formula') || element.classList?.contains('md-formula-edge-op')) return
    if (element.tagName === 'BR') {
      text += ' '
      return
    }
    element.childNodes.forEach(walk)
  }
  el.childNodes.forEach(walk)
  return text.replace(/\s+/g, ' ').trim()
}

export function isStandaloneMathLine(el: Element): boolean {
  if (el.querySelectorAll('.md-formula').length === 0) return false
  if (el.querySelector(BLOCK_DESCENDANT)) return false
  const text = mathLineText(el).replace(BIDI_CONTROLS, '').trim()
  if (text.length > MATH_LINE_MAX_CHARS) return false
  if (SENTENCE_PUNCTUATION.test(text)) return false
  const words = text === '' ? [] : text.split(' ').filter((token) => WORD_CHARACTER.test(token))
  return words.length <= MATH_LINE_MAX_WORDS
}

/** Subtrees that must never be centred: tables, quizzes and chat bubbles. */
const EXCLUDED_SUBTREE = 'table, [data-mcq-question], .quiz-block, .md-chat'

/** (Re)marks every standalone math line inside `root` with {@link MATH_LINE_CLASS}. */
export function applyMathLineCentering(root: ParentNode): void {
  root.querySelectorAll(`.${MATH_LINE_CLASS}`).forEach((el) => el.classList.remove(MATH_LINE_CLASS))
  root.querySelectorAll('p, td, th, li').forEach((el) => {
    // Tables, quizzes and chat keep their own (RTL start) alignment;
    // centring applies to plain educational content only.
    if (el.closest(EXCLUDED_SUBTREE)) return
    if (isStandaloneMathLine(el)) el.classList.add(MATH_LINE_CLASS)
  })
}
