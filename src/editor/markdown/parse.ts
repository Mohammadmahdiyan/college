import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import remarkDirective from 'remark-directive'
import type { Schema } from '@tiptap/pm/model'
import type { DocJson, MarkJson, NodeJson } from '../model/types.ts'
import { appendInline, mark, withMarks } from '../model/types.ts'
import { inlineNodesFromText } from './inline-syntax.ts'
import { inlineNodesFromHtml, inlineNodesFromElement } from './html.ts'
import { normalizeLatex } from '../math/latex.ts'
import { CHART_LANGUAGE, encodeChartData, migrateChartData } from '../../cartesian/model.ts'
import { GEOMETRY_LANGUAGE, encodeFigureData, migrateFigureData } from '../../geometry/model.ts'

/**
 * Markdown → editor document.
 *
 * The Markdown is the project's own dialect (GFM + `$…$` math + the project's directives and quote forms) because
 * that is what the public pages render. The conversion is lossless by design:
 *
 * - Ordinary Markdown becomes rich text (headings, lists, tables, emphasis, links, images, formulas …).
 * - Anything that is a project construct of its own (chat threads, galleries, embeds, accordions, long quotes,
 *   text dividers, raw HTML blocks, link definitions) is kept as a `specialBlock` holding its exact source. The
 *   editor shows it typeset with the site renderer and writes it back unchanged.
 * - Inline constructs that are not text (`:tooltip`, unknown inline HTML) are kept as `rawInline` with their
 *   exact source.
 *
 * No Markdown is ever shown to the author as text: every construct above is either rich text or a rendered block.
 */

interface MdPosition {
  start: { offset?: number; line: number; column: number }
  end: { offset?: number; line: number; column: number }
}

interface MdNode {
  type: string
  value?: string
  depth?: number
  ordered?: boolean
  start?: number | null
  spread?: boolean
  lang?: string | null
  url?: string
  alt?: string | null
  title?: string | null
  identifier?: string
  name?: string
  attributes?: Record<string, string | null>
  align?: Array<'left' | 'right' | 'center' | null>
  children?: MdNode[]
  position?: MdPosition
  data?: { hName?: string; hProperties?: Record<string, unknown> }
}

let processor: ReturnType<typeof createProcessor> | null = null

function createProcessor() {
  return unified().use(remarkParse).use(remarkGfm).use(remarkMath).use(remarkDirective)
}

function parseTree(markdown: string): MdNode {
  processor ??= createProcessor()
  return processor.parse(markdown) as unknown as MdNode
}

