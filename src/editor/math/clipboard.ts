import { looksLikeBareLatex, normalizeLatex } from './latex.ts'

/**
 * Maths recognition for plain-text clipboard content, the way it arrives from ChatGPT, Wolfram, textbooks and
 * chat messages: `$$…$$`, `\[…\]`, `\(…\)` and `$…$` become formulas; a text that is nothing but LaTeX becomes one
 * formula. Everything else stays exactly as copied.
 */

export type MathSegment =
  | { type: 'text'; value: string }
  | { type: 'math'; value: string; display: boolean }

/** `$…$` is only taken as maths when it does not look like money (`$5`, `$1,200`). */
function isSingleDollarMath(content: string): boolean {
  const value = content.trim()
  if (!value || value.includes('\n')) return false
  if (/^\d+(?:[.,]\d+)?$/.test(value)) return false
  if (/^\s/.test(content) || /\s$/.test(content)) return false
  return true
}

/** Splits a text into prose and formulas. Never throws away text: anything that is not a formula is a text segment. */
export function splitMathInText(text: string): MathSegment[] {
  if (!text) return []
  if (looksLikeBareLatex(text)) return [{ type: 'math', value: normalizeLatex(text), display: false }]

  const pattern = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\$])\$(?![\s$])([^$\n]+?)\$(?!\$)/g
  const segments: MathSegment[] = []
  let cursor = 0
  for (const match of text.matchAll(pattern)) {
    const display = match[1] !== undefined || match[2] !== undefined
    const body = match[1] ?? match[2] ?? match[3] ?? match[4] ?? ''
    if (!display && match[4] !== undefined && !isSingleDollarMath(body)) continue
    const start = match.index ?? 0
    if (start > cursor) segments.push({ type: 'text', value: text.slice(cursor, start) })
    segments.push({ type: 'math', value: normalizeLatex(body), display })
    cursor = start + match[0].length
  }
  if (cursor < text.length) segments.push({ type: 'text', value: text.slice(cursor) })
  if (!segments.length) segments.push({ type: 'text', value: text })
  return segments
}

/**
 * Does pasted plain text carry Markdown/LaTeX the user expects to keep as formatting (ChatGPT output, a README
 * snippet)? Plain prose is pasted as plain text; this asks whether there is something to convert.
 */
export function looksLikeMarkdown(text: string): boolean {
  if (/\$\$[\s\S]+\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)/.test(text)) return true
  if (/^#{1,6}\s+\S/m.test(text)) return true
  if (/\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|`[^`\n]+`/.test(text)) return true
  if (/^\s*(?:[-*+]|\d+[.)])\s+\S/m.test(text)) return true
  if (/^\s*>\s+\S/m.test(text)) return true
  if (/^ {0,3}(?:`{3,}|~{3,})[\w-]*\s*$/m.test(text)) return true
  if (/!\[[^\]]*\]\([^)\s]+\)|\[[^\]]+\]\([^)\s]+\)/.test(text)) return true
  // A line that IS a directive (`:::alert{…}`, `::ai-practice{…}`): the Markdown reader turns it into a special block.
  if (/^ {0,3}:{2,}[A-Za-z][\w-]*(?:\{[^}]*\})?\s*$/m.test(text)) return true
  return false
}
