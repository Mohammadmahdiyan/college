import type { Fragment, Mark, Node as PMNode } from '@tiptap/pm/model'
import type { MarkJson, NodeJson } from '../model/types.ts'
import { escapeDollarInLatex } from '../math/latex.ts'
import { escapeHtmlModeText, escapeInlineText, escapeLabel, markdownTitle, markdownUrl, protectLineStarts } from './escape.ts'
import { markdownToDocJson } from './parse.ts'
import { CHART_LANGUAGE, decodeChartData, encodeChartData } from '../../cartesian/model.ts'
import { GEOMETRY_LANGUAGE, decodeFigureData, encodeFigureData } from '../../geometry/model.ts'

/**
 * Editor document → Markdown.
 *
 * Every block is written in the project's Markdown dialect. Formatting that Markdown denotes with delimiters
 * (`**bold**`, `~~struck~~`, `` `code` ``, `$x$`) is written that way; formatting it has no syntax for
 * (`<u>`, `<span style>`, `<sub>`, …) is written as the same inline HTML the public site already renders.
 *
 * Delimiters can be ambiguous when formatting overlaps (`**a*b**c*` does not mean what it looks like). The writer
 * therefore reads its own output back and compares it with the document; when a paragraph would not survive that
 * check, that paragraph is written with HTML tags instead. This is what makes saving and loading stable, which is
 * tested in `tests/editor/serialize.test.ts`.
 */

type InlineMode = 'markdown' | 'html'

interface Run {
  text: string
  marks: MarkJson[]
  /** Atoms and hard breaks are already written, text runs are escaped. */
  raw: boolean
}

interface MarkDescription {
  key: string
  order: number
  /** Written with Markdown delimiters (`**`, `*`, `~~`, backticks, brackets, `||`). */
  markdown: boolean
  open: string
  close: string
  htmlOpen: string
  htmlClose: string
}

const ORDER: Record<string, number> = {
  link: 0,
  bold: 1,
  italic: 2,
  strike: 3,
  underline: 4,
  subscript: 5,
  superscript: 6,
  textStyle: 7,
  spoiler: 8,
  code: 9,
}

/** Only attributes that change what the reader sees (and what comes back when the file is read again). */
function cleanMarkAttrs(type: string, attrs: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === null || value === undefined || value === '' || value === false) continue
    if (type === 'link' && (key === 'target' || key === 'rel' || key === 'class')) continue
    result[key] = value
  }
  return result
}

function markJson(mark: Mark): MarkJson {
  const attrs = cleanMarkAttrs(mark.type.name, mark.attrs as Record<string, unknown>)
  return { type: mark.type.name, ...(Object.keys(attrs).length ? { attrs } : {}) }
}

function styleOf(attrs: Record<string, unknown>): string {
  const parts: string[] = []
  if (attrs.color) parts.push(`color: ${String(attrs.color)}`)
  if (attrs.backgroundColor) parts.push(`background-color: ${String(attrs.backgroundColor)}`)
  if (attrs.fontSize) parts.push(`font-size: ${String(attrs.fontSize)}`)
  if (attrs.fontFamily) parts.push(`font-family: ${String(attrs.fontFamily)}`)
  return parts.join('; ')
}