export interface MarkdownSegment {
  kind: 'markdown' | 'special'
  /** Exact source of this part of the document. */
  source: string
  /** For special parts: a short name of the construct (`chat`, `longquote`, `directive`, …). */
  blockKind: string
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/
const CONTAINER_OPEN = /^ {0,3}(:{3,})(?=[A-Za-z])/
const CONTAINER_CLOSE = /^ {0,3}(:{3,})\s*$/
const CHAT_OPEN = /^ {0,3}::chat(?:\s|$|\{)/
const CHAT_CLOSE = /^ {0,3}::\s*$/
const LONG_QUOTE_OPEN = /^ {0,3}>>/
const LONG_QUOTE_CLOSE = /<<\s*$/
const LONG_FLAG_QUOTE = /^ {0,3}>\$/
const DIVIDER = /^ {0,3}-{3,}[ \t]+\S[\s\S]*?[ \t]-{3,}[ \t]*(?:\{id="[^"\n]*"\})?[ \t]*$/

const isBlank = (line: string): boolean => line.trim() === ''

/**
 * Splits the source into ordinary Markdown and constructs that must be preserved byte for byte. Container
 * directives, chat threads and the two special quote forms cannot be represented as rich text without losing
 * their exact syntax, so they are detected here, before Markdown parsing changes them.
 */
export function splitSpecialSegments(markdown: string): MarkdownSegment[] {
  const source = markdown.replace(/\r\n?/g, '\n')
  const lines = source.split('\n')
  const segments: MarkdownSegment[] = []
  let buffer: string[] = []

  const flush = () => {
    if (!buffer.length) return
    const text = buffer.join('\n')
    if (text.trim()) segments.push({ kind: 'markdown', source: text, blockKind: 'markdown' })
    buffer = []
  }
  const startSpecial = () => {
    flush()
  }
  const pushSpecial = (collected: string[], blockKind: string) => {
    segments.push({ kind: 'special', source: collected.join('\n'), blockKind })
  }
  const previousBlank = (index: number) => index === 0 || isBlank(lines[index - 1])

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]

    const fence = FENCE.exec(line)
    if (fence) {
      buffer.push(line)
      const marker = fence[1]
      const character = marker[0]
      for (index += 1; index < lines.length; index += 1) {
        buffer.push(lines[index])
        const candidate = lines[index].trim()
        if (candidate.length >= marker.length && [...candidate].every((item) => item === character)) break
      }
      continue
    }

    const container = CONTAINER_OPEN.exec(line)
    if (container && previousBlank(index)) {
      startSpecial()
      const collected = [line]
      // `::::accordion` contains `:::item` children: a *short* fence inside is content, and only a fence that is at
      // least as long as the one that opened the container closes it. Treating every `:::` as a nested block used to
      // swallow everything after an accordion into that accordion.
      const fences: number[] = [container[1].length]
      // `:::item` children (of an accordion, columns or tabs) close with a fence of the same length as their own, so
      // they are counted separately. Any other directive nests only when its fence is longer than the one around it.
      let children = 0
      for (index += 1; index < lines.length; index += 1) {
        const current = lines[index]
        collected.push(current)
        const nested = CONTAINER_OPEN.exec(current)
        const closing = CONTAINER_CLOSE.exec(current)
        if (nested) {
          const length = nested[1].length
          const name = /^ {0,3}:{3,}([A-Za-z][\w-]*)/.exec(current)?.[1] ?? ''
          if (name === 'item') children += 1
          else if (length > fences[fences.length - 1]) fences.push(length)
          continue
        }
        if (closing) {
          const length = closing[1].length
          if (children > 0) {
            children -= 1
            continue
          }
          while (fences.length && length >= fences[fences.length - 1]) fences.pop()
          if (!fences.length) break
        }
      }
      pushSpecial(collected, 'directive')
      continue
    }

    if (CHAT_OPEN.test(line) && previousBlank(index)) {
      startSpecial()
      const collected = [line]
      for (index += 1; index < lines.length; index += 1) {
        collected.push(lines[index])
        if (CHAT_CLOSE.test(lines[index])) break
      }
      pushSpecial(collected, 'chat')
      continue
    }

    if (LONG_QUOTE_OPEN.test(line) && previousBlank(index)) {
      let end = index
      let found = false
      for (; end < lines.length; end += 1) {
        if (end > index && (FENCE.test(lines[end]) || CONTAINER_OPEN.test(lines[end]))) break
        if (LONG_QUOTE_CLOSE.test(lines[end])) {
          found = true
          break
        }
      }
      if (found) {
        startSpecial()
        pushSpecial(lines.slice(index, end + 1), 'longquote')
        index = end
        continue
      }
    }

    if (LONG_FLAG_QUOTE.test(line) && previousBlank(index)) {
      startSpecial()
      let end = index
      for (; end < lines.length; end += 1) {
        if (end > index && isBlank(lines[end])) break
        if (!/^ {0,3}>/.test(lines[end])) break
      }
      pushSpecial(lines.slice(index, end), 'longquote')
      index = end - 1
      continue
    }

    if (DIVIDER.test(line) && previousBlank(index)) {
      startSpecial()
      pushSpecial([line], 'divider')
      continue
    }

    buffer.push(line)
  }

  flush()
  if (!segments.length) segments.push({ kind: 'markdown', source: '', blockKind: 'markdown' })
  return segments
}

// ───────────────────────────── mdast → document

interface ParseContext {
  source: string
  definitions: Map<string, { url: string; title?: string }>
}

function slice(context: ParseContext, node: MdNode): string | null {
  const start = node.position?.start.offset
  const end = node.position?.end.offset
  if (start === undefined || end === undefined) return null
  return context.source.slice(start, end)
}

function textNode(value: string, marks: readonly MarkJson[]): NodeJson {
  return { type: 'text', text: value, ...(marks.length ? { marks: [...marks] } : {}) }
}

function inlineFromNodes(nodes: readonly MdNode[], marks: readonly MarkJson[], context: ParseContext): NodeJson[] {
  const result: NodeJson[] = []
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index]

