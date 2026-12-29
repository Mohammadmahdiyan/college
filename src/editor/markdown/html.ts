import type { MarkJson, NodeJson } from '../model/types.ts'
import { appendInline, mark, withMarks } from '../model/types.ts'
import { mathMlElementToLatex, texAnnotationFromMathMl } from '../math/mathml.ts'
import { normalizeLatex } from '../math/latex.ts'
import { inlineNodesFromText } from './inline-syntax.ts'
import { decodeChartData, encodeChartData } from '../../cartesian/model.ts'
import { decodeFigureData, encodeFigureData } from '../../geometry/model.ts'

/**
 * HTML → editor nodes. Two callers use it:
 *
 * - Markdown containing inline HTML (`<u>`, `<span style="color:…">`, `<sub>`, …). This is exactly the HTML the
 *   editor itself writes for formatting that Markdown has no syntax for, so it must read it back faithfully.
 * - Pasting from other programs. ChatGPT puts KaTeX (with a TeX annotation) or MathML on the clipboard; Word,
 *   Wikipedia and pages in general put styled HTML. Text is never dropped: anything unrecognised is kept as raw
 *   inline/paragraph HTML.
 */

const BLOCK_TAGS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DD', 'DETAILS', 'DIALOG', 'DIV', 'DL', 'DT', 'FIELDSET',
  'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HGROUP', 'HR',
  'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'SUMMARY', 'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH',
  'THEAD', 'TR', 'UL', 'MATH',
])

/** Inline elements whose HTML the site shows as it is; kept as `rawInline` so nothing is lost. */
const KEEP_AS_HTML = new Set(['KBD', 'SMALL', 'ABBR', 'CITE', 'Q', 'VAR', 'SAMP', 'INS', 'BDI', 'BDO', 'FONT', 'RUBY', 'RT', 'RP', 'WBR'])

const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'META', 'LINK', 'TITLE'])

const tagOf = (element: Element): string => element.tagName.toUpperCase()

const hasBlockChild = (element: Element): boolean =>
  [...element.children].some((child) => BLOCK_TAGS.has(tagOf(child)) || hasBlockChild(child))

/** The same safety rules the public renderer applies (no scripts, no event handlers, no `javascript:` URLs). */
export function sanitizeInlineHtml(html: string): string {
  const parsed = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
  return sanitizeHtml(parsed.body)
}

function sanitizeHtml(element: Element): string {
  const clone = element.cloneNode(true) as Element
  for (const script of clone.querySelectorAll('script, style, noscript, template, iframe, object, embed')) script.remove()
  for (const node of clone.querySelectorAll('*')) {
    for (const attribute of [...node.attributes]) {
      if (/^on/i.test(attribute.name) || /^(?:href|src)$/i.test(attribute.name) && /^\s*javascript:/i.test(attribute.value)) {
        node.removeAttribute(attribute.name)
      }
    }
  }
  return clone.outerHTML
}

