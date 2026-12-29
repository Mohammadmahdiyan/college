import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import type { Editor } from '@tiptap/core'
import { Bold, Italic, List, ListOrdered, Redo2, Sigma, Strikethrough, Underline, Undo2 } from 'lucide-react'
import { clsx } from 'clsx'
import { createEditorExtensions } from './extensions'
import { markdownToDocJson } from '../markdown/parse'
import { serializeDoc } from '../markdown/serialize'
import { createInlineMathEditBus, setUIHooks } from './storage'
import { MathDialog } from './MathDialog'
import { updateNodeAt, deleteNodeAt } from './transactions'
import { cleanEditableLatex } from '../math/latex'
import type { RichTextEditorProps } from './RichTextEditor'

/**
 * A small rich-text field for the inside of a project construct (one chat message, the text of a quote, the body of an
 * accordion item). It is the same document model, the same Markdown round-trip and the same formula rendering as the
 * article editor, just compact: the author writes prose and formulas, never syntax.
 */
export function MiniMarkdownField({
  value,
  onChange,
  label,
  placeholder,
  autoFocus = false,
  minHeight = '5rem',
  resolveAsset,
  className,
}: {
  value: string
  onChange: (markdown: string) => void
  label: string
  placeholder?: string
  autoFocus?: boolean
  minHeight?: string
  resolveAsset?: RichTextEditorProps['resolveAsset']
  className?: string
}) {
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  const lastEmitted = useRef(value)
  const timer = useRef<number | null>(null)
  const editorRef = useRef<Editor | null>(null)
  const bus = useMemo(() => createInlineMathEditBus(), [])
  const [initialContent] = useState(() => markdownToDocJson(value))
  const extensions = useMemo(() => createEditorExtensions(), [])
  const [mathDialog, setMathDialog] = useState<{ mode: 'insert' | 'edit'; latex: string; display: boolean; pos?: number; from: number; to: number } | null>(null)

  const flush = useCallback((current: Editor | null) => {
    if (!current) return
    const markdown = serializeDoc(current.state.doc)
    if (markdown === lastEmitted.current) return
    lastEmitted.current = markdown
    onChangeRef.current(markdown)
  }, [])

  const editor = useEditor({
    extensions,
    // The editor is created in an effect: creating it during render makes Tiptap's first state updates land on a
    // component that has not mounted yet (React warns about exactly that).
    immediatelyRender: false,
    content: initialContent,
    autofocus: autoFocus ? 'end' : false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: 'md-editor-prose md-mini-prose',
        dir: 'rtl',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
      },
      handleKeyDown: (_view, event) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
          event.preventDefault()
          ;(event.target as HTMLElement | null)?.blur()
          return true
        }
        return false
      },
    },
    onCreate: ({ editor: current }) => {
      editorRef.current = current
    },
    onBlur: ({ editor: current }) => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current)
        timer.current = null
      }
      flush(current)
    },
    onUpdate: ({ editor: current }) => {
      if (timer.current !== null) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        timer.current = null
        flush(current)
      }, 250)
    },
  })

  useEffect(() => {
    editorRef.current = editor
  }, [editor])

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
      flush(editorRef.current)
    }
  }, [flush])

  // The value comes from the form around the field (for example when the author switches the chat message being
  // edited); a new draft replaces the document instead of merging into it.
  useEffect(() => {
    if (!editor) return
    if (value === lastEmitted.current) return
    lastEmitted.current = value
    editor.commands.setContent(markdownToDocJson(value), { emitUpdate: false })
  }, [editor, value])

  const insertFormula = useCallback((latex: string, display: boolean) => {
    if (!editor || !mathDialog) return
    const start = Math.min(mathDialog.from, editor.state.doc.content.size)
    const end = Math.min(mathDialog.to, editor.state.doc.content.size)
    if (mathDialog.mode === 'edit' && typeof mathDialog.pos === 'number') {
      updateNodeAt(editor, mathDialog.pos, { latex })
    } else {
      editor
        .chain()
        .focus()
        .setTextSelection({ from: start, to: Math.max(start, end) })
        .insertContent({ type: display ? 'mathBlock' : 'mathInline', attrs: { latex } })
        .run()
    }
    setMathDialog(null)
  }, [editor, mathDialog])

  useEffect(() => {
    if (!editor) return
    setUIHooks(editor, {
      requestInlineMathEdit: (pos) => bus.request(pos),
      consumeInlineMathEdit: (pos) => bus.consume(pos),
      subscribeInlineMathEdit: (listener) => bus.subscribe(listener),
      openMathDialog: ({ latex, display, pos }) => {
        const { from, to } = editor.state.selection
        setMathDialog({ mode: pos === undefined ? 'insert' : 'edit', latex, display, pos, from, to })
      },
      openSpecialBlockEditor: () => {},
      resolveAsset: (src) => resolveAsset?.(src) ?? src,
    })
  }, [bus, editor, resolveAsset])

  const EMPTY_STATE = { bold: false, italic: false, underline: false, strike: false, bulletList: false, orderedList: false, canUndo: false, canRedo: false }
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current
        ? {
            bold: current.isActive('bold'),
            italic: current.isActive('italic'),
            underline: current.isActive('underline'),
            strike: current.isActive('strike'),
            bulletList: current.isActive('bulletList'),
            orderedList: current.isActive('orderedList'),
            canUndo: current.can().undo(),
            canRedo: current.can().redo(),
          }
        : EMPTY_STATE,
  }) ?? EMPTY_STATE

  const openBuilder = () => {
    if (!editor) return
    const { from, to } = editor.state.selection
    setMathDialog({ mode: 'insert', latex: '', display: false, from, to })
  }

  const button = (active: boolean) =>
    clsx(
      'inline-flex min-h-8 min-w-8 items-center justify-center rounded-[var(--radius-sm)] px-1.5',
      active ? 'bg-[var(--brand)] text-[var(--brand-contrast)]' : 'text-[var(--text)] hover:bg-[var(--surface-alt)]',
    )

  return (
    <div className={clsx('md-mini-field grid gap-1', className)}>
      <div role="toolbar" aria-label={`قالب‌بندی ${label}`} className="flex flex-wrap items-center gap-0.5 rounded-[var(--radius-sm)] border border-[var(--border-light)] bg-[var(--surface-alt)] p-1">
        <button type="button" aria-label="پررنگ" aria-pressed={state.bold} onMouseDown={(event) => event.preventDefault()} onClick={() => editor?.chain().focus().toggleBold().run()} className={button(state.bold)}>
          <Bold aria-hidden="true" className="size-3.5" />
        </button>
        <button type="button" aria-label="کج" aria-pressed={state.italic} onMouseDown={(event) => event.preventDefault()} onClick={() => editor?.chain().focus().toggleItalic().run()} className={button(state.italic)}>
          <Italic aria-hidden="true" className="size-3.5" />
        </button>
        <button type="button" aria-label="زیرخط" aria-pressed={state.underline} onMouseDown={(event) => event.preventDefault()} onClick={() => editor?.chain().focus().toggleUnderline().run()} className={button(state.underline)}>
          <Underline aria-hidden="true" className="size-3.5" />
        </button>
        <button type="button" aria-label="خط‌خورده" aria-pressed={state.strike} onMouseDown={(event) => event.preventDefault()} onClick={() => editor?.chain().focus().toggleStrike().run()} className={button(state.strike)}>
          <Strikethrough aria-hidden="true" className="size-3.5" />
        </button>
        <button type="button" aria-label="فهرست نشانه‌دار" aria-pressed={state.bulletList} onMouseDown={(event) => event.preventDefault()} onClick={() => editor?.chain().focus().toggleBulletList().run()} className={button(state.bulletList)}>
          <List aria-hidden="true" className="size-3.5" />
        </button>
        <button type="button" aria-label="فهرست شماره‌دار" aria-pressed={state.orderedList} onMouseDown={(event) => event.preventDefault()} onClick={() => editor?.chain().focus().toggleOrderedList().run()} className={button(state.orderedList)}>
          <ListOrdered aria-hidden="true" className="size-3.5" />
        </button>
        <button type="button" aria-label="درج فرمول" onMouseDown={(event) => event.preventDefault()} onClick={openBuilder} className={button(false)}>
          <Sigma aria-hidden="true" className="size-3.5" />
        </button>
        <span className="mx-0.5 h-5 w-px bg-[var(--border-light)]" aria-hidden="true" />
        <button type="button" aria-label="واگرد" disabled={!state.canUndo} onMouseDown={(event) => event.preventDefault()} onClick={() => editor?.chain().focus().undo().run()} className={button(false)}>
          <Undo2 aria-hidden="true" className="size-3.5" />
        </button>
        <button type="button" aria-label="ازنو" disabled={!state.canRedo} onMouseDown={(event) => event.preventDefault()} onClick={() => editor?.chain().focus().redo().run()} className={button(false)}>
          <Redo2 aria-hidden="true" className="size-3.5" />
        </button>
      </div>
      <div
        className="md-mini-surface overflow-auto rounded-[var(--radius-sm)] border border-[var(--border-light)] bg-[var(--surface)] px-2 py-1.5"
        style={{ minHeight }}
      >
        <EditorContent editor={editor} />
      </div>
      {editor && !value.trim() && placeholder ? (
        <p className="m-0 text-xs text-[var(--text-muted)]">{placeholder}</p>
      ) : null}
      {mathDialog && (
        <MathDialog
          open
          mode={mathDialog.mode}
          initialLatex={mathDialog.latex}
          initialDisplay={mathDialog.display}
          onClose={() => setMathDialog(null)}
          onSubmit={(latex, display) => insertFormula(cleanEditableLatex(latex) || latex.trim(), display)}
          onDelete={
            mathDialog.mode === 'edit' && typeof mathDialog.pos === 'number'
              ? () => {
                  if (editor && typeof mathDialog.pos === 'number') deleteNodeAt(editor, mathDialog.pos)
                  setMathDialog(null)
                }
              : undefined
          }
        />
      )}
    </div>
  )
}
