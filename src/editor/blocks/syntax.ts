/**
 * Reading and writing the project constructs that are not plain text (chat threads, long quotes, dividers, notes and
 * `:::` directives), so their editor can show fields and prose instead of the syntax. Every builder writes back the
 * same Markdown the site already renders; anything this module does not understand is left untouched by the editor.
 */

// ───────────────────────────── chat

export interface ChatMessage {
  /** `a` or `b` are the two sides of the conversation. */
  side: 'a' | 'b'
  text: string
}

export interface ChatThread {
  names: { a: string; b: string }
  messages: ChatMessage[]
}

const CHAT_OPEN = /^ {0,3}::chat(?:\s*\{([^}]*)\})?\s*$/
const CHAT_CLOSE = /^ {0,3}::\s*$/

function readAttributes(raw: string | undefined): Record<string, string> {
  const attributes: Record<string, string> = {}
  if (!raw) return attributes
  for (const match of raw.matchAll(/([A-Za-z_][\w-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s}]+)))?/g)) {
    attributes[match[1]] = match[2] ?? match[3] ?? match[4] ?? ''
  }
  return attributes
}

function quoteAttribute(value: string): string {
  return `"${value.replace(/"/g, '&quot;')}"`
}

/** `a("…")` / `b("…")` / `("…")`: one bubble; parentheses inside the bubble are allowed. */
function readBubbles(body: string): ChatMessage[] {
  const messages: ChatMessage[] = []
  let side: 'a' | 'b' = 'a'
  let index = 0
  while (index < body.length) {
    while (index < body.length && /\s/.test(body[index])) index += 1
    if (index >= body.length) break
    const marker = body[index]
    if (marker === 'a' || marker === 'b') {
      side = marker
      index += 1
    } else if (marker !== '(') {
      // Anything that is not a bubble is ordinary text of the thread; keep it as a bubble of the current side.
      const next = body.indexOf('(', index)
      const text = body.slice(index, next === -1 ? body.length : next).trim()
      if (text) messages.push({ side, text })
      if (next === -1) break
      index = next
      continue
    }
    if (body[index] !== '(') continue
    let depth = 0
    let end = index
    for (; end < body.length; end += 1) {
      const character = body[end]
      if (character === '\\') {
        end += 1
        continue
      }
      if (character === '(') depth += 1
      else if (character === ')') {
        depth -= 1
        if (depth === 0) break
      }
    }
    if (depth !== 0) {
      // The parenthesis was never closed: keep the rest as text instead of losing it.
      messages.push({ side, text: body.slice(index + 1).trim() })
      break
    }
    messages.push({ side, text: body.slice(index + 1, end).trim() })
    index = end + 1
  }
  return messages
}

export function parseChat(source: string): ChatThread | null {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const open = CHAT_OPEN.exec(lines[0] ?? '')
  if (!open) return null
  const attributes = readAttributes(open[1])
  const closing = lines.length > 1 && CHAT_CLOSE.test(lines[lines.length - 1]) ? 1 : 0
  const body = lines.slice(1, lines.length - closing).join('\n')
  return {
    names: { a: attributes.a ?? '', b: attributes.b ?? '' },
    messages: readBubbles(body),
  }
}

/** The chat as Markdown. A bubble whose text contains text on several lines stays inside its parentheses. */
export function buildChat(thread: ChatThread): string {
  const lines: string[] = []
  const attributes = [thread.names.a ? `a=${quoteAttribute(thread.names.a)}` : '', thread.names.b ? `b=${quoteAttribute(thread.names.b)}` : '']
    .filter(Boolean)
    .join(' ')
  lines.push(attributes ? `::chat{${attributes}}` : '::chat')
  let previous: 'a' | 'b' | null = null
  for (const message of thread.messages) {
    const text = message.text.trim()
    if (!text) continue
    const prefix = message.side === previous ? '' : message.side
    lines.push(`${prefix}(${text})`)
    previous = message.side
  }
  lines.push('::')
  return lines.join('\n')
}

// ───────────────────────────── long quote

export interface LongQuote {
  text: string
  /** `flag` is the collapsible `>$` quote; `pair` is the `>> … <<` form. */
  form: 'flag' | 'pair'
}

export function parseLongQuote(source: string): LongQuote | null {
  const normalized = source.replace(/\r\n?/g, '\n').trim()
  if (normalized.startsWith('>>')) {
    const close = normalized.lastIndexOf('<<')
    const inner = (close === -1 ? normalized.slice(2) : normalized.slice(2, close)).trim()
    return { text: inner, form: 'pair' }
  }
  if (/^ {0,3}>\$/.test(normalized)) {
    const text = normalized
      .split('\n')
      .map((line) => line.replace(/^ {0,3}>\$\s?/, ''))
      .join('\n')
      .trim()
    return { text, form: 'flag' }
  }
  return null
}

export function buildLongQuote(quote: LongQuote): string {
  const text = quote.text.trim()
  if (quote.form === 'pair') return `>> ${text}\n<<`
  return text
    .split('\n')
    .map((line) => `>$ ${line}`.trimEnd())
    .join('\n')
}

// ───────────────────────────── divider

export interface DividerBlock {
  text: string
  id: string
}

export function parseDivider(source: string): DividerBlock | null {
  const line = source.trim()
  const id = /\{id=["']([^"']+)["']\}\s*$/.exec(line)
  const withoutId = id ? line.slice(0, id.index) : line
  const match = /^-{3,}[ \t]*([\s\S]*?)[ \t]*-{3,}[ \t]*$/.exec(withoutId)
  if (!match) return null
  return { text: match[1].trim(), id: id ? id[1] : '' }
}