    // Paired inline HTML (`<u>text</u>`, `<span style=…>…</span>`) arrives as several mdast nodes: read the whole
    // run at once so the formatting around the text is not lost.
    if (node.type === 'html' && node.value && /^<([A-Za-z][\w-]*)\b[^>]*>$/.test(node.value.trim()) && !/\/>$/.test(node.value.trim())) {
      const tag = /^<([A-Za-z][\w-]*)/.exec(node.value.trim())?.[1] ?? ''
      let depth = 1
      let cursor = index + 1
      let html = node.value
      for (; cursor < nodes.length; cursor += 1) {
        const item = nodes[cursor]
        const raw = item.type === 'html' ? item.value ?? '' : slice(context, item) ?? item.value ?? ''
        html += raw
        if (item.type === 'html') {
          const opener = new RegExp(`<${tag}(?:\\s[^>]*)?>`, 'i')
          const closer = new RegExp(`</${tag}\\s*>`, 'i')
          if (opener.test(raw) && !closer.test(raw)) depth += 1
          if (closer.test(raw)) {
            depth -= 1
            if (depth === 0) {
              cursor += 1
              break
            }
          }
        }
      }
      appendInline(result, inlineNodesFromHtml(html, marks))
      index = cursor - 1
      continue
    }

    switch (node.type) {
      case 'text':
        appendInline(result, inlineNodesFromText(node.value ?? '', marks))
        break
      case 'strong':
        appendInline(result, inlineFromNodes(node.children ?? [], [...marks, mark('bold')], context))
        break
      case 'emphasis':
        appendInline(result, inlineFromNodes(node.children ?? [], [...marks, mark('italic')], context))
        break
      case 'delete':
        appendInline(result, inlineFromNodes(node.children ?? [], [...marks, mark('strike')], context))
        break
      case 'inlineCode':
        appendInline(result, [textNode(node.value ?? '', [...marks, mark('code')])])
        break
      case 'link': {
        const href = node.url ?? ''
        const title = node.title ?? ''
        const linkMarks = href ? [...marks, mark('link', { href, ...(title ? { title } : {}), target: '' })] : marks
        const children = node.children ?? []
        if (children.length) appendInline(result, inlineFromNodes(children, linkMarks, context))
        else if (href) appendInline(result, [textNode(href, linkMarks)])
        break
      }
      case 'image': {
        appendInline(result, [withMarks({
          type: 'image',
          attrs: { src: node.url ?? '', alt: node.alt ?? '', title: node.title ?? '' },
        }, marks)])
        break
      }
      case 'break':
        appendInline(result, [withMarks({ type: 'hardBreak' }, marks)])
        break
      case 'inlineMath':
        appendInline(result, [withMarks({ type: 'mathInline', attrs: { latex: normalizeLatex(node.value ?? '') } }, marks)])
        break
      case 'math':
        appendInline(result, [withMarks({ type: 'mathBlock', attrs: { latex: normalizeLatex(node.value ?? '') } }, marks)])
        break
      case 'html':
        appendInline(result, inlineNodesFromHtml(node.value ?? '', marks))
        break
      case 'textDirective': {
        const source = slice(context, node)
        if (source) appendInline(result, [withMarks({ type: 'rawInline', attrs: { source } }, marks)])
        else appendInline(result, inlineFromNodes(node.children ?? [], marks, context))
        break
      }
      case 'footnoteReference': {
        const source = slice(context, node) ?? `[^${node.identifier ?? ''}]`
        appendInline(result, [withMarks({ type: 'rawInline', attrs: { source } }, marks)])
        break
      }
      case 'linkReference': {
        const definition = context.definitions.get((node.identifier ?? '').toLowerCase())
        if (definition) {
          const linkMarks = [...marks, mark('link', {
            href: definition.url,
            ...(definition.title ? { title: definition.title } : {}),
            target: '',
          })]
          appendInline(result, inlineFromNodes(node.children ?? [], linkMarks, context))
        } else {
          const source = slice(context, node)
          if (source) appendInline(result, [withMarks({ type: 'rawInline', attrs: { source } }, marks)])
        }
        break
      }
      case 'imageReference': {
        const definition = context.definitions.get((node.identifier ?? '').toLowerCase())
        if (definition) {
          appendInline(result, [withMarks({
            type: 'image',
            attrs: { src: definition.url, alt: node.alt ?? '', title: definition.title ?? '' },
          }, marks)])
        } else {
          const source = slice(context, node)
          if (source) appendInline(result, [withMarks({ type: 'rawInline', attrs: { source } }, marks)])
        }
        break
      }
      default: {
        const source = slice(context, node)
        if (source) appendInline(result, [withMarks({ type: 'rawInline', attrs: { source } }, marks)])
        else appendInline(result, inlineFromNodes(node.children ?? [], marks, context))
      }
    }
  }
  return result
}

function specialBlock(source: string, kind: string): NodeJson {
  return { type: 'specialBlock', attrs: { source, kind } }
}

function paragraph(nodes: NodeJson[]): NodeJson {
  return { type: 'paragraph', ...(nodes.length ? { content: nodes } : {}) }
}

