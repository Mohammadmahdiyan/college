import { Mark, Node, mergeAttributes, type AnyExtension } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import Image from '@tiptap/extension-image'
import { Placeholder } from '@tiptap/extension-placeholder'
import { TextStyleKit } from '@tiptap/extension-text-style'
import { Subscript } from '@tiptap/extension-subscript'
import { Superscript } from '@tiptap/extension-superscript'
import { isAllowedUri } from '@tiptap/extension-link'

/**
 * The document model of the university editor.
 *
 * It is deliberately library-light: every construct of the project's Markdown (the same Markdown the public pages
 * render) has one node or mark here. `markdown/parse.ts` builds these nodes from Markdown and
 * `markdown/serialize.ts` writes them back, so the stored file stays plain Markdown and does not depend on this
 * editor: any other tool can read it.
 *
 * Formulas are atoms carrying their LaTeX in `latex`; `ui/FormulaNodeView.tsx` shows them typeset (MathJax) in the
 * document and opens the visual editor (MathLive) on demand.
 */

/** Inline formula (`$…$`). `startEditing` is transient: it only asks the node view to open the visual editor. */
export const MathInline = Node.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes: () => ({
    latex: { default: '', parseHTML: (element: HTMLElement) => element.getAttribute('data-latex') ?? '' },
  }),
  parseHTML: () => [{ tag: 'span[data-math="inline"]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'span',
    mergeAttributes(HTMLAttributes, {
      'data-math': 'inline',
      'data-latex': String(node.attrs.latex ?? ''),
      dir: 'ltr',
      class: 'md-math-inline',
    }),
    `$${String(node.attrs.latex ?? '')}$`,
  ],
  addCommands() {
    return {
      insertMath:
        (options: { latex: string; display?: boolean }) =>
        ({ commands }) =>
          commands.insertContent(
            options.display
              ? { type: 'mathBlock', attrs: { latex: options.latex } }
              : { type: 'mathInline', attrs: { latex: options.latex } },
          ),
      updateMathLatex:
        (latex: string) =>
        ({ commands }) =>
          commands.updateAttributes('mathInline', { latex }) || commands.updateAttributes('mathBlock', { latex }),
    }
  },
})

/** Display formula (`$$…$$`), centred and on its own line. */
export const MathBlock = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes: () => ({
    latex: { default: '', parseHTML: (element: HTMLElement) => element.getAttribute('data-latex') ?? '' },
  }),
  parseHTML: () => [{ tag: 'div[data-math="block"]' }, { tag: 'span[data-math="block"]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'div',
    mergeAttributes(HTMLAttributes, {
      'data-math': 'block',
      'data-latex': String(node.attrs.latex ?? ''),
      dir: 'ltr',
      class: 'md-math-block',
    }),
    `$$${String(node.attrs.latex ?? '')}$$`,
  ],
})

