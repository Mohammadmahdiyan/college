import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import type { Editor } from '@tiptap/core'
import { Eye, Info, X } from 'lucide-react'
import { clsx } from 'clsx'
import { Button, Modal } from '../../components/editor/ui'
import { ElementDialog, type ArticleOption, type StickerRegistration } from '../../components/editor/ElementDialog'
import { MarkdownRenderer } from '../../components/MarkdownRenderer'
import type { EditorElement } from '../../lib/editorElements'
import { createEditorExtensions } from './extensions'
import { Toolbar } from './Toolbar'
import { MathDialog } from './MathDialog'
import { ImageDialog, LinkDialog, TableDialog } from './dialogs'
import { BlockEditorDialog } from './BlockEditorDialog'
import { CartesianEditor } from '../../cartesian/CartesianEditor'
import { createSampleChart, decodeChartData, encodeChartData, type CartesianChartData } from '../../cartesian/model'
import { GeometryEditor } from '../../geometry/GeometryEditor'
import { createGeometryFigure, decodeFigureData, encodeFigureData, type GeometryFigureData } from '../../geometry/model'
import { createInlineMathEditBus, setUIHooks, type EditorUIHooks } from './storage'
import { deleteNodeAt, updateNodeAt } from './transactions'
import { accordionSnippet } from '../../lib/editorElements'
import { markdownToDocJson } from '../markdown/parse'
import { serializeDoc, serializeFragment } from '../markdown/serialize'
import { parseClipboardPayload } from '../clipboard/paste'
import { actionLatex, type QuickMathAction } from '../math/quick'
import { cleanEditableLatex } from '../math/latex'
import type { Node as PMNode } from '@tiptap/pm/model'
import './editor.css'

/**
 * The writing surface of the university editor.
 *
 * The author sees the article as it will be published and types into it directly: no Markdown syntax, no LaTeX, no
 * block-by-block text areas. Underneath, the document is a ProseMirror tree that is parsed from and serialised back
 * to the project's Markdown, so `index.md` stays the source of truth and every other page and tool keeps working.
 */

const MATH_ELEMENT_OPENERS: Record<string, { display: boolean; latex?: string }> = {
  'math-inline': { display: false },
  'math-block': { display: true },
  'math-latex': { display: false },
  'math-aligned': { display: true, latex: '\\begin{aligned} #? &= #? \\\\ #? &= #? \\end{aligned}' },
  'math-matrix': { display: true, latex: '\\begin{bmatrix} #? & #? \\\\ #? & #? \\end{bmatrix}' },
  'math-cases': { display: true, latex: '\\begin{cases} #? & #? \\\\ #? & #? \\end{cases}' },
}

interface MathDialogState {
  mode: 'insert' | 'edit'
  latex: string
  display: boolean
  pos?: number
  group?: string
  from: number
  to: number
}

export interface RichTextEditorProps {
  value: string
  onChange: (value: string) => void
  articles: readonly ArticleOption[]
  registerFile: (file: File) => string
  registerSticker: (key: string, file: File) => StickerRegistration
  replaceSticker: (oldKey: string, key: string, file: File) => StickerRegistration
  unregisterSticker: (key: string) => void
  /** `./photo.jpg` → a URL the browser can display while editing (files of the article are only exported later). */
  resolveAsset?: (src: string) => string | undefined
  className?: string
}

