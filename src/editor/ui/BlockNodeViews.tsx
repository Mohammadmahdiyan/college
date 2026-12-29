import { useCallback, useMemo } from 'react'
import { NodeViewWrapper, useEditorState, type NodeViewProps } from '@tiptap/react'
import { Pencil, Trash2 } from 'lucide-react'
import { clsx } from 'clsx'
import { MarkdownRenderer } from '../../components/MarkdownRenderer'
import { HonorificMark } from '../../components/math/HonorificMark'
import { Emoji, Mini } from '../../components/mdx/InlineExtras'
import { emojiFile } from '../../lib/emojiRegistry'
import { getUIHooks } from './storage.ts'
import { deleteNodeAt } from './transactions.ts'
import { sanitizeInlineHtml } from '../markdown/html.ts'

/**
 * Constructs of the project that are not plain rich text (chat threads, galleries, embeds, accordions, long quotes,
 * text dividers, raw HTML). The editor shows what the public page will show — rendered by the site's own renderer —
 * and offers an explicit editor for the construct's source. Nothing is ever displayed as Markdown to the author.
 */

const KIND_LABELS: Record<string, string> = {
  chat: 'گفتگوی پرسش و پاسخ',
  directive: 'بلوک ساختاری',
  'ai-practice': 'دکمهٔ تمرین با هوش مصنوعی',
  longquote: 'نقل‌قول بلند',
  divider: 'جداکننده با متن',
  html: 'HTML',
  definition: 'تعریف پیوند',
  footnote: 'پانویس',
  footnoteDefinition: 'پانویس',
  yaml: 'سرصفحه',
  markdown: 'متن',
}

export function SpecialBlockView({ node, editor, getPos, selected, deleteNode }: NodeViewProps) {
  const source = String(node.attrs.source ?? '')
  const kind = String(node.attrs.kind ?? 'block')
  const label = KIND_LABELS[kind] ?? 'بلوک ویژه'

  const edit = useCallback(() => {
    const pos = typeof getPos === 'function' ? getPos() : undefined
    if (typeof pos !== 'number') return
    getUIHooks(editor)?.openSpecialBlockEditor(pos)
  }, [editor, getPos])

  return (
    <NodeViewWrapper
      className={clsx('md-special-block', selected && 'is-selected')}
      contentEditable={false}
      data-kind={kind}
      onDoubleClick={(event: React.MouseEvent) => {
        event.preventDefault()
        edit()
      }}
    >
      <div className="md-special-head">
        <span className="md-special-kind">{label}</span>
        <span className="md-special-actions">
          <button type="button" onClick={edit} title="ویرایش این بلوک" aria-label="ویرایش این بلوک">
            <Pencil aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const pos = typeof getPos === 'function' ? getPos() : undefined
              if (typeof pos === 'number' && deleteNodeAt(editor, pos)) return
              deleteNode()
            }}
            title="حذف این بلوک"
            aria-label="حذف این بلوک"
          >
            <Trash2 aria-hidden="true" className="size-3.5" />
          </button>
        </span>
      </div>
      <div className="md-special-preview">
        <MarkdownRenderer markdown={source} />
      </div>
    </NodeViewWrapper>
  )
}

export function RawInlineView({ node }: NodeViewProps) {
  const source = String(node.attrs.source ?? '')
  const display = String(node.attrs.display ?? '')
  const hint = String(node.attrs.hint ?? '')
  const html = String(node.attrs.html ?? '')
  const safeHtml = useMemo(() => (html ? sanitizeInlineHtml(html) : ''), [html])

  if (safeHtml) {
    return (
      <NodeViewWrapper
        as="span"
        className="md-raw-inline md-raw-inline-html"
        contentEditable={false}
        title={hint || 'قالب‌بندی HTML'}
        dangerouslySetInnerHTML={{ __html: safeHtml }}
      />
    )
  }
  return (
    <NodeViewWrapper as="span" className="md-raw-inline" contentEditable={false} title={hint || source}>
      {display || source}
    </NodeViewWrapper>
  )
}

const identitySrc = (src: string): string => src

/**
 * An image of the article. `./name.jpg` means a file that is exported next to `index.md`; the shell knows how to show
 * it while editing, and the Markdown keeps the relative name.
 */
export function ImageView({ node, editor, selected }: NodeViewProps) {
  const src = String(node.attrs.src ?? '')
  const alt = String(node.attrs.alt ?? '')
  const title = node.attrs.title ? String(node.attrs.title) : undefined
  // The shell owns the mapping `./name.jpg` → the URL of the file the author picked; it changes when a file is added.
  const resolve = useEditorState({
    editor,
    selector: ({ editor: current }) => getUIHooks(current)?.resolveAsset ?? identitySrc,
    equalityFn: (first, second) => first === second,
  })
  const resolved = resolve(src)
  return (
    <NodeViewWrapper as="span" className={clsx('md-image-node', selected && 'is-selected')} contentEditable={false}>
      <img src={resolved} alt={alt} title={title} draggable={false} />
    </NodeViewWrapper>
  )
}

export function HonorificView({ node }: NodeViewProps) {
  return (
    <NodeViewWrapper as="span" className="md-honorific-node" contentEditable={false}>
      <HonorificMark
        file={String(node.attrs.file ?? '')}
        label={String(node.attrs.label ?? '')}
        width={node.attrs.width ? String(node.attrs.width) : undefined}
        height={node.attrs.height ? String(node.attrs.height) : undefined}
        verticalAlign={node.attrs.verticalAlign ? String(node.attrs.verticalAlign) : undefined}
      />
    </NodeViewWrapper>
  )
}

export function EmojiView({ node }: NodeViewProps) {
  const name = String(node.attrs.name ?? '')
  const file = emojiFile(name) ?? ''
  return (
    <NodeViewWrapper as="span" className="md-emoji-node" contentEditable={false}>
      <Emoji emojiName={name} emojiFile={file} emojiLiteral={String(node.attrs.literal ?? '') || undefined} />
    </NodeViewWrapper>
  )
}

export function MiniView({ node }: NodeViewProps) {
  return (
    <NodeViewWrapper as="span" className="md-mini-node" contentEditable={false}>
      <Mini miniSize={String(node.attrs.size ?? 'medium')} miniPlacement={String(node.attrs.placement ?? 'top')}>
        {String(node.attrs.text ?? '')}
      </Mini>
    </NodeViewWrapper>
  )
}
