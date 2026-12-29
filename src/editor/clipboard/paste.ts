import type { Schema } from '@tiptap/pm/model'
import type { NodeJson } from '../model/types.ts'
import { htmlToBlocks } from '../markdown/html.ts'
import { parseMarkdownToBlocks } from '../markdown/parse.ts'
import { looksLikeMarkdown, splitMathInText } from '../math/clipboard.ts'

/**
 * Clipboard → editor blocks.
 *
 * The editor receives what other programs put on the clipboard and turns it into real content:
 *
 * 1. HTML (ChatGPT, Word, Wikipedia, the site itself): MathML, KaTeX with a TeX annotation and our own
 *    `data-latex` formulas become formulas; headings, lists, tables, links and bold/italic/colour stay formatting.
 * 2. Plain text that carries Markdown (`**bold**`, `##`, `- `, `$…$`, `\(…\)`) is read as Markdown.
 * 3. Plain text with formulas only in `$…$` / `$$…$$` / `\(…\)` / `\[…\]` keeps those formulas.
 * 4. Everything else is pasted as plain text with its line breaks, never dropped.
 *
 * Content that cannot be interpreted is not silently thrown away: it is inserted as text or as a preserved block.
 */

export interface ClipboardPayload {
  html?: string
  text?: string
}

export type PasteSource = 'html' | 'markdown' | 'math' | 'text'

export interface PasteResult {
  blocks: NodeJson[]
  source: PasteSource
  /** Something the author should know, e.g. that an equation could only be kept as text. */
  warning?: string
}

/** `\(…\)` and `\[…\]` are LaTeX delimiters the Markdown parser does not know: turn them into `$…$` / `$$…$$`. */
export function normalizeClipboardMath(text: string): string {
  let inFence = false
  return text
    .split('\n')
    .map((line) => {
      if (/^\s*(?:```|~~~)/.test(line)) {
        inFence = !inFence
        return line
      }
      if (inFence) return line
      return line
    })
    .join('\n')
    .replace(/\\\[([\s\S]+?)\\\]/g, (_match, body: string) => `$$${body}$$`)
    .replace(/\\\(([\s\S]+?)\\\)/g, (_match, body: string) => `$${body.trim()}$`)
}

function plainTextBlocks(text: string): NodeJson[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .filter((chunk) => chunk.trim() !== '')
    .map((chunk) => {
      const content: NodeJson[] = []
      chunk.split('\n').forEach((line, index) => {
        if (index > 0) content.push({ type: 'hardBreak' })
        if (line) content.push({ type: 'text', text: line })
      })
      return content.length ? { type: 'paragraph', content } : { type: 'paragraph' }
    })
}

function mathTextBlocks(text: string): NodeJson[] {
  const blocks: NodeJson[] = []
  for (const chunk of text.replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    if (!chunk.trim()) continue
    const content: NodeJson[] = []
    for (const segment of splitMathInText(chunk)) {
      if (segment.type === 'text') {
        const lines = segment.value.split('\n')
        lines.forEach((line, index) => {
          if (index > 0) content.push({ type: 'hardBreak' })
          if (line) content.push({ type: 'text', text: line })
        })
      } else if (segment.display) {
        content.push({ type: 'mathBlock', attrs: { latex: segment.value } })
      } else {
        content.push({ type: 'mathInline', attrs: { latex: segment.value } })
      }
    }
    // A display formula owns its paragraph; text around it stays in the same flow (valid Markdown block content).
    blocks.push({ type: 'paragraph', content })
  }
  return blocks
}

function validate(blocks: readonly NodeJson[], schema: Schema): NodeJson[] {
  const accepted: NodeJson[] = []
  for (const block of blocks) {
    try {
      schema.nodeFromJSON(block)
      accepted.push(block)
    } catch {
      // Never lose the text of a block the schema does not accept.
      const text = collectText(block)
      if (text.trim()) accepted.push({ type: 'paragraph', content: [{ type: 'text', text }] })
    }
  }
  return accepted
}

function collectText(node: NodeJson): string {
  if (node.type === 'text') return node.text ?? ''
  if (node.type === 'hardBreak') return '\n'
  const inner = (node.content ?? []).map(collectText).join('')
  return node.type === 'paragraph' ? inner : `${inner}\n`
}

/** Reads one clipboard payload. Returns `null` when there is nothing usable (the browser default is then kept). */
export function parseClipboardPayload(payload: ClipboardPayload, schema: Schema): PasteResult | null {
  const html = payload.html?.trim() ?? ''
  const text = payload.text ?? ''

  if (html) {
    try {
      const blocks = htmlToBlocks(html)
      if (blocks?.length) {
        const accepted = validate(blocks, schema)
        if (accepted.length) return { blocks: accepted, source: 'html' }
      }
    } catch {
      // Fall through to the plain text, which the user also has on the clipboard.
    }
  }

  if (!text.trim()) return null

  if (looksLikeMarkdown(text)) {
    const normalized = normalizeClipboardMath(text)
    try {
      const blocks = validate(parseMarkdownToBlocks(normalized, schema), schema)
      if (blocks.length) return { blocks, source: 'markdown' }
    } catch {
      // The Markdown reader did not accept it; keep the text below.
    }
  }

  const segments = splitMathInText(text)
  if (segments.some((segment) => segment.type === 'math')) {
    return { blocks: validate(mathTextBlocks(text), schema), source: 'math' }
  }

  return { blocks: validate(plainTextBlocks(text), schema), source: 'text' }
}
