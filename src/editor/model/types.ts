/** Plain JSON shapes of the editor document (the same shapes ProseMirror/Tiptap accepts). */

export interface MarkJson {
  type: string
  attrs?: Record<string, unknown>
}

export interface NodeJson {
  type: string
  attrs?: Record<string, unknown>
  content?: NodeJson[]
  text?: string
  marks?: MarkJson[]
}

export interface DocJson {
  type: 'doc'
  content: NodeJson[]
}

export const mark = (type: string, attrs?: Record<string, unknown>): MarkJson => (attrs ? { type, attrs } : { type })

/** Adds marks to a node without dropping the ones it already has. */
export function withMarks(node: NodeJson, marks: readonly MarkJson[]): NodeJson {
  if (!marks.length) return node
  const existing = node.marks ?? []
  const merged = [...existing]
  for (const item of marks) {
    if (!merged.some((current) => current.type === item.type && JSON.stringify(current.attrs ?? {}) === JSON.stringify(item.attrs ?? {}))) {
      merged.push(item)
    }
  }
  return { ...node, marks: merged }
}

/** Appends inline nodes, merging neighbouring text that carries exactly the same marks. */
export function appendInline(target: NodeJson[], nodes: readonly NodeJson[]): void {
  for (const node of nodes) {
    const last = target[target.length - 1]
    if (
      node.type === 'text' &&
      last?.type === 'text' &&
      JSON.stringify(last.marks ?? []) === JSON.stringify(node.marks ?? [])
    ) {
      target[target.length - 1] = { ...last, text: `${last.text ?? ''}${node.text ?? ''}` }
    } else if (node.type === 'text' && (node.text ?? '') === '') {
      continue
    } else {
      target.push(node)
    }
  }
}
