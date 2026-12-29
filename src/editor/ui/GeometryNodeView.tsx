import { useCallback, useMemo, type MouseEvent as ReactMouseEvent } from 'react'
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { Pencil, Trash2 } from 'lucide-react'
import { clsx } from 'clsx'
import { FigureSvg } from '../../geometry/render'
import { decodeFigureData } from '../../geometry/model'
import { getUIHooks } from './storage.ts'
import { deleteNodeAt } from './transactions.ts'

/**
 * A geometric figure inside the writing surface. The node is a block atom carrying the figure's structured
 * JSON, so the editor renders exactly the SVG the public page renders — never an image, never the payload.
 */
export function GeometryNodeView({ node, editor, getPos, selected, deleteNode }: NodeViewProps) {
  const source = String(node.attrs.data ?? '')
  const data = useMemo(() => decodeFigureData(source), [source])

  const edit = useCallback(() => {
    const pos = typeof getPos === 'function' ? getPos() : undefined
    if (typeof pos !== 'number') return
    getUIHooks(editor)?.openGeometryEditor?.(pos)
  }, [editor, getPos])

  return (
    <NodeViewWrapper
      className={clsx('md-special-block md-geometry-block', selected && 'is-selected')}
      contentEditable={false}
      data-geometry-block="true"
      onDoubleClick={(event: ReactMouseEvent) => {
        event.preventDefault()
        edit()
      }}
    >
      <div className="md-special-head">
        <span className="md-special-kind">شکل هندسی</span>
        <span className="md-special-actions">
          <button type="button" onClick={edit} title="ویرایش شکل" aria-label="ویرایش شکل">
            <Pencil aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const pos = typeof getPos === 'function' ? getPos() : undefined
              if (typeof pos === 'number' && deleteNodeAt(editor, pos)) return
              deleteNode()
            }}
            title="حذف شکل"
            aria-label="حذف شکل"
          >
            <Trash2 aria-hidden="true" className="size-3.5" />
          </button>
        </span>
      </div>
      <div className="md-geometry-preview flex justify-center py-1">
        <FigureSvg data={data} />
      </div>
    </NodeViewWrapper>
  )
}
