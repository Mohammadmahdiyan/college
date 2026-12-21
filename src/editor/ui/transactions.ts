import type { Editor } from '@tiptap/core'
import { Selection, TextSelection } from '@tiptap/pm/state'
import type { Attrs, Node as PMNode } from '@tiptap/pm/model'

/** A document is `block+`: removing the only block would make it invalid, so an empty paragraph takes its place. */
export function deleteNodeAt(editor: Editor, pos: number): boolean {
  const node = pos >= 0 ? editor.state.doc.nodeAt(pos) : null
  if (!node) return false
  const transaction = editor.state.tr
  const $pos = editor.state.doc.resolve(pos)
  if (node.isBlock && $pos.parent.childCount === 1) {
    transaction.replaceWith(pos, pos + node.nodeSize, editor.schema.nodes.paragraph.create())
  } else {
    transaction.delete(pos, pos + node.nodeSize)
  }
  transaction.setSelection(Selection.near(transaction.doc.resolve(Math.min(pos, transaction.doc.content.size)), 1))
  editor.view.dispatch(transaction)
  return true
}

/** Changes the attributes of the node at `pos` (a formula's LaTeX, a block's source, an image's description). */
export function updateNodeAt(editor: Editor, pos: number, attrs: Attrs): boolean {
  const node: PMNode | null = pos >= 0 ? editor.state.doc.nodeAt(pos) : null
  if (!node) return false
  const transaction = editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs })
  if (!transaction.selection.eq(editor.state.selection)) {
    // Keep the caret where the author left it; only replace the document when the change invalidated it.
    transaction.setSelection(Selection.near(transaction.doc.resolve(Math.min(pos, transaction.doc.content.size)), 1))
  }
  editor.view.dispatch(transaction)
  return true
}

/** Puts the caret right after a node, inside a text block (never at an invalid document boundary). */
export function caretAfter(editor: Editor, pos: number, nodeSize: number): void {
  const transaction = editor.state.tr
  const target = Math.min(pos + nodeSize, transaction.doc.content.size)
  transaction.setSelection(TextSelection.near(transaction.doc.resolve(target), 1))
  editor.view.dispatch(transaction)
}