function describe(markItem: MarkJson, rawText: string): MarkDescription | null {
  const type = markItem.type
  const attrs = markItem.attrs ?? {}
  const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
  switch (type) {
    case 'bold':
      return { key: 'bold', order: ORDER.bold, markdown: true, open: '**', close: '**', htmlOpen: '<strong>', htmlClose: '</strong>' }
    case 'italic':
      return { key: 'italic', order: ORDER.italic, markdown: true, open: '*', close: '*', htmlOpen: '<em>', htmlClose: '</em>' }
    case 'strike':
      return { key: 'strike', order: ORDER.strike, markdown: true, open: '~~', close: '~~', htmlOpen: '<del>', htmlClose: '</del>' }
    case 'underline':
      return { key: 'underline', order: ORDER.underline, markdown: false, open: '<u>', close: '</u>', htmlOpen: '<u>', htmlClose: '</u>' }
    case 'subscript':
      return { key: 'subscript', order: ORDER.subscript, markdown: false, open: '<sub>', close: '</sub>', htmlOpen: '<sub>', htmlClose: '</sub>' }
    case 'superscript':
      return { key: 'superscript', order: ORDER.superscript, markdown: false, open: '<sup>', close: '</sup>', htmlOpen: '<sup>', htmlClose: '</sup>' }
    case 'textStyle': {
      const style = styleOf(attrs)
      if (!style) return null
      return {
        key: `textStyle|${JSON.stringify(cleanMarkAttrs(type, attrs))}`,
        order: ORDER.textStyle,
        markdown: false,
        open: `<span style="${escapeHtml(style)}">`,
        close: '</span>',
        htmlOpen: `<span style="${escapeHtml(style)}">`,
        htmlClose: '</span>',
      }
    }
    case 'spoiler':
      return {
        key: `spoiler|${String(attrs.animation ?? '')}`,
        order: ORDER.spoiler,
        markdown: true,
        open: '||',
        close: '||',
        htmlOpen: '<span data-spoiler>',
        htmlClose: '</span>',
      }
    case 'code': {
      let fence = '`'
      while (rawText.includes(fence)) fence += '`'
      const pad = rawText.startsWith('`') || rawText.endsWith('`') || rawText.startsWith(' ') || rawText.endsWith(' ') ? ' ' : ''
      return {
        key: 'code',
        order: ORDER.code,
        markdown: true,
        open: fence + pad,
        close: pad + fence,
        htmlOpen: '<code>',
        htmlClose: '</code>',
      }
    }
    case 'link': {
      const href = String(attrs.href ?? '')
      const title = String(attrs.title ?? '')
      return {
        key: `link|${href}|${title}`,
        order: ORDER.link,
        markdown: true,
        open: '[',
        close: `](${markdownUrl(href)}${markdownTitle(title)})`,
        htmlOpen: `<a href="${escapeHtml(href)}"${title ? ` title="${escapeHtml(title)}"` : ''}>`,
        htmlClose: '</a>',
      }
    }
    default:
      return null
  }
}

/** Markdown for a single atom (formula, sticker, honorific, special inline, image, break). */
function atomMarkdown(node: PMNode): string {
  switch (node.type.name) {
    case 'mathInline': {
      const latex = savedLatex(String(node.attrs.latex ?? ''))
      return latex ? `$${escapeDollarInLatex(latex)}$` : ''
    }
    case 'mathBlock': {
      const latex = savedLatex(String(node.attrs.latex ?? ''))
      return latex ? `$$\n${latex}\n$$` : ''
    }
    case 'image': {
      const alt = escapeLabel(String(node.attrs.alt ?? ''))
      const title = String(node.attrs.title ?? '')
      return `![${alt}](${markdownUrl(String(node.attrs.src ?? ''))}${markdownTitle(title)})`
    }
    case 'emoji':
      return String(node.attrs.literal || `{${String(node.attrs.name ?? '')}}`)
    case 'honorific':
      return `(${String(node.attrs.key ?? '')})`
    case 'mini': {
      const options: string[] = []
      const size = String(node.attrs.size ?? 'medium')
      const placement = String(node.attrs.placement ?? 'top')
      const sizeWord = { small: 'کوچک', medium: 'متوسط', large: 'بزرگ' }[size] ?? 'متوسط'
      const placementWord = { top: 'بالا', middle: 'وسط', bottom: 'پایین' }[placement] ?? 'بالا'
      if (size !== 'medium' || placement !== 'top') options.push(`سایز: ${sizeWord}، قرارگیری: ${placementWord}`)
      return `((${String(node.attrs.text ?? '')}))${options.length ? `(${options.join('، ')})` : ''}`
    }
    case 'rawInline':
      return String(node.attrs.source ?? '')
    case 'hardBreak':
      return '\\\n'
    default:
      return ''
  }
}

function collectRuns(content: Fragment, mode: InlineMode): Run[] {
  const runs: Run[] = []
  content.forEach((node) => {
    if (node.type.name === 'hardBreak') {
      runs.push({ text: mode === 'html' ? '<br>' : '\\\n', marks: [], raw: true })
      return
    }
    if (node.isText) {
      const marks = node.marks.map(markJson).sort((first, second) => (ORDER[first.type] ?? 99) - (ORDER[second.type] ?? 99))
      const isCode = marks.some((item) => item.type === 'code')
      const text = isCode ? node.text ?? '' : mode === 'html' ? escapeHtmlModeText(node.text ?? '') : escapeInlineText(node.text ?? '')
      runs.push({ text, marks, raw: isCode })
      return
    }
    const marks = node.marks.map(markJson).sort((first, second) => (ORDER[first.type] ?? 99) - (ORDER[second.type] ?? 99))
    runs.push({ text: atomMarkdown(node), marks, raw: true })
  })
  return runs
}