export function RichTextEditor({
  value,
  onChange,
  articles,
  registerFile,
  registerSticker,
  replaceSticker,
  unregisterSticker,
  resolveAsset: resolveAssetProp,
  className,
}: RichTextEditorProps) {
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  const lastEmitted = useRef(value)
  const emitTimer = useRef<number | null>(null)
  const mathBus = useMemo(() => createInlineMathEditBus(), [])
  const [notice, setNotice] = useState<string | null>(null)
  const [wordCount, setWordCount] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [mathDialog, setMathDialog] = useState<MathDialogState | null>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkState, setLinkState] = useState({ url: '', text: '', hasSelection: false })
  const [imageOpen, setImageOpen] = useState(false)
  const [imageState, setImageState] = useState<{ src: string; alt: string; title: string; pos: number } | null>(null)
  const [tableOpen, setTableOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewMarkdown, setPreviewMarkdown] = useState('')
  const [elementDialog, setElementDialog] = useState<{ element: EditorElement; text: string } | null>(null)
  const [specialDialog, setSpecialDialog] = useState<{ pos: number; kind: string; source: string } | null>(null)
  const [cartesianDialog, setCartesianDialog] = useState<{
    mode: 'insert' | 'edit'
    pos?: number
    from: number
    data: CartesianChartData
  } | null>(null)
  const [geometryDialog, setGeometryDialog] = useState<{
    mode: 'insert' | 'edit'
    pos?: number
    from: number
    data: GeometryFigureData
  } | null>(null)

  const flush = useCallback((editor: Editor | null) => {
    if (!editor) return
    const markdown = serializeDoc(editor.state.doc)
    if (markdown === lastEmitted.current) return
    lastEmitted.current = markdown
    onChangeRef.current(markdown)
    setDirty(false)
  }, [])

  const actionsRef = useRef<{
    openLink: () => void
    editSelectedNode: () => boolean
  }>({
    openLink: () => {},
    editSelectedNode: () => false,
  })
  const editorRef = useRef<Editor | null>(null)

  // Files the author registered while writing: their preview URL is known here even before the parent re-renders.
  const [localAssets, setLocalAssets] = useState<Record<string, string>>({})
  const registerAssetRef = useRef<(file: File) => string>(() => '')
  const registerAsset = useCallback((file: File) => {
    const path = registerFile(file)
    const url = URL.createObjectURL(file)
    setLocalAssets((previous) => ({ ...previous, [path]: url, [path.replace(/^\.\//, '')]: url }))
    return path
  }, [registerFile])
  useEffect(() => {
    registerAssetRef.current = registerAsset
  }, [registerAsset])

  const resolveAssetPropRef = useRef(resolveAssetProp)
  useEffect(() => {
    resolveAssetPropRef.current = resolveAssetProp
  }, [resolveAssetProp])

  const resolveAsset = useCallback((src: string) => {
    if (/^(?:https?:|data:|blob:|\/)/i.test(src)) return src
    const name = src.replace(/^\.\//, '')
    return localAssets[name] ?? localAssets[src] ?? resolveAssetPropRef.current?.(src) ?? src
  }, [localAssets])

  // Read and build once: the editor owns its document from here on and writes changes back as Markdown.
  const [initialContent] = useState(() => markdownToDocJson(value))
  const extensions = useMemo(() => createEditorExtensions(), [])

  const editor = useEditor({
    extensions,
    // The editor is created in an effect: creating it during render makes Tiptap's first state updates land on a
    // component that has not mounted yet (React warns about exactly that).
    immediatelyRender: false,
    content: initialContent,
    autofocus: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        class: 'md-editor-prose',
        dir: 'rtl',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': 'متن نوشته',
      },
      handleKeyDown: (_view, event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
          event.preventDefault()
          actionsRef.current.openLink()
          return true
        }
        if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
          if (actionsRef.current.editSelectedNode()) {
            event.preventDefault()
            return true
          }
        }
        return false
      },
      handlePaste: (_view, event) => {
        const editorInstance = editorRef.current
        if (!editorInstance) return false
        const data = event.clipboardData
        if (!data) return false
        // An image file on the clipboard (a screenshot, a copied picture) becomes a real image of the article.
        const file = Array.from(data.files ?? [])[0]
        if (file && file.type.startsWith('image/')) {
          event.preventDefault()
          const src = registerAssetRef.current(file)
          editorInstance.chain().focus().setImage({ src, alt: file.name }).run()
          return true
        }
        if (editorInstance.isActive('codeBlock')) return false
        const result = parseClipboardPayload({ html: data.getData('text/html'), text: data.getData('text/plain') }, editorInstance.schema)
        if (!result) return false
        event.preventDefault()
        editorInstance.chain().focus().insertContent(result.blocks).run()
        if (result.warning) setNotice(result.warning)
        else if (result.source === 'html' || result.source === 'markdown') setNotice(null)
        return true
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false
        void view
        const editorInstance = editorRef.current
        const dragEvent = event as DragEvent
        const files = Array.from(dragEvent.dataTransfer?.files ?? [])
        if (!editorInstance || !files.length) return false
        event.preventDefault()
        const coordinates = editorInstance.view.posAtCoords({ left: (event as DragEvent).clientX, top: (event as DragEvent).clientY })
        if (coordinates) editorInstance.commands.setTextSelection(coordinates.pos)
        let inserted = 0
        for (const file of files) {
          if (!file.type.startsWith('image/')) continue
          const src = registerAssetRef.current(file)
          const image = { type: 'image', attrs: { src, alt: file.name } }
          editorInstance.chain().focus().insertContent(inserted === 0 ? image : [image]).run()
          inserted += 1
        }
        return inserted > 0
      },
    },
    onUpdate: ({ editor: current }) => {
      setDirty(true)
      if (emitTimer.current !== null) window.clearTimeout(emitTimer.current)
      emitTimer.current = window.setTimeout(() => {
        emitTimer.current = null
        flush(current)
      }, 400)
      const text = current.state.doc.textBetween(0, current.state.doc.content.size, ' ', ' ')
      setWordCount(text.trim() ? text.trim().split(/\s+/u).length : 0)
    },
    onBlur: ({ editor: current }) => {
      // Leaving the text (pressing «بعدی» or «ذخیره») must not lose the last few characters to the debounce.
      if (emitTimer.current !== null) {
        window.clearTimeout(emitTimer.current)
        emitTimer.current = null
      }
      flush(current)
    },
    onCreate: ({ editor: current }) => {
      editorRef.current = current
      const text = current.state.doc.textBetween(0, current.state.doc.content.size, ' ', ' ')
      setWordCount(text.trim() ? text.trim().split(/\s+/u).length : 0)
    },
  })

  useEffect(() => {
    editorRef.current = editor
  }, [editor])

  // A new draft (another article, another page of a book) replaces the document instead of merging into it.
  useEffect(() => {
    if (!editor) return
    if (value === lastEmitted.current) return
    lastEmitted.current = value
    editor.commands.setContent(markdownToDocJson(value), { emitUpdate: false })
  }, [editor, value])

  useEffect(() => {
    return () => {
      if (emitTimer.current !== null) window.clearTimeout(emitTimer.current)
      const current = editorRef.current
      if (current) {
        const markdown = serializeDoc(current.state.doc)
        if (markdown !== lastEmitted.current) {
          lastEmitted.current = markdown
          onChangeRef.current(markdown)
        }
      }
    }
  }, [])

  const openImage = useCallback(() => {
    if (!editor) return
    const { selection } = editor.state
    const node = selection.$from.nodeAfter
    if (node && node.type.name === 'image') {
      const attrs = node.attrs
      setImageState({
        src: String(attrs.src ?? ''),
        alt: String(attrs.alt ?? ''),
        title: String(attrs.title ?? ''),
        pos: selection.from,
      })
    } else {
      setImageState(null)
    }
    setImageOpen(true)
  }, [editor])

  const openLink = useCallback(() => {
    if (!editor) return
    const { from, to, empty } = editor.state.selection
    setLinkState({
      url: String(editor.getAttributes('link').href ?? ''),
      text: empty ? '' : editor.state.doc.textBetween(from, to, ' '),
      hasSelection: !empty || Boolean(editor.getAttributes('link').href),
    })
    setLinkOpen(true)
  }, [editor])

  const closeMathDialog = useCallback(() => setMathDialog(null), [])

  const openMathBuilder = useCallback((options?: { display?: boolean; group?: string; latex?: string }) => {
    if (!editor) return
    const { from, to } = editor.state.selection
    setMathDialog({ mode: 'insert', latex: options?.latex ?? '', display: options?.display ?? false, group: options?.group, from, to })
  }, [editor])

  const requestInlineEdit = useCallback((pos: number) => {
    mathBus.request(pos)
  }, [mathBus])

  const quickMath = useCallback((action: QuickMathAction) => {
    if (!editor) return
    const { from, to } = editor.state.selection
    const selected = from === to ? '' : editor.state.doc.textBetween(from, to, ' ')
    const latex = actionLatex(action, selected)
    if (!latex) return
    const json = { type: action.display ? 'mathBlock' : 'mathInline', attrs: { latex } }
    editor.chain().focus().insertContent(json).run()
    // `insertContent` leaves the caret after the formula; the node view needs the position of the atom itself.
    const pos = findFormula(editor, latex)
    if (pos !== null) requestInlineEdit(pos)
  }, [editor, requestInlineEdit])

  const openCartesianEditor = useCallback((pos: number) => {
    if (!editor) return
    const node = editor.state.doc.nodeAt(pos)
    if (!node || node.type.name !== 'cartesianPlane') return
    const { from } = editor.state.selection
    setCartesianDialog({ mode: 'edit', pos, from, data: decodeChartData(String(node.attrs.data ?? '')) })
  }, [editor])

  const openCartesianInsert = useCallback(() => {
    if (!editor) return
    const { from } = editor.state.selection
    setCartesianDialog({ mode: 'insert', from, data: createSampleChart() })
  }, [editor])

  const openGeometryEditor = useCallback((pos: number) => {
    if (!editor) return
    const node = editor.state.doc.nodeAt(pos)
    if (!node || node.type.name !== 'geometryFigure') return
    const { from } = editor.state.selection
    setGeometryDialog({ mode: 'edit', pos, from, data: decodeFigureData(String(node.attrs.data ?? '')) })
  }, [editor])

  const openGeometryInsert = useCallback(() => {
    if (!editor) return
    const { from } = editor.state.selection
    setGeometryDialog({ mode: 'insert', from, data: createGeometryFigure('square') })
  }, [editor])

  const submitGeometry = useCallback((figure: GeometryFigureData) => {
    if (!editor || !geometryDialog) return
    const encoded = encodeFigureData(figure)
    if (geometryDialog.mode === 'edit' && geometryDialog.pos !== undefined) {
      updateNodeAt(editor, geometryDialog.pos, { data: encoded })
    } else {
      editor.chain().focus().insertContentAt(geometryDialog.from, { type: 'geometryFigure', attrs: { data: encoded } }).run()
    }
    setGeometryDialog(null)
  }, [editor, geometryDialog])

  const deleteGeometry = useCallback(() => {
    if (!editor || !geometryDialog) return
    if (geometryDialog.mode === 'edit' && geometryDialog.pos !== undefined) deleteNodeAt(editor, geometryDialog.pos)
    setGeometryDialog(null)
  }, [editor, geometryDialog])

  const submitCartesian = useCallback((data: CartesianChartData) => {
    if (!editor || !cartesianDialog) return
    const encoded = encodeChartData(data)
    if (cartesianDialog.mode === 'edit' && cartesianDialog.pos !== undefined) {
      updateNodeAt(editor, cartesianDialog.pos, { data: encoded })
    } else {
      editor.chain().focus().insertContentAt(cartesianDialog.from, { type: 'cartesianPlane', attrs: { data: encoded } }).run()
    }
    setCartesianDialog(null)
  }, [editor, cartesianDialog])

  const deleteCartesian = useCallback(() => {
    if (!editor || !cartesianDialog) return
    if (cartesianDialog.mode === 'edit' && cartesianDialog.pos !== undefined) deleteNodeAt(editor, cartesianDialog.pos)
    setCartesianDialog(null)
  }, [editor, cartesianDialog])

  const openSpecialBlockEditor = useCallback((pos: number) => {
    if (!editor) return
    const node = editor.state.doc.nodeAt(pos)
    if (!node) return
    setSpecialDialog({ pos, kind: String(node.attrs.kind ?? 'block'), source: String(node.attrs.source ?? '') })
  }, [editor])

  // Node views talk to the shell through the editor's storage; they never import the shell itself.
  useEffect(() => {
    if (!editor) return
    const hooks: EditorUIHooks = {
      requestInlineMathEdit: requestInlineEdit,
      consumeInlineMathEdit: (pos) => mathBus.consume(pos),
      subscribeInlineMathEdit: (listener) => mathBus.subscribe(listener),
      openMathDialog: ({ latex, display, pos }) => {
        const { from, to } = editor.state.selection
        setMathDialog({ mode: pos === undefined ? 'insert' : 'edit', latex, display, pos, from, to })
      },
      openSpecialBlockEditor,
      openCartesianEditor,
      openGeometryEditor,
      resolveAsset,
    }
    setUIHooks(editor, hooks)
  }, [editor, mathBus, openCartesianEditor, openGeometryEditor, openSpecialBlockEditor, requestInlineEdit, resolveAsset])

  // Image node views read the file mapping through storage: after a file is added they refresh once.
  useEffect(() => {
    if (!editor) return
    editor.view.dispatch(editor.state.tr)
  }, [editor, resolveAsset])

  const editSelectedNode = useCallback((): boolean => {
    if (!editor) return false
    const { selection } = editor.state
    const nodeAfter = selection.$from.nodeAfter
    if (nodeAfter && (nodeAfter.type.name === 'mathInline' || nodeAfter.type.name === 'mathBlock')) {
      requestInlineEdit(selection.from)
      return true
    }
    if (nodeAfter && nodeAfter.type.name === 'cartesianPlane') {
      openCartesianEditor(selection.from)
      return true
    }
    if (nodeAfter && nodeAfter.type.name === 'geometryFigure') {
      openGeometryEditor(selection.from)
      return true
    }
    if (nodeAfter && nodeAfter.type.name === 'specialBlock') {
      openSpecialBlockEditor(selection.from)
      return true
    }
    return false
  }, [editor, openCartesianEditor, openGeometryEditor, openSpecialBlockEditor, requestInlineEdit])

  useEffect(() => {
    actionsRef.current = {
      openLink,
      editSelectedNode,
    }
  }, [editSelectedNode, openLink])

  const pickElement = useCallback((element: EditorElement) => {
    if (!editor) return
    const opener = MATH_ELEMENT_OPENERS[element.id]
    if (opener) {
      const { from, to } = editor.state.selection
      const selected = from === to ? '' : editor.state.doc.textBetween(from, to, ' ')
      setMathDialog({
        mode: 'insert',
        latex: opener.latex ? opener.latex.replace(/#0/g, selected || '#?') : '',
        display: opener.display,
        from,
        to,
      })
      return
    }
    const { from, to } = editor.state.selection
    setElementDialog({ element, text: from === to ? '' : editor.state.doc.textBetween(from, to, ' ') })
  }, [editor])

  const insertAccordion = useCallback((copy: boolean) => {
    if (!editor) return
    // Same path as pasting the scaffold Markdown: it lands as a rendered «بلوک ویژه» at the caret/selection.
    // A trailing empty paragraph is added so the selection lands in text after the inserted (atomic) block —
    // otherwise tiptap leaves the block node-selected and the next insert would replace it.
    const source = accordionSnippet({ copy })
    const parsed = parseClipboardPayload({ text: source }, editor.schema)
    if (parsed) editor.chain().focus().insertContent([...parsed.blocks, { type: 'paragraph' }]).run()
    else editor.chain().focus().insertContent({ type: 'paragraph', content: [{ type: 'text', text: source }] }).run()
  }, [editor])

  const submitMath = useCallback((latex: string, display: boolean) => {
    if (!editor || !mathDialog) return
    const clean = cleanEditableLatex(latex) || latex.trim()
    if (mathDialog.mode === 'edit' && typeof mathDialog.pos === 'number') {
      const pos = mathDialog.pos
      const node = editor.state.doc.nodeAt(pos)
      if (node) {
        const transaction = editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, latex: clean })
        editor.view.dispatch(transaction)
      }
    } else {
      const start = Math.min(mathDialog.from, editor.state.doc.content.size)
      const end = Math.min(mathDialog.to, editor.state.doc.content.size)
      editor
        .chain()
        .focus()
        .setTextSelection({ from: start, to: Math.max(start, end) })
        .insertContent({ type: display ? 'mathBlock' : 'mathInline', attrs: { latex: clean } })
        .run()
    }
    setMathDialog(null)
  }, [editor, mathDialog])

  const deleteMath = useCallback(() => {
    if (!editor || !mathDialog || typeof mathDialog.pos !== 'number') return
    deleteNodeAt(editor, mathDialog.pos)
    setMathDialog(null)
  }, [editor, mathDialog])

  const submitLink = useCallback((url: string, text: string) => {
    if (!editor) return
    const chain = editor.chain().focus()
    if (linkState.hasSelection) {
      chain.extendMarkRange('link').setLink({ href: url }).run()
    } else {
      chain.insertContent({ type: 'text', text, marks: [{ type: 'link', attrs: { href: url } }] }).run()
    }
    setLinkOpen(false)
  }, [editor, linkState.hasSelection])

  const removeLink = useCallback(() => {
    editor?.chain().focus().extendMarkRange('link').unsetLink().run()
    setLinkOpen(false)
  }, [editor])

  const submitImage = useCallback((image: { src: string; alt: string; title: string }) => {
    if (!editor) return
    const current = imageState
    const node = current && current.pos >= 0 ? editor.state.doc.nodeAt(current.pos) : null
    if (current && node && node.type.name === 'image') {
      updateNodeAt(editor, current.pos, { src: image.src, alt: image.alt, title: image.title || null })
    } else {
      editor.chain().focus().setImage({ src: image.src, alt: image.alt, title: image.title || undefined }).run()
    }
    setImageOpen(false)
    setImageState(null)
  }, [editor, imageState])

  const submitElement = useCallback((markdown: string) => {
    setElementDialog(null)
    if (!editor) return
    const parsed = parseClipboardPayload({ text: markdown }, editor.schema)
    if (parsed) editor.chain().focus().insertContent(parsed.blocks).run()
    else editor.chain().focus().insertContent({ type: 'paragraph', content: [{ type: 'text', text: markdown }] }).run()
  }, [editor])

  const submitSpecialBlock = useCallback((source: string) => {
    if (!editor || !specialDialog) return
    updateNodeAt(editor, specialDialog.pos, { source })
    setSpecialDialog(null)
  }, [editor, specialDialog])

  const deleteSpecialBlock = useCallback(() => {
    if (!editor || !specialDialog) return
    deleteNodeAt(editor, specialDialog.pos)
    setSpecialDialog(null)
  }, [editor, specialDialog])

  const openPreview = useCallback(() => {
    if (!editor) return
    setPreviewMarkdown(serializeDoc(editor.state.doc))
    setPreviewOpen(true)
  }, [editor])

  const copySelection = useCallback(async () => {
    if (!editor) return
    const { from, to } = editor.state.selection
    const slice = editor.state.doc.slice(from, to)
    const nodes: PMNode[] = []
    slice.content.forEach((node) => nodes.push(node))
    const markdown = serializeFragment(nodes)
    try {
      await navigator.clipboard.writeText(markdown)
      setNotice('بخش انتخاب‌شده به‌صورت Markdown کپی شد.')
    } catch {
      setNotice('کپی کردن در این مرورگر ممکن نشد.')
    }
  }, [editor])

  return (
    <div className={clsx('md-editor-shell grid gap-2', className)} dir="rtl">
      {editor ? (
        <Toolbar
          editor={editor}
          onQuickMath={quickMath}
          onOpenMathBuilder={openMathBuilder}
          onOpenLink={openLink}
          onOpenImage={openImage}
          onOpenTable={() => setTableOpen(true)}
          onInsertCartesian={openCartesianInsert}
          onInsertGeometry={openGeometryInsert}
          onPickElement={pickElement}
          onPreview={openPreview}
          onInsertAccordion={insertAccordion}
        />
      ) : (
        <div className="h-24 animate-pulse rounded-[var(--radius-md)] bg-[var(--surface-alt)]" aria-hidden="true" />
      )}

      {notice && (
        <div role="status" className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--border-light)] bg-[var(--surface-alt)] px-3 py-2 text-sm">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--info)]" />
          <span className="flex-1">{notice}</span>
          <button type="button" aria-label="بستن پیام" onClick={() => setNotice(null)} className="rounded p-1 hover:bg-[var(--surface)]">
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      )}

      <div
        className="md-editor-surface rounded-[var(--radius-card)] border border-[var(--border-light)] bg-[var(--surface)] p-3 shadow-[var(--shadow-card)] sm:p-5"
        onClick={(event) => {
          if (event.target === event.currentTarget) editor?.commands.focus()
        }}
      >
        <EditorContent editor={editor} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[var(--text-secondary)]">
        <span>{wordCount.toLocaleString('fa-IR')} واژه</span>
        <span aria-live="polite">{dirty ? 'در حال نوشتن…' : 'ذخیره شد'}</span>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void copySelection()} className="underline hover:text-[var(--text)]">
            کپی بخش انتخاب‌شده
          </button>
          <Button type="button" size="sm" variant="ghost" icon={<Eye aria-hidden="true" className="size-4" />} onClick={openPreview}>
            پیش‌نمایش
          </Button>
        </div>
      </div>

      {mathDialog && (
        <MathDialog
          open
          mode={mathDialog.mode}
          initialLatex={mathDialog.latex}
          initialDisplay={mathDialog.display}
          initialGroup={mathDialog.group}
          onClose={closeMathDialog}
          onSubmit={submitMath}
          onDelete={mathDialog.mode === 'edit' ? deleteMath : undefined}
        />
      )}

      {linkOpen && (
        <LinkDialog
          open
          initialUrl={linkState.url}
          initialText={linkState.text}
          hasSelection={linkState.hasSelection}
          onClose={() => setLinkOpen(false)}
          onSubmit={submitLink}
          onRemove={linkState.url ? removeLink : undefined}
        />
      )}

      {imageOpen && (
        <ImageDialog
          open
          mode={imageState ? 'edit' : 'insert'}
          initialSrc={imageState?.src ?? ''}
          initialAlt={imageState?.alt ?? ''}
          initialTitle={imageState?.title ?? ''}
          onClose={() => {
            setImageOpen(false)
            setImageState(null)
          }}
          onSubmit={submitImage}
          registerFile={registerAsset}
        />
      )}

      {tableOpen && (
        <TableDialog
          open
          onClose={() => setTableOpen(false)}
          onSubmit={({ rows, cols, withHeaderRow }) => {
            editor?.chain().focus().insertTable({ rows, cols, withHeaderRow }).run()
            setTableOpen(false)
          }}
        />
      )}

      {elementDialog && (
        <ElementDialog
          key={elementDialog.element.id}
          element={elementDialog.element}
          initialText={elementDialog.text}
          articles={articles}
          registerFile={registerFile}
          registerSticker={registerSticker}
          replaceSticker={replaceSticker}
          unregisterSticker={unregisterSticker}
          onSubmit={submitElement}
          onClose={() => setElementDialog(null)}
        />
      )}

      {specialDialog && (
        <BlockEditorDialog
          key={`${specialDialog.pos}-${specialDialog.source.length}`}
          kind={specialDialog.kind}
          source={specialDialog.source}
          resolveAsset={resolveAsset}
          onClose={() => setSpecialDialog(null)}
          onSubmit={submitSpecialBlock}
          onDelete={deleteSpecialBlock}
        />
      )}

      {cartesianDialog && (
        <CartesianEditor
          key={`${cartesianDialog.mode}-${cartesianDialog.pos ?? 'new'}`}
          open
          mode={cartesianDialog.mode}
          initialData={cartesianDialog.data}
          onClose={() => setCartesianDialog(null)}
          onSave={submitCartesian}
          onDelete={cartesianDialog.mode === 'edit' ? deleteCartesian : undefined}
        />
      )}

      {geometryDialog && (
        <GeometryEditor
          key={`${geometryDialog.mode}-${geometryDialog.pos ?? 'new'}`}
          open
          mode={geometryDialog.mode}
          initialData={geometryDialog.data}
          onClose={() => setGeometryDialog(null)}
          onSave={submitGeometry}
          onDelete={geometryDialog.mode === 'edit' ? deleteGeometry : undefined}
        />
      )}

      <Modal
        title="پیش‌نمایش صفحه"
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        className="max-w-3xl"
        footer={
          <div className="flex w-full justify-end">
            <Button variant="primary" onClick={() => setPreviewOpen(false)}>بازگشت به ویرایش</Button>
          </div>
        }
      >
        <div className="max-h-[70vh] overflow-auto">
          {previewMarkdown.trim() ? <MarkdownRenderer markdown={previewMarkdown} /> : <p className="text-sm text-[var(--text-secondary)]">هنوز چیزی نوشته نشده است.</p>}
        </div>
      </Modal>
    </div>
  )
}

/** The position of the formula with this exact LaTeX, which is the one just inserted. */
function findFormula(editor: Editor, latex: string): number | null {
  let found: number | null = null
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== 'mathInline' && node.type.name !== 'mathBlock') return
    if (String(node.attrs.latex) === latex) found = pos
  })
  return found
}