function styleMarks(element: Element): MarkJson[] {
  const marks: MarkJson[] = []
  const style = element.getAttribute('style') ?? ''
  if (!style) return marks
  const read = (property: string): string => {
    const match = new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`, 'i').exec(style)
    return match ? match[1].trim() : ''
  }
  const attrs: Record<string, unknown> = {}
  const color = read('color')
  const background = read('background-color') || read('background')
  const fontSize = read('font-size')
  const fontFamily = read('font-family')
  if (color) attrs.color = color
  if (background) attrs.backgroundColor = background
  if (fontSize) attrs.fontSize = fontSize
  if (fontFamily) attrs.fontFamily = fontFamily.replace(/^["']|["']$/g, '')
  if (Object.keys(attrs).length) marks.push(mark('textStyle', attrs))
  return marks
}

function marksForElement(element: Element, inherited: readonly MarkJson[]): MarkJson[] {
  const tag = tagOf(element)
  const marks = [...inherited]
  if (tag === 'STRONG' || tag === 'B') marks.push(mark('bold'))
  else if (tag === 'EM' || tag === 'I') marks.push(mark('italic'))
  else if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') marks.push(mark('strike'))
  else if (tag === 'U') marks.push(mark('underline'))
  else if (tag === 'SUB') marks.push(mark('subscript'))
  else if (tag === 'SUP') marks.push(mark('superscript'))
  else if (tag === 'CODE') marks.push(mark('code'))
  else if (tag === 'MARK') marks.push(mark('textStyle', { backgroundColor: '#fde68a' }))
  else if (tag === 'A') {
    const href = element.getAttribute('href') ?? ''
    if (href) {
      const title = element.getAttribute('title') ?? ''
      marks.push(mark('link', { href, ...(title ? { title } : {}), target: element.getAttribute('target') ?? '' }))
    }
  } else if (tag === 'SPAN') {
    marks.push(...styleMarks(element))
  }
  return marks
}

function mathFromElement(element: Element): { latex: string; display: boolean } | null {
  const own = element.matches('[data-latex]') ? element : element.closest('[data-latex]')
  if (own) {
    const latex = own.getAttribute('data-latex') ?? ''
    if (latex) return { latex: normalizeLatex(latex), display: own.getAttribute('data-math') === 'block' }
  }
  const katex = element.matches('.katex') ? element : element.closest('.katex')
  if (katex) {
    const annotation = texAnnotationFromMathMl(katex)
    if (annotation) {
      return { latex: normalizeLatex(annotation), display: Boolean(katex.closest('.katex-display')) }
    }
    // KaTeX without a TeX annotation still has the MathML source inside it.
    const inner = katex.querySelector('math')
    if (inner) {
      const latex = mathMlElementToLatex(inner)
      if (latex) return { latex, display: Boolean(katex.closest('.katex-display')) }
    }
    return null
  }
  // MathJax output and bare MathML. A paragraph that merely *contains* math is not math itself.
  const tag = tagOf(element)
  const math = tag === 'MATH' ? element : tag === 'MJX-CONTAINER' ? element.querySelector('math') : null
  if (math) {
    const annotation = texAnnotationFromMathMl(math)
    const latex = annotation ? normalizeLatex(annotation) : mathMlElementToLatex(math)
    if (latex) {
      const display = /^(?:block|true)$/i.test(math.getAttribute('display') ?? '') || Boolean(math.closest('.katex-display'))
      return { latex, display }
    }
  }
  return null
}

/** Reads inline nodes (a DOM child list) into editor inline nodes. */
export function inlineNodesFromNodes(children: readonly Node[], marks: readonly MarkJson[]): NodeJson[] {
  const nodes: NodeJson[] = []
  for (const child of children) {
    if (child.nodeType === 3) {
      const raw = child.textContent ?? ''
      if (!raw) continue
      const value = /^\s+$/.test(raw) ? ' ' : raw.replace(/\s+/g, ' ')
      if (!value) continue
      const inCode = marks.some((item) => item.type === 'code')
      appendInline(nodes, inCode ? [{ type: 'text', text: value, ...(marks.length ? { marks: [...marks] } : {}) }] : inlineNodesFromText(value, marks))
      continue
    }
    if (child.nodeType !== 1) continue
    const node = child as Element
    const tag = tagOf(node)
    if (SKIP.has(tag)) continue

    const theory = mathFromElement(node)
    if (theory) {
      appendInline(nodes, [withMarks({ type: theory.display ? 'mathBlock' : 'mathInline', attrs: { latex: theory.latex } }, marks)])
      continue
    }
    if (tag === 'BR') {
      appendInline(nodes, [withMarks({ type: 'hardBreak' }, marks)])
      continue
    }
    if (tag === 'IMG') {
      const src = node.getAttribute('src') ?? ''
      if (!src) continue
      appendInline(nodes, [withMarks({
        type: 'image',
        attrs: {
          src,
          alt: node.getAttribute('alt') ?? '',
          title: node.getAttribute('title') ?? '',
        },
      }, marks)])
      continue
    }
    if (node.hasAttribute('data-special-block')) {
      const source = node.getAttribute('data-source') ?? node.textContent ?? ''
      if (source.trim()) appendInline(nodes, [{ type: 'specialBlock', attrs: { source, kind: node.getAttribute('data-kind') ?? 'block' } }])
      continue
    }
    if (node.hasAttribute('data-raw-inline')) {
      const source = node.getAttribute('data-raw-inline') ?? ''
      if (source.trim()) appendInline(nodes, [withMarks({ type: 'rawInline', attrs: { source } }, marks)])
      continue
    }
    if (KEEP_AS_HTML.has(tag)) {
      const source = sanitizeHtml(node)
      appendInline(nodes, [withMarks({ type: 'rawInline', attrs: { source, html: source } }, marks)])
      continue
    }
    if (BLOCK_TAGS.has(tag) && tag !== 'MATH') {
      // A block inside inline content (common in pasted HTML): keep its text and formatting rather than lose it.
      appendInline(nodes, inlineNodesFromNodes([...node.childNodes], marks))
      continue
    }
    appendInline(nodes, inlineNodesFromNodes([...node.childNodes], marksForElement(node, marks)))
  }
  return nodes
}

/** Reads an inline HTML element into inline nodes. `marks` is the formatting inherited from the Markdown around it. */
export function inlineNodesFromElement(element: Element, marks: readonly MarkJson[]): NodeJson[] {
  return inlineNodesFromNodes([...element.childNodes], marks)
}

/** Reads a whole HTML fragment as inline content (used for HTML found inside Markdown text). */
export function inlineNodesFromHtml(html: string, marks: readonly MarkJson[]): NodeJson[] {
  const parsed = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
  return inlineNodesFromElement(parsed.body, marks)
}

function codeBlockFromPre(pre: Element): NodeJson {
  const code = pre.querySelector('code')
  const value = (code ?? pre).textContent ?? ''
  const className = code?.getAttribute('class') ?? pre.getAttribute('class') ?? ''
  const language = /(?:language|lang)-([\w+#.-]+)/.exec(className)?.[1] ?? ''
  return {
    type: 'codeBlock',
    attrs: { language },
    content: value ? [{ type: 'text', text: value.replace(/\n$/, '') }] : [],
  }
}

function paragraphFromNodes(nodes: NodeJson[]): NodeJson | null {
  if (!nodes.length) return null
  // A single image, formula or table-like atom can stand alone as a paragraph; that is still valid Markdown.
  return { type: 'paragraph', content: nodes }
}

function listFromElement(list: Element, ordered: boolean): NodeJson {
  const items = [...list.children].filter((child) => tagOf(child) === 'LI')
  const content = items.map((item) => {
    const blocks: NodeJson[] = []
    let inline: NodeJson[] = []
    const flush = () => {
      const paragraph = paragraphFromNodes(inline)
      if (paragraph) blocks.push(paragraph)
      inline = []
    }
    for (const child of [...item.childNodes]) {
      if (child.nodeType === 1) {
        const element = child as Element
        if (tagOf(element) === 'UL' || tagOf(element) === 'OL') {
          flush()
          blocks.push(listFromElement(element, tagOf(element) === 'OL'))
          continue
        }
        if (BLOCK_TAGS.has(tagOf(element)) && tagOf(element) !== 'LI') {
          flush()
          blocks.push(...blockFromElement(element))
          continue
        }
      }
      inline.push(...inlineNodesFromNodes([child], []))
    }
    flush()
    if (!blocks.length) blocks.push({ type: 'paragraph' })
    return { type: 'listItem', content: blocks }
  })
  const start = Number(list.getAttribute('start') ?? '1')
  return {
    type: ordered ? 'orderedList' : 'bulletList',
    attrs: ordered && Number.isFinite(start) && start > 1 ? { start } : {},
    content: content.length ? content : [{ type: 'listItem', content: [{ type: 'paragraph' }] }],
  }
}

function tableFromElement(table: Element): NodeJson {
  const rows = [...table.querySelectorAll('tr')].filter((row) => row.closest('table') === table)
  const content = rows.map((row) => {
    const cells = [...row.children].filter((cell) => tagOf(cell) === 'TD' || tagOf(cell) === 'TH')
    return {
      type: 'tableRow',
      content: cells.map((cell) => ({
        type: tagOf(cell) === 'TH' ? 'tableHeader' : 'tableCell',
        content: [{ type: 'paragraph', content: inlineNodesFromElement(cell, []) }],
      })),
    }
  })
  const width = Math.max(0, ...content.map((row) => row.content.length))
  if (!width) return { type: 'paragraph', content: [] }
  for (const row of content) {
    while (row.content.length < width) row.content.push({ type: 'tableCell', content: [{ type: 'paragraph', content: [] }] })
  }
  return { type: 'table', content }
}

function blockFromElement(element: Element): NodeJson[] {
  const tag = tagOf(element)
  if (SKIP.has(tag)) return []
  if (element.hasAttribute('data-special-block')) {
    const source = element.getAttribute('data-source') ?? ''
    return source.trim() ? [{ type: 'specialBlock', attrs: { source, kind: element.getAttribute('data-kind') ?? 'block' } }] : []
  }
  if (tag === 'HR') return [{ type: 'horizontalRule' }]
  if (/^H[1-6]$/.test(tag)) {
    return [{
      type: 'heading',
      attrs: { level: Number(tag.slice(1)) },
      content: inlineNodesFromElement(element, []),
    }]
  }
  if (tag === 'PRE') return [codeBlockFromPre(element)]
  if (tag === 'UL' || tag === 'OL') return [listFromElement(element, tag === 'OL')]
  if (tag === 'TABLE') return [tableFromElement(element)]
  if (tag === 'BLOCKQUOTE') {
    const blocks = blocksFromChildren(element)
    return [{ type: 'blockquote', content: blocks.length ? blocks : [{ type: 'paragraph' }] }]
  }
  const theory = mathFromElement(element)
  if (theory) {
    return [theory.display ? { type: 'mathBlock', attrs: { latex: theory.latex } } : { type: 'paragraph', content: [{ type: 'mathInline', attrs: { latex: theory.latex } }] }]
  }
  if (tag === 'P' || tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE' || tag === 'FIGURE' || tag === 'FIGCAPTION' || tag === 'SUMMARY' || tag === 'DD' || tag === 'DT') {
    if (hasBlockChild(element)) return blocksFromChildren(element)
    const nodes = inlineNodesFromElement(element, [])
    const paragraph = paragraphFromNodes(nodes)
    return paragraph ? [paragraph] : []
  }
  if (tag === 'LI' || tag === 'TD' || tag === 'TH' || tag === 'TR' || tag === 'TBODY' || tag === 'THEAD' || tag === 'TFOOT') {
    return blocksFromChildren(element)
  }
  if (BLOCK_TAGS.has(tag)) {
    if (hasBlockChild(element)) return blocksFromChildren(element)
    const paragraph = paragraphFromNodes(inlineNodesFromElement(element, []))
    return paragraph ? [paragraph] : []
  }
  const paragraph = paragraphFromNodes(inlineNodesFromElement(element, marksForElement(element, [])))
  return paragraph ? [paragraph] : []
}

/** Converts the children of a block container, grouping loose inline content into paragraphs. */
export function blocksFromChildren(parent: Element | DocumentFragment): NodeJson[] {
  const blocks: NodeJson[] = []
  let inline: NodeJson[] = []
  const flush = () => {
    const paragraph = paragraphFromNodes(inline)
    if (paragraph) blocks.push(paragraph)
    inline = []
  }
  for (const child of [...parent.childNodes]) {
    if (child.nodeType === 3) {
      const value = (child.textContent ?? '').replace(/\s+/g, ' ')
      if (value.trim()) inline.push({ type: 'text', text: value })
      continue
    }
    if (child.nodeType !== 1) continue
    const element = child as Element
    if (SKIP.has(tagOf(element))) continue
    // Our own chart node copies its structured payload into the clipboard HTML as well as the Markdown.
    if (element.hasAttribute('data-cartesian-plane') && element.hasAttribute('data-chart')) {
      flush()
      try {
        const data = decodeChartData(element.getAttribute('data-chart') ?? '')
        blocks.push({ type: 'cartesianPlane', attrs: { data: encodeChartData(data) } })
      } catch {
        // A corrupt payload is left to the ordinary block reader below.
        blocks.push(...blockFromElement(element))
      }
      continue
    }
    if (element.hasAttribute('data-geometry-figure') && element.hasAttribute('data-figure')) {
      flush()
      try {
        const data = decodeFigureData(element.getAttribute('data-figure') ?? '')
        blocks.push({ type: 'geometryFigure', attrs: { data: encodeFigureData(data) } })
      } catch {
        // A corrupt payload is left to the ordinary block reader below.
        blocks.push(...blockFromElement(element))
      }
      continue
    }
    if (BLOCK_TAGS.has(tagOf(element)) || element.hasAttribute('data-special-block') || tagOf(element) === 'TABLE') {
      flush()
      blocks.push(...blockFromElement(element))
      continue
    }
    inline.push(...inlineNodesFromNodes([element], []))
  }
  flush()
  return blocks
}

/** Pasted HTML → blocks. `null` when the fragment carries no usable content. */
export function htmlToBlocks(html: string): NodeJson[] | null {
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  const blocks = blocksFromChildren(parsed.body)
  return blocks.length ? blocks : null
}