function stackKey(item: { markItem: MarkJson; description: MarkDescription }): string {
  return `${item.markItem.type}|${JSON.stringify(cleanMarkAttrs(item.markItem.type, item.markItem.attrs ?? {}))}`
}

/** Markdown serialization with a stack of open marks, so delimiters nest instead of repeating per text node. */
function serializeRunsMarkdown(runs: readonly Run[]): string {
  const stack: Array<{ markItem: MarkJson; description: MarkDescription }> = []
  let out = ''

  const closeTo = (length: number) => {
    while (stack.length > length) {
      const entry = stack.pop()
      if (entry) out += entry.description.close
    }
  }
  const closeAll = () => closeTo(0)

  for (const run of runs) {
    const desired = run.marks
      .map((markItem) => ({ markItem, description: describe(markItem, run.text) }))
      .filter((item): item is { markItem: MarkJson; description: MarkDescription } => item.description !== null)
      .sort((first, second) => first.description.order - second.description.order)

    let common = 0
    while (common < stack.length && common < desired.length && stackKey(stack[common]) === stackKey(desired[common])) common += 1

    const closesMarkdown = stack.slice(common).some((item) => item.description.markdown)
    const opensMarkdown = desired.slice(common).some((item) => item.description.markdown)
    // Adjacent delimiter runs (`*` then `**`, `*` closing right before another opens) would be read as one
    // different delimiter. In that case the run is written with HTML tags, which cannot be misread.
    if ((closesMarkdown && opensMarkdown) || (common < stack.length && desired.length > common && !opensMarkdown)) {
      closeAll()
      let wrapped = run.text
      for (let index = desired.length - 1; index >= 0; index -= 1) {
        const item = desired[index]
        wrapped = item.description.markdown && item.description.key.startsWith('spoiler')
          ? `${item.description.open}${wrapped}${item.description.close}`
          : `${item.description.htmlOpen}${wrapped}${item.description.htmlClose}`
      }
      out += wrapped
      continue
    }

    closeTo(common)
    for (let index = common; index < desired.length; index += 1) {
      const item = desired[index]
      out += item.description.open
      stack.push(item)
    }
    out += run.text
  }
  closeAll()
  return out
}

function serializeRunsHtml(runs: readonly Run[]): string {
  let out = ''
  for (const run of runs) {
    const desired = run.marks
      .map((markItem) => ({ markItem, description: describe(markItem, run.text) }))
      .filter((item): item is { markItem: MarkJson; description: MarkDescription } => item.description !== null)
      .sort((first, second) => first.description.order - second.description.order)
    let wrapped = run.text
    for (let index = desired.length - 1; index >= 0; index -= 1) {
      const item = desired[index]
      const description = item.description
      if (description.key.startsWith('spoiler')) {
        wrapped = `${description.open}${wrapped}${description.close}`
      } else {
        wrapped = `${description.htmlOpen}${wrapped}${description.htmlClose}`
      }
    }
    out += wrapped
  }
  return out
}

// ───────────────────────────── verification

function signatureOfMarks(marks: readonly MarkJson[]): string {
  return [...marks]
    .map((markItem) => `${markItem.type}:${JSON.stringify(cleanMarkAttrs(markItem.type, markItem.attrs ?? {}))}`)
    .sort()
    .join('+')
}

function cleanAtomAttrs(node: PMNode): Record<string, unknown> {
  const attrs: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(node.attrs as Record<string, unknown>)) {
    if (key === 'startEditing') continue
    if (value === null || value === undefined) continue
    attrs[key] = value
  }
  return attrs
}

function pushSignature(target: string[], item: { kind: 'text'; text: string; marks: string } | { kind: 'atom'; text: string }): void {
  const last = target[target.length - 1]
  if (item.kind === 'text' && last?.startsWith('t:')) {
    const prefix = `t:${item.marks}:`
    if (last.startsWith(prefix)) {
      target[target.length - 1] = `${last}${item.text}`
      return
    }
  }
  target.push(item.kind === 'text' ? `t:${item.marks}:${item.text}` : `a:${item.text}`)
}

function signatureOfPm(content: Fragment): string[] {
  const result: string[] = []
  content.forEach((node) => {
    if (node.type.name === 'mathInline' || node.type.name === 'mathBlock') {
      // The saved formula is the one without empty slots; a formula that only had slots is not saved at all.
      const latex = savedLatex(String(node.attrs.latex ?? ''))
      if (latex) pushSignature(result, { kind: 'atom', text: `${node.type.name}:${JSON.stringify({ latex })}` })
      return
    }
    if (node.isText) {
      pushSignature(result, { kind: 'text', text: node.text ?? '', marks: signatureOfMarks(node.marks.map(markJson)) })
    } else {
      pushSignature(result, { kind: 'atom', text: `${node.type.name}:${JSON.stringify(cleanAtomAttrs(node))}` })
    }
  })
  return result
}

