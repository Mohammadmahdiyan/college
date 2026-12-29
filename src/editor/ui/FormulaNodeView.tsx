import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { Pencil, Trash2 } from 'lucide-react'
import { clsx } from 'clsx'
import { Formula } from '../../components/math/Formula'
import { MathField } from './MathField.tsx'
import { caretAfter, deleteNodeAt, updateNodeAt } from './transactions.ts'
import { getUIHooks } from './storage.ts'
import { cleanEditableLatex } from '../math/latex.ts'

/**
 * A formula inside the text. It is shown typeset, exactly like on the published page. Double-clicking it (or
 * pressing Enter while it is selected) opens MathLive *in place*: the author edits the mathematics, sees the result
 * immediately and never sees LaTeX. The formula is one atom of the document, so it can be selected, moved, copied
 * and deleted like a word.
 */
function MathNodeView({ node, editor, getPos, selected, deleteNode, display }: NodeViewProps & { display: boolean }) {
  const latex = String(node.attrs.latex ?? '')
  const [editing, setEditing] = useState(false)
  const bodyRef = useRef<HTMLSpanElement | null>(null)
  const commitRef = useRef<(value: string, reason: 'enter' | 'blur') => void>(() => {})

  const positionOf = useCallback((): number | null => {
    const pos = typeof getPos === 'function' ? getPos() : undefined
    return typeof pos === 'number' ? pos : null
  }, [getPos])

  const commit = useCallback((value: string, reason: 'enter' | 'blur') => {
    const pos = positionOf()
    setEditing(false)
    if (pos === null) return
    const current = pos >= 0 ? editor.state.doc.nodeAt(pos) : null
    if (!current) return
    const cleaned = cleanEditableLatex(value)
    if (!cleaned) {
      // The author emptied the formula: it disappears instead of being saved as `$$` with nothing inside.
      deleteNodeAt(editor, pos)
    } else {
      updateNodeAt(editor, pos, { latex: cleaned })
      caretAfter(editor, pos, current.nodeSize)
    }
    // Enter means "I am done with this formula": the caret returns to the text. Clicking away must not steal focus
    // from wherever the author went.
    if (reason === 'enter') editor.commands.focus()
  }, [editor, positionOf])

  useEffect(() => {
    commitRef.current = commit
  }, [commit])

  const startEditing = useCallback(() => setEditing(true), [])

  // While the field is open, a press inside it must reach MathLive (it places the caret from the coordinates) but
  // must not continue to ProseMirror, which would select the atom and close the field. A native bubble listener on
  // the node view stops it after MathLive has handled it; a React handler would run too late, and a capture handler
  // would stop MathLive itself.
  useEffect(() => {
    const element = bodyRef.current
    if (!editing || !element) return
    const stop = (event: Event) => event.stopPropagation()
    const types = ['pointerdown', 'mousedown', 'click'] as const
    for (const type of types) element.addEventListener(type, stop)
    return () => {
      for (const type of types) element.removeEventListener(type, stop)
    }
  }, [editing])
  const latexAt = useCallback(
    (pos: number | null) => (pos !== null && pos >= 0 ? String(editor.state.doc.nodeAt(pos)?.attrs.latex ?? latex) : latex),
    [editor, latex],
  )

  // The toolbar asks a freshly inserted formula to open its field at once (the exponent slot). The request may
  // already have been made before this node view existed, which is why it is consumed once on mount.
  useEffect(() => {
    const hooks = getUIHooks(editor)
    const pos = positionOf()
    if (!hooks || pos === null) return
    const open = { current: false }
    const ask = () => {
      if (open.current) return
      open.current = true
      setEditing(true)
    }
    if (hooks.consumeInlineMathEdit(pos)) ask()
    const unsubscribe = hooks.subscribeInlineMathEdit((target) => {
      if (target === positionOf()) ask()
    })
    return () => {
      open.current = false
      unsubscribe()
    }
  }, [editor, positionOf])

  const openDialog = useCallback(() => {
    const hooks = getUIHooks(editor)
    const pos = positionOf()
    if (!hooks) return
    hooks.openMathDialog({ latex, display, pos: pos ?? undefined })
  }, [display, editor, latex, positionOf])

  const empty = !latex.trim()

  const body = useMemo(() => {
    if (editing) {
      return (
        <MathField
          value={latexAt(positionOf())}
          onCommit={(value, reason) => commitRef.current(value, reason)}
          onCancel={() => setEditing(false)}
          ariaLabel={display ? 'فرمول جدا' : 'فرمول داخل خط'}
          className={display ? 'w-full' : 'min-w-[6rem]'}
        />
      )
    }
    if (empty) {
      return (
        <span className="md-formula-empty" aria-label="فرمول خالی">
          فرمول…
        </span>
      )
    }
    return <Formula latex={latex} display={display} />
  }, [display, editing, empty, latex, latexAt, positionOf])

  return (
    <NodeViewWrapper
      as={display ? 'div' : 'span'}
      className={clsx('md-node-math', display ? 'md-node-math-block' : 'md-node-math-inline', selected && 'is-selected', editing && 'is-editing')}
      contentEditable={false}
      data-latex={latex}
    >
      <span
        ref={bodyRef}
        className="md-node-math-body"
        onDoubleClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          startEditing()
        }}
      >
        {body}
      </span>
      {selected && !editing && (
        <span className="md-node-math-actions" role="toolbar" aria-label="فرمول انتخاب‌شده">
          <button type="button" title="ویرایش فرمول (Enter)" aria-label="ویرایش فرمول" onMouseDown={(event) => event.preventDefault()} onClick={startEditing}>
            <Pencil aria-hidden="true" className="size-3.5" />
          </button>
          <button type="button" title="فرمول‌ساز" aria-label="فرمول‌ساز" onMouseDown={(event) => event.preventDefault()} onClick={openDialog}>
            ƒ
          </button>
          <button
            type="button"
            title="حذف فرمول"
            aria-label="حذف فرمول"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              const pos = positionOf()
              if (pos === null || !deleteNodeAt(editor, pos)) deleteNode()
            }}
          >
            <Trash2 aria-hidden="true" className="size-3.5" />
          </button>
        </span>
      )}
    </NodeViewWrapper>
  )
}

export function MathInlineView(props: NodeViewProps) {
  return <MathNodeView {...props} display={false} />
}

export function MathBlockView(props: NodeViewProps) {
  return <MathNodeView {...props} display />
}