function tableFromNode(node: MdNode, context: ParseContext): NodeJson {
  const rows = node.children ?? []
  const align = node.align ?? []
  const content = rows.map((row, rowIndex) => ({
    type: 'tableRow',
    content: (row.children ?? []).map((cell) => ({
      type: rowIndex === 0 ? 'tableHeader' : 'tableCell',
      content: [paragraph(inlineFromNodes(cell.children ?? [], [], context))],
    })),
  }))
  return { type: 'table', attrs: { align }, content }
}

function listItemFromNode(node: MdNode, context: ParseContext): NodeJson {
  const children = node.children ?? []
  const content: NodeJson[] = []
  for (const child of children) {
    if (child.type === 'paragraph') {
      content.push(paragraph(inlineFromNodes(child.children ?? [], [], context)))
    } else {
      content.push(...blocksFromNodes([child], context))
    }
  }
  if (!content.length) content.push(paragraph([]))
  return { type: 'listItem', content }
}

function blocksFromNodes(nodes: readonly MdNode[], context: ParseContext): NodeJson[] {
  const blocks: NodeJson[] = []
  for (const node of nodes) {
    switch (node.type) {
      case 'paragraph': {
        const source = slice(context, node) ?? ''
        // A long quote or a text divider that the scanner could not separate (inside another construct) is kept
        // exactly as written rather than shown as plain Markdown.
        if (/^ {0,3}>\$/.test(source) || /^ {0,3}>>/.test(source)) {
          blocks.push(specialBlock(source, 'longquote'))
          break
        }
        if (DIVIDER.test(source.trim())) {
          blocks.push(specialBlock(source, 'divider'))
          break
        }
        const children = node.children ?? []
        const only = children.length === 1 ? children[0] : null
        if (only?.type === 'inlineMath' && /^\$\$/.test(source.trim()) && /\$\$$/.test(source.trim())) {
          blocks.push({ type: 'mathBlock', attrs: { latex: normalizeLatex(only.value ?? '') } })
          break
        }
        blocks.push(paragraph(inlineFromNodes(children, [], context)))
        break
      }
      case 'heading':
        blocks.push({
          type: 'heading',
          attrs: { level: Math.min(6, Math.max(1, node.depth ?? 2)) },
          content: inlineFromNodes(node.children ?? [], [], context),
        })
        break
      case 'blockquote': {
        const children = blocksFromNodes(node.children ?? [], context)
        blocks.push({ type: 'blockquote', content: children.length ? children : [paragraph([])] })
        break
      }
      case 'list': {
        const items = (node.children ?? []).map((item) => listItemFromNode(item, context))
        blocks.push({
          type: node.ordered ? 'orderedList' : 'bulletList',
          attrs: {
            ...(node.ordered && node.start && node.start > 1 ? { start: node.start } : {}),
            ...(node.spread ? { spread: true } : {}),
          },
          content: items,
        })
        break
      }
      case 'code': {
        // A chart is stored as a normal fenced block so other tools can read the article, but it is decoded into a
        // typed atom here. Invalid JSON falls back to a code block, so no content is ever silently lost.
        if ((node.lang ?? '').toLowerCase() === CHART_LANGUAGE) {
          try {
            const decoded = migrateChartData(JSON.parse(node.value?.trim() || '{}'))
            blocks.push({ type: 'cartesianPlane', attrs: { data: encodeChartData(decoded) } })
            break
          } catch {
            // Fall through to the ordinary code block.
          }
        }
        if ((node.lang ?? '').toLowerCase() === GEOMETRY_LANGUAGE) {
          try {
            const decoded = migrateFigureData(JSON.parse(node.value?.trim() || '{}'))
            blocks.push({ type: 'geometryFigure', attrs: { data: encodeFigureData(decoded) } })
            break
          } catch {
            // Fall through to the ordinary code block.
          }
        }
        blocks.push({
          type: 'codeBlock',
          attrs: { language: node.lang ?? '' },
          ...(node.value ? { content: [{ type: 'text', text: node.value }] } : {}),
        })
        break
      }
      case 'thematicBreak':
        blocks.push({ type: 'horizontalRule' })
        break
      case 'table':
        blocks.push(tableFromNode(node, context))
        break
      case 'math':
        blocks.push({ type: 'mathBlock', attrs: { latex: normalizeLatex(node.value ?? '') } })
        break
      case 'image':
        blocks.push(paragraph([withMarks({ type: 'image', attrs: { src: node.url ?? '', alt: node.alt ?? '', title: node.title ?? '' } }, [])]))
        break
      case 'html': {
        const source = slice(context, node) ?? node.value ?? ''
        // Inline-only HTML at block level is still content: keep it as one paragraph when it is a short inline tag.
        if (/^<[A-Za-z][\w-]*(?:\s[^>]*)?>.*<\/[A-Za-z][\w-]*>\s*$/.test(source.trim()) && source.trim().length < 4000 && !/^<(?:div|p|table|section|article|figure|pre|blockquote|ul|ol|details|iframe|video|audio|math)\b/i.test(source.trim())) {
          blocks.push(paragraph(inlineNodesFromElement(new DOMParser().parseFromString(source, 'text/html').body, [])))
          break
        }
        blocks.push(specialBlock(source, 'html'))
        break
      }
      case 'containerDirective':
      case 'leafDirective': {
        const source = slice(context, node)
        blocks.push(specialBlock(source ?? node.value ?? '', node.name ?? 'directive'))
        break
      }
      case 'definition':
      case 'footnoteDefinition':
      case 'yaml': {
        const source = slice(context, node)
        if (source) blocks.push(specialBlock(source, node.type))
        break
      }
      default: {
        const source = slice(context, node)
        if (source) {
          blocks.push(specialBlock(source, node.type))
        } else if (node.children?.length) {
          blocks.push(...blocksFromNodes(node.children, context))
        } else if (node.value) {
          blocks.push(paragraph([{ type: 'text', text: node.value }]))
        }
      }
    }
  }
  return blocks
}