function signatureOfJson(content: readonly NodeJson[]): string[] {
  const result: string[] = []
  for (const node of content) {
    if (node.type === 'text') {
      pushSignature(result, { kind: 'text', text: node.text ?? '', marks: signatureOfMarks(node.marks ?? []) })
    } else {
      const attrs: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(node.attrs ?? {})) {
        if (key === 'startEditing' || value === null || value === undefined) continue
        attrs[key] = value
      }
      pushSignature(result, { kind: 'atom', text: `${node.type}:${JSON.stringify(attrs)}` })
    }
  }
  return result
}

function parsesBack(markdown: string, expected: readonly string[]): boolean {
  try {
    const doc = markdownToDocJson(markdown)
    const block = doc.content.find((node) => node.type === 'paragraph' || node.type === 'heading')
    const inline = block?.content ?? []
    const actual = signatureOfJson(inline)
    return actual.length === expected.length && actual.every((item, index) => item === expected[index])
  } catch {
    return false
  }
}

/** Inline content → Markdown, verified by reading it back. */
export function serializeInlineContent(content: Fragment): string {
  if (content.size === 0) return ''
  const expected = signatureOfPm(content)
  const markdown = protectLineStarts(serializeRunsMarkdown(collectRuns(content, 'markdown')))
  if (parsesBack(markdown, expected)) return markdown
  const html = protectLineStarts(serializeRunsHtml(collectRuns(content, 'html')))
  return html
}

// ───────────────────────────── blocks

export interface SerializeOptions {
  /** Table cell content: no blank lines, breaks become `<br>`. */
  inTable?: boolean
}

/**
 * The LaTeX that is saved. A formula can be on screen while the author is still filling a slot (`x^{#?}`); a slot is
 * an instruction for the editor, never part of the file. If nothing but slots was written, nothing is saved.
 */