export function buildDivider(divider: DividerBlock): string {
  const id = divider.id.trim() ? `{id=${quoteAttribute(divider.id.trim())}}` : ''
  return `--- ${divider.text.trim()} ---${id}`
}

// ───────────────────────────── notes and link definitions

export interface NamedBlock {
  label: string
  value: string
}

const NOTE = /^\[\^([^\]]+)\]:[ \t]*([\s\S]*)$/
const LINK_DEFINITION = /^\[([^\]]+)\]:[ \t]*(\S+)(?:[ \t]+"([^"]*)")?[ \t]*$/

export function parseNamedBlock(source: string): { kind: 'footnote' | 'definition'; label: string; value: string; title?: string } | null {
  const text = source.trim()
  const note = NOTE.exec(text)
  if (note) return { kind: 'footnote', label: note[1], value: note[2].trim() }
  const definition = LINK_DEFINITION.exec(text)
  if (definition) return { kind: 'definition', label: definition[1], value: definition[2], title: definition[3] ?? '' }
  return null
}

export function buildFootnote(note: NamedBlock): string {
  return `[^${note.label.trim()}]: ${note.value.trim()}`
}

export function buildLinkDefinition(definition: NamedBlock & { title?: string }): string {
  const title = definition.title?.trim() ? ` "${definition.title.trim()}"` : ''
  return `[${definition.label.trim()}]: ${definition.value.trim()}${title}`
}

// ───────────────────────────── directives

export interface DirectiveItem {
  title: string
  open: boolean
  /** `:::item{… copy}` — the item shows a «کپی محتوا» button. */
  copy: boolean
  /** Content of the item, as Markdown. */
  content: string
}

export interface DirectiveBlock {
  /** `accordion`, `alert`, `tabs`, … */
  name: string
  attributes: Record<string, string>
  /** Items of a container directive (`:::item`), empty for a directive with one body. */
  items: DirectiveItem[]
  /** Body of a directive without items, as Markdown. */
  content: string
}

const DIRECTIVE_OPEN = /^(:{3,})\s*([A-Za-z][\w-]*)?\s*(\{[^}]*\})?\s*$/
const DIRECTIVE_CLOSE = /^(:{3,})\s*$/

export function parseDirective(source: string): DirectiveBlock | null {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const open = DIRECTIVE_OPEN.exec(lines[0] ?? '')
  if (!open) return null
  const name = open[2] ?? ''
  const attributes = readAttributes(open[3]?.slice(1, -1))
  const last = lines[lines.length - 1]?.trim() ?? ''
  const closed = DIRECTIVE_CLOSE.exec(last) !== null
  const body = lines.slice(1, closed ? -1 : undefined)

  // A container whose children are `:::item{…}` blocks.
  const items: DirectiveItem[] = []
  const outside: string[] = []
  let index = 0
  while (index < body.length) {
    const candidate = DIRECTIVE_OPEN.exec(body[index].trim())
    if (!candidate || (candidate[2] ?? '') !== 'item') {
      outside.push(body[index])
      index += 1
      continue
    }
    const itemMarker = candidate[1]
    const itemAttributes = readAttributes(candidate[3]?.slice(1, -1))
    const content: string[] = []
    index += 1
    while (index < body.length) {
      const closing = DIRECTIVE_CLOSE.exec(body[index].trim())
      if (closing && closing[1].length >= itemMarker.length) {
        index += 1
        break
      }
      content.push(body[index])
      index += 1
    }
    items.push({
      title: itemAttributes.title ?? '',
      open: 'open' in itemAttributes,
      copy: 'copy' in itemAttributes,
      content: content.join('\n').trim(),
    })
  }

  return {
    name,
    attributes,
    items,
    content: items.length ? outside.join('\n').trim() : body.join('\n').trim(),
  }
}

function renderAttributes(attributes: Record<string, string>): string {
  const parts = Object.entries(attributes).map(([key, value]) => (value === '' ? key : `${key}=${quoteAttribute(value)}`))
  return parts.length ? `{${parts.join(' ')}}` : ''
}

export function buildDirective(block: DirectiveBlock): string {
  // A container directive needs a longer fence than its `:::item` children (the site's Markdown requires it).
  const marker = block.items.length ? '::::' : ':::'
  const opening = `${marker}${block.name}${renderAttributes(block.attributes)}`
  if (!block.items.length) {
    return `${opening}\n${block.content.trim()}\n${marker}`
  }
  const lines: string[] = [opening]
  if (block.content.trim()) lines.push(block.content.trim())
  for (const item of block.items) {
    const attributes = [item.title.trim() ? `title=${quoteAttribute(item.title.trim())}` : '', item.open ? 'open' : '', item.copy ? 'copy' : ''].filter(Boolean).join(' ')
    lines.push(`:::item${attributes ? `{${attributes}}` : ''}`)
    if (item.content.trim()) lines.push(item.content.trim())
    lines.push(':::')
  }
  lines.push(marker)
  return lines.join('\n')
}

/** The attributes the directive editor shows as controls; every other attribute is written back untouched. */
export const KNOWN_DIRECTIVE_ATTRIBUTES = ['title', 'type', 'open', 'faq', 'single', 'ai', 'answer', 'accept', 'hint', 'copy'] as const