/** A coordinate plane. The block atom keeps the chart's structured JSON, never an image or raw markup. */
export const CartesianPlane = Node.create({
  name: 'cartesianPlane',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  isolating: true,
  addAttributes: () => ({
    data: { default: '', parseHTML: (element: HTMLElement) => element.getAttribute('data-chart') ?? '' },
  }),
  parseHTML: () => [{ tag: 'div[data-cartesian-plane]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'div',
    mergeAttributes(HTMLAttributes, {
      'data-cartesian-plane': 'true',
      'data-chart': String(node.attrs.data ?? ''),
      class: 'md-cartesian-block',
    }),
    'دستگاه مختصات',
  ],
  addCommands() {
    return {
      insertCartesianPlane:
        (data: string) =>
        ({ commands }) =>
          commands.insertContent({ type: 'cartesianPlane', attrs: { data } }),
    }
  },
})

/** A geometric figure. The atom carries the figure's structured JSON, never an image or raw markup. */
export const GeometryFigure = Node.create({
  name: 'geometryFigure',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  isolating: true,
  addAttributes: () => ({
    data: { default: '', parseHTML: (element: HTMLElement) => element.getAttribute('data-figure') ?? '' },
  }),
  parseHTML: () => [{ tag: 'div[data-geometry-figure]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'div',
    mergeAttributes(HTMLAttributes, {
      'data-geometry-figure': 'true',
      'data-figure': String(node.attrs.data ?? ''),
      class: 'md-geometry-block',
    }),
    'شکل هندسی',
  ],
  addCommands() {
    return {
      insertGeometryFigure:
        (data: string) =>
        ({ commands }) =>
          commands.insertContent({ type: 'geometryFigure', attrs: { data } }),
    }
  },
})

/**
 * Any project construct that is not edited as rich text (chat threads, galleries, embeds, accordions, long quotes,
 * dividers with text …). Its exact Markdown source is kept here and written back unchanged, so no feature of the
 * public site is lost. It is shown typeset, with the site's own renderer, never as source code.
 */
export const SpecialBlock = Node.create({
  name: 'specialBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  isolating: true,
  addAttributes: () => ({
    source: { default: '', parseHTML: (element: HTMLElement) => element.getAttribute('data-source') ?? '' },
    kind: { default: 'block', parseHTML: (element: HTMLElement) => element.getAttribute('data-kind') ?? 'block' },
  }),
  parseHTML: () => [{ tag: 'div[data-special-block]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'div',
    mergeAttributes(HTMLAttributes, {
      'data-special-block': 'true',
      'data-source': String(node.attrs.source ?? ''),
      'data-kind': String(node.attrs.kind ?? 'block'),
    }),
    String(node.attrs.source ?? ''),
  ],
  addCommands() {
    return {
      insertSpecialBlock:
        (source: string, kind = 'block') =>
        ({ commands }) =>
          commands.insertContent({ type: 'specialBlock', attrs: { source, kind } }),
    }
  },
})

/** An inline construct we do not model as text (unknown inline HTML, `:tooltip`, …): shown sanitized, saved verbatim. */
export const RawInline = Node.create({
  name: 'rawInline',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({
    source: { default: '', parseHTML: (element: HTMLElement) => element.getAttribute('data-raw-inline') ?? '' },
  }),
  parseHTML: () => [{ tag: 'span[data-raw-inline]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'span',
    mergeAttributes(HTMLAttributes, { 'data-raw-inline': String(node.attrs.source ?? '') }),
    String(node.attrs.source ?? ''),
  ],
})

/** `(key)` → the honorific picture the public site shows. */
export const HonorificNode = Node.create({
  name: 'honorific',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({
    key: { default: '' },
    label: { default: '' },
    file: { default: '' },
    width: { default: null },
    height: { default: null },
    verticalAlign: { default: null },
  }),
  parseHTML: () => [{ tag: 'span[data-honorific]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'span',
    mergeAttributes(HTMLAttributes, { 'data-honorific': String(node.attrs.key ?? '') }),
    String(node.attrs.label ?? ''),
  ],
})

/** A registered sticker emoji (`{😂}` or the emoji character itself). */
export const EmojiNode = Node.create({
  name: 'emoji',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({
    name: { default: '' },
    literal: { default: '' },
  }),
  parseHTML: () => [{ tag: 'span[data-emoji]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'span',
    mergeAttributes(HTMLAttributes, { 'data-emoji': String(node.attrs.name ?? '') }),
    String(node.attrs.literal || `{${String(node.attrs.name ?? '')}}`),
  ],
})

/** `((text))(سایز: کوچک، قرارگیری: وسط)` */
export const MiniNode = Node.create({
  name: 'mini',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({
    text: { default: '' },
    size: { default: 'medium' },
    placement: { default: 'top' },
  }),
  parseHTML: () => [{ tag: 'span[data-mini]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'span',
    mergeAttributes(HTMLAttributes, { 'data-mini': String(node.attrs.size ?? 'medium') }),
    String(node.attrs.text ?? ''),
  ],
})

/** `||spoiler||` — hidden until clicked on the public site. */
export const SpoilerMark = Mark.create({
  name: 'spoiler',
  addAttributes: () => ({
    animation: { default: '' },
  }),
  parseHTML: () => [{ tag: 'span[data-spoiler]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { 'data-spoiler': '' }), 0],
})

/** GFM keeps column alignment (`:---:`); it is an attribute of the table, so a saved file keeps it. */
const AlignedTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      align: {
        default: [] as Array<'left' | 'center' | 'right' | null>,
        rendered: false,
        parseHTML: (element: HTMLElement) => {
          const raw = element.getAttribute('data-align')
          if (!raw) return []
          try {
            return JSON.parse(raw) as Array<'left' | 'center' | 'right' | null>
          } catch {
            return []
          }
        },
      },
    }
  },
})

const linkProtocols = ['http', 'https', 'mailto', 'tg', 'tel']

/** The project stores links as they are written: absolute (`https:…`), root-relative (`/media/x`) or local (`./a.png`). */
export function isProjectLink(url: string): boolean {
  const value = url.trim()
  if (!value) return false
  if (/^(?:\.{0,2}\/)/.test(value) || value.startsWith('#')) return true
  return isAllowedUri(value, linkProtocols) !== null
}

/** Every extension of the document model. UI-only additions (node views) are applied in `ui/extensions.ts`. */
export function createModelExtensions(): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4, 5, 6] },
      codeBlock: { enableTabIndentation: true, tabSize: 2 },
      link: {
        openOnClick: false,
        autolink: true,
        linkOnPaste: false,
        protocols: linkProtocols,
        isAllowedUri: (url) => isProjectLink(url),
        HTMLAttributes: { rel: 'noopener noreferrer nofollow' },
      },
      undoRedo: { depth: 250, newGroupDelay: 350 },
    }),
    TextStyleKit,
    Subscript,
    Superscript,
    AlignedTable.configure({ resizable: false, allowTableNodeSelection: true, HTMLAttributes: { class: 'md-table' } }),
    TableRow,
    TableHeader,
    TableCell,
    Image.configure({ inline: true, allowBase64: true }),
    Placeholder.configure({
      placeholder: ({ node }) => (node.type.name === 'heading' ? 'عنوان' : 'متن خود را اینجا بنویسید…'),
      showOnlyWhenEditable: true,
    }),
    MathInline,
    MathBlock,
    CartesianPlane,
    GeometryFigure,
    SpecialBlock,
    RawInline,
    HonorificNode,
    EmojiNode,
    MiniNode,
    SpoilerMark,
  ] as AnyExtension[]
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    math: {
      /** Inserts an inline (`$…$`) or display (`$$…$$`) formula at the selection. */
      insertMath: (options: { latex: string; display?: boolean }) => ReturnType
      /** Replaces the LaTeX of the selected formula. */
      updateMathLatex: (latex: string) => ReturnType
    }
    specialBlock: {
      /** Inserts a project construct from its exact Markdown source. */
      insertSpecialBlock: (source: string, kind?: string) => ReturnType
    }
    cartesianPlane: {
      /** Inserts a coordinate plane from its versioned JSON payload. */
      insertCartesianPlane: (data: string) => ReturnType
    }
    geometryFigure: {
      /** Inserts a geometric figure from its versioned JSON payload. */
      insertGeometryFigure: (data: string) => ReturnType
    }
  }
}
