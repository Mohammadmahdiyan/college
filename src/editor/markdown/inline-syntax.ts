import { emojiKey, parseMiniOptions, type MiniOptions } from '../../lib/inline.ts'
import { honorifics } from '../../lib/honorifics.ts'
import { isEmoji } from '../../lib/emojiRegistry.ts'

/**
 * The project's own inline syntaxes, recognised while reading Markdown so the author sees the picture/label and not
 * the notation: honorifics `(ص)`, mini text `((x))(سایز: کوچک)`, stickers `{😂}` / `😂`, spoilers `||…||` and
 * tooltips `:tooltip[text]{text="hint"}`. Code spans are never touched (the caller does not run this on code).
 */

export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'honorific'; key: string }
  | { type: 'mini'; text: string; options: MiniOptions }
  | { type: 'emoji'; name: string; literal: string }
  | { type: 'spoiler'; children: InlineToken[]; animation: string }
  | { type: 'tooltip'; text: string; hint: string; source: string }

const HONORIFIC_KEYS = Object.keys(honorifics).sort((first, second) => second.length - first.length)
const HONORIFIC_PATTERN = HONORIFIC_KEYS.map((key) => key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')

/** One pass over the text; each alternative is checked for validity (a `{word}` is only an emoji if it is registered). */
const TOKEN_PATTERN = new RegExp(
  [
    String.raw`\(\(([^()\n]+?)\)\)(?:\(([^()\n]*)\))?`,
    HONORIFIC_PATTERN ? String.raw`\(\s*(${HONORIFIC_PATTERN})\s*\)` : String.raw`(?!x)x`,
    String.raw`:tooltip\[([^\]\n]*)\](\{[^}\n]*\}|\[[^\]\n]*\])?`,
    String.raw`\|\|([^|\n]+)\|\|(?:\{متن انیمیشن:([^}]*)\})?`,
    String.raw`\{([^{}\n]+)\}`,
    String.raw`(\p{Extended_Pictographic}[\uFE0F\u{1F3FB}-\u{1F3FF}]*(?:\u200D\p{Extended_Pictographic}[\uFE0F\u{1F3FB}-\u{1F3FF}]*)*)`,
  ].join('|'),
  'gu',
)

function readAttribute(raw: string | undefined, name: string): string {
  if (!raw) return ''
  const match = new RegExp(`${name}\\s*=\\s*"([^"]*)"`).exec(raw)
  return match ? match[1] : ''
}

/** Splits a text run into plain text and the project's inline constructs. */
export function tokenizeInline(text: string): InlineToken[] {
  if (!text) return []
  const tokens: InlineToken[] = []
  let cursor = 0
  const pushText = (value: string) => {
    if (!value) return
    const last = tokens[tokens.length - 1]
    if (last?.type === 'text') last.value += value
    else tokens.push({ type: 'text', value })
  }

  for (const match of text.matchAll(TOKEN_PATTERN)) {
    const start = match.index ?? 0
    const [whole, miniText, miniOptions, honorificKey, tooltipText, tooltipAttributes, spoilerText, animation, emojiName, literalEmoji] = match
    if (miniText !== undefined) {
      pushText(text.slice(cursor, start))
      tokens.push({ type: 'mini', text: miniText.trim(), options: parseMiniOptions(miniOptions) })
      cursor = start + whole.length
      continue
    }
    if (honorificKey !== undefined) {
      const key = honorificKey.trim()
      if (!Object.prototype.hasOwnProperty.call(honorifics, key)) continue
      pushText(text.slice(cursor, start))
      tokens.push({ type: 'honorific', key })
      cursor = start + whole.length
      continue
    }
    if (tooltipText !== undefined) {
      pushText(text.slice(cursor, start))
      tokens.push({ type: 'tooltip', text: tooltipText, hint: readAttribute(tooltipAttributes, 'text'), source: whole })
      cursor = start + whole.length
      continue
    }
    if (spoilerText !== undefined) {
      pushText(text.slice(cursor, start))
      tokens.push({ type: 'spoiler', children: tokenizeInline(spoilerText), animation: animation ?? '' })
      cursor = start + whole.length
      continue
    }
    const name = emojiName !== undefined ? emojiKey(emojiName) : literalEmoji !== undefined ? emojiKey(literalEmoji) : ''
    if (!name || !isEmoji(name)) continue
    pushText(text.slice(cursor, start))
    tokens.push({ type: 'emoji', name, literal: literalEmoji ?? '' })
    cursor = start + whole.length
  }
  pushText(text.slice(cursor))
  return tokens
}

// ───────────────────────────── tokens → editor nodes

import { appendInline, mark, withMarks, type MarkJson, type NodeJson } from '../model/types.ts'

const honorificAttrs = (key: string): Record<string, unknown> => {
  const config = honorifics[key]
  return {
    key,
    label: config.label,
    file: config.file,
    width: config.width ?? null,
    height: config.height ?? null,
    verticalAlign: config.verticalAlign ?? null,
  }
}

function tokensToNodes(tokens: readonly InlineToken[], marks: readonly MarkJson[]): NodeJson[] {
  const nodes: NodeJson[] = []
  for (const token of tokens) {
    if (token.type === 'text') {
      appendInline(nodes, [{ type: 'text', text: token.value, ...(marks.length ? { marks: [...marks] } : {}) }])
    } else if (token.type === 'honorific') {
      appendInline(nodes, [withMarks({ type: 'honorific', attrs: honorificAttrs(token.key) }, marks)])
    } else if (token.type === 'mini') {
      appendInline(nodes, [withMarks({ type: 'mini', attrs: { text: token.text, ...token.options } }, marks)])
    } else if (token.type === 'emoji') {
      appendInline(nodes, [withMarks({ type: 'emoji', attrs: { name: token.name, literal: token.literal } }, marks)])
    } else if (token.type === 'tooltip') {
      appendInline(nodes, [withMarks({ type: 'rawInline', attrs: { source: token.source, display: token.text, hint: token.hint } }, marks)])
    } else {
      const spoilerMark = mark('spoiler', token.animation ? { animation: token.animation } : undefined)
      appendInline(nodes, tokensToNodes(token.children, [...marks, spoilerMark]))
    }
  }
  return nodes
}

/**
 * The text of a Markdown text node → editor nodes. Everything in it is recognised: honorifics, mini text, stickers,
 * spoilers and tooltips. Code spans never come here.
 */
export function inlineNodesFromText(value: string, marks: readonly MarkJson[] = []): NodeJson[] {
  if (!value) return []
  return tokensToNodes(tokenizeInline(value), marks)
}