function savedLatex(latex: string): string {
  let text = latex.replace(/\\placeholder\{\}/g, '').replace(/#\?/g, '').replace(/#0/g, '')
  let previous = ''
  while (previous !== text) {
    previous = text
    text = text.replace(/[\^_]\{\s*\}/g, '')
  }
  return text.trim()
}

function inlineOf(node: PMNode): string {
  return serializeInlineContent(node.content)
}

function sanitizeCell(value: string): string {
  return value.replace(/\\\n/g, '<br>').replace(/\n/g, '<br>').replace(/(?<!\\)\|/g, '\\|')
}

function tableToMarkdown(node: PMNode): string {
  const rows: PMNode[] = []
  node.forEach((row) => rows.push(row))
  if (!rows.length) return ''
  const cellsOf = (row: PMNode): string[] => {
    const cells: string[] = []
    row.forEach((cell) => {
      const paragraph = cell.firstChild
      cells.push(paragraph ? sanitizeCell(serializeInlineContent(paragraph.content)).trim() : '')
    })
    return cells
  }
  const matrix = rows.map(cellsOf)
  const width = Math.max(...matrix.map((row) => row.length))
  for (const row of matrix) while (row.length < width) row.push('')

  const align = (node.attrs.align as Array<'left' | 'center' | 'right' | null> | undefined) ?? []
  const separator = Array.from({ length: width }, (_, index) => {
    const value = align[index] ?? null
    if (value === 'center') return ':---:'
    if (value === 'right') return '---:'
    if (value === 'left') return ':---'
    return '---'
  })
  const firstRowIsHeader = rows[0].firstChild?.type.name === 'tableHeader'
  const header = firstRowIsHeader ? matrix[0] : Array.from({ length: width }, () => '')
  const body = firstRowIsHeader ? matrix.slice(1) : matrix
  const line = (row: readonly string[]) => `| ${row.join(' | ')} |`
  return [line(header), line(separator), ...body.map(line)].join('\n')
}

function prefixLines(text: string, prefix: string): string {
  return text
    .split('\n')
    .map((line) => (line ? `${prefix}${line}` : `${prefix.trimEnd()}`))
    .join('\n')
}

function serializeListItem(item: PMNode, marker: string): string {
  const children: PMNode[] = []
  item.forEach((child) => children.push(child))
  let body = ''
  let previous: PMNode | null = null
  for (const child of children) {
    const part = serializeBlock(child)
    if (!part.trim()) continue
    if (body) {
      const nested = child.type.name === 'bulletList' || child.type.name === 'orderedList'
      body += nested && previous?.type.name === 'paragraph' ? '\n' : '\n\n'
    }
    body += part
    previous = child
  }
  const lines = body.split('\n')
  const indent = ' '.repeat(marker.length)
  return lines
    .map((line, index) => {
      if (index === 0) return `${marker}${line}`
      return line ? `${indent}${line}` : ''
    })
    .join('\n')
}

function listToMarkdown(node: PMNode): string {
  const ordered = node.type.name === 'orderedList'
  const start = Number(node.attrs.start ?? 1)
  const items: string[] = []
  let index = 0
  node.forEach((item) => {
    const marker = ordered ? `${start + index}. ` : '- '
    items.push(serializeListItem(item, marker))
    index += 1
  })
  return items.join(node.attrs.spread ? '\n\n' : '\n')
}

function codeBlockToMarkdown(node: PMNode): string {
  const text = node.textContent
  let fence = '```'
  while (text.includes(fence)) fence += '`'
  const language = String(node.attrs.language ?? '')
  return `${fence}${language}\n${text}\n${fence}`
}

function cartesianToMarkdown(node: PMNode): string {
  // Re-encode defensively: the canonical JSON keeps saved files stable and drops unknown keys.
  const data = encodeChartData(decodeChartData(String(node.attrs.data ?? '')))
  let fence = '```'
  while (data.includes(fence)) fence += '`'
  return `${fence}${CHART_LANGUAGE}\n${data}\n${fence}`
}

function geometryToMarkdown(node: PMNode): string {
  // Re-encode defensively: the canonical JSON keeps saved files stable and drops unknown keys.
  const data = encodeFigureData(decodeFigureData(String(node.attrs.data ?? '')))
  let fence = '```'
  while (data.includes(fence)) fence += '`'
  return `${fence}${GEOMETRY_LANGUAGE}\n${data}\n${fence}`
}

function specialBlockSource(node: PMNode): string {
  return String(node.attrs.source ?? '').replace(/^\n+|\n+$/g, '')
}

function serializeBlock(node: PMNode, options: SerializeOptions = {}): string {
  switch (node.type.name) {
    case 'paragraph': {
      const only = node.childCount === 1 ? node.firstChild : null
      if (only && only.type.name === 'mathInline' && String(only.attrs.latex ?? '').includes('\n')) {
        const latex = savedLatex(String(only.attrs.latex ?? ''))
        return latex ? `$$\n${latex}\n$$` : ''
      }
      return inlineOf(node)
    }
    case 'heading':
      return `${'#'.repeat(Number(node.attrs.level ?? 2))} ${inlineOf(node)}`.trimEnd()
    case 'blockquote': {
      const children: string[] = []
      node.forEach((child) => {
        const text = serializeBlock(child)
        if (text.trim()) children.push(text)
      })
      if (!children.length) return '>'
      return prefixLines(children.join('\n\n'), '> ')
    }
    case 'bulletList':
    case 'orderedList':
      return listToMarkdown(node)
    case 'codeBlock':
      return codeBlockToMarkdown(node)
    case 'cartesianPlane':
      return cartesianToMarkdown(node)
    case 'geometryFigure':
      return geometryToMarkdown(node)
    case 'horizontalRule':
      return '---'
    case 'table':
      return tableToMarkdown(node)
    case 'mathBlock': {
      const latex = savedLatex(String(node.attrs.latex ?? ''))
      return latex ? `$$\n${latex}\n$$` : ''
    }
    case 'specialBlock':
      return specialBlockSource(node)
    case 'image':
      return atomMarkdown(node)
    default: {
      if (node.isTextblock) return inlineOf(node)
      if (node.isLeaf) return atomMarkdown(node)
      const children: string[] = []
      node.forEach((child) => {
        const text = serializeBlock(child, options)
        if (text.trim()) children.push(text)
      })
      return children.join('\n\n')
    }
  }
}

/** A list of blocks → Markdown (a part of the document, e.g. a copied selection). */
export function serializeFragment(nodes: readonly PMNode[]): string {
  const blocks: string[] = []
  for (const node of nodes) {
    const text = serializeBlock(node)
    if (text.trim()) blocks.push(text.replace(/\n+$/, ''))
  }
  return blocks.join('\n\n').trim()
}

/** The whole document → Markdown as it is stored in `index.md`. */
export function serializeDoc(doc: PMNode): string {
  const blocks: PMNode[] = []
  doc.forEach((node) => blocks.push(node))
  return serializeFragment(blocks)
}