function collectDefinitions(root: MdNode, context: ParseContext): void {
  const visit = (node: MdNode) => {
    if (node.type === 'definition') {
      const identifier = (node.identifier ?? node.url ?? '').toLowerCase()
      if (identifier) context.definitions.set(identifier, { url: node.url ?? '', ...(node.title ? { title: node.title } : {}) })
      return
    }
    for (const child of node.children ?? []) visit(child)
  }
  visit(root)
}

/** Markdown → plain document JSON (no schema validation; used by tests and by the schema-level helpers). */
/**
 * Old Weblogs articles contain links whose destination has spaces (`[text](https://…/## a heading)`), which is not
 * Markdown: the parser then leaves `[text](` as text and auto-links the URL, so the author would see brackets and a
 * doubled link. A CommonMark angle destination (`<https://…/## a heading>`) expresses the same intent, so the link is
 * repaired before parsing. Code fences are untouched. Destinations with a title are valid already and are left alone.
 */
function repairLegacyLinkDestinations(markdown: string): string {
  let fence = ''
  return markdown
    .split('\n')
    .map((line) => {
      const fenceMatch = /^ {0,3}(`{3,}|~{3,})/.exec(line)
      if (fenceMatch) {
        const marker = fenceMatch[1]
        if (!fence) fence = marker
        else if (marker[0] === fence[0] && marker.length >= fence.length) fence = ''
        return line
      }
      if (fence) return line
      return line.replace(/(?<!!)\[([^\]\n]*)\]\(\s*(https?:\/\/[^\n)]*?\s*)\)/g, (whole, label: string, destination: string) => {
        const target = destination.trim()
        if (!/\s/.test(target) || /^</.test(target) || /\s+["']/.test(target)) return whole
        return `[${label}](<${target}>)`
      })
    })
    .join('\n')
}

export function markdownToDocJson(markdown: string): DocJson {
  const normalized = (markdown ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const content: NodeJson[] = []

  for (const segment of splitSpecialSegments(normalized)) {
    if (segment.kind === 'special') {
      content.push(specialBlock(segment.source, segment.blockKind))
      continue
    }
    if (!segment.source.trim()) continue
    const source = repairLegacyLinkDestinations(segment.source)
    const tree = parseTree(source)
    const context: ParseContext = { source, definitions: new Map() }
    collectDefinitions(tree, context)
    content.push(...blocksFromNodes(tree.children ?? [], context))
  }

  if (!content.length) content.push(paragraph([]))
  return { type: 'doc', content }
}

/** Markdown → a document that the given ProseMirror schema accepts. Throws if the conversion produced invalid JSON. */
export function parseMarkdownToDoc(markdown: string, schema: Schema) {
  const json = markdownToDocJson(markdown)
  try {
    return schema.nodeFromJSON(json)
  } catch (error) {
    throw new Error(`Markdown could not be read as an editor document: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
  }
}

/** Markdown → blocks (for inserting a snippet or pasted content at the selection). */
export function parseMarkdownToBlocks(markdown: string, schema: Schema): NodeJson[] {
  const json = markdownToDocJson(markdown)
  for (const node of json.content) schema.nodeFromJSON(node)
  return json.content
}
