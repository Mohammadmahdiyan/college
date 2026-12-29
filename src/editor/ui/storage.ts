import type { Editor } from '@tiptap/core'

/** Requests the node views make to the React shell of the editor (dialogs and in-place formula editing). */
export interface EditorUIHooks {
  /** Opens the small MathLive field inside a formula that was just inserted, with its slot selected. */
  requestInlineMathEdit: (pos: number) => void
  /** A node view asks once, when it mounts, whether it is the formula that should open in edit mode. */
  consumeInlineMathEdit: (pos: number) => boolean
  subscribeInlineMathEdit: (listener: (pos: number) => void) => () => void
  /** The full formula builder (palette, block/inline choice, LaTeX source as an option). */
  openMathDialog: (request: { latex: string; display: boolean; pos?: number }) => void
  openSpecialBlockEditor: (pos: number) => void
  /** Opens the full visual editor of the coordinate plane at `pos`. */
  openCartesianEditor?: (pos: number) => void
  /** Opens the full visual editor of the geometric figure at `pos`. */
  openGeometryEditor?: (pos: number) => void
  /** `./photo.jpg` (a file that travels with the article) → a URL the browser can show. */
  resolveAsset: (src: string) => string
}

interface StorageShape {
  richTextEditorUI?: EditorUIHooks
}

export function setUIHooks(editor: Editor, hooks: EditorUIHooks): void {
  ;(editor.storage as unknown as StorageShape).richTextEditorUI = hooks
}

export function getUIHooks(editor: Editor | null | undefined): EditorUIHooks | undefined {
  if (!editor) return undefined
  return (editor.storage as unknown as StorageShape).richTextEditorUI
}

/** A tiny in-memory bus: the tool that inserts a formula asks its node view to open the visual field. */
export function createInlineMathEditBus(): {
  request: (pos: number) => void
  consume: (pos: number) => boolean
  subscribe: (listener: (pos: number) => void) => () => void
} {
  let pending: number | null = null
  const listeners = new Set<(pos: number) => void>()
  return {
    request(pos) {
      pending = pos
      for (const listener of listeners) listener(pos)
    },
    consume(pos) {
      if (pending === pos) {
        pending = null
        return true
      }
      return false
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
