import { useCallback, useMemo, type MouseEvent as ReactMouseEvent } from 'react'
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { Pencil, Trash2 } from 'lucide-react'
import { clsx } from 'clsx'
import { CartesianChart } from '../../cartesian/CartesianChart'
import { decodeChartData } from '../../cartesian/model'
import { getUIHooks } from './storage.ts'
import { deleteNodeAt } from './transactions.ts'

/**
 * A coordinate plane inside the writing surface. The node is a block atom carrying the chart's structured JSON, so
 * the editor renders exactly the SVG the public page renders and never exposes the payload to the author.
 */
export function CartesianNodeView({ node, editor, getPos, selected, deleteNode }: NodeViewProps) {
  const source = String(node.attrs.data ?? '')
  const data = useMemo(() => decodeChartData(source), [source])

  const edit = useCallback(() => {
    const pos = typeof getPos === 'function' ? getPos() : undefined
    if (typeof pos !== 'number') return
    getUIHooks(editor)?.openCartesianEditor?.(pos)
  }, [editor, getPos])

  return (
    <NodeViewWrapper
      className={clsx('md-special-block md-cartesian-block', selected && 'is-selected')}
      contentEditable={false}
      data-cartesian-block="true"
      onDoubleClick={(event: ReactMouseEvent) => {
        event.preventDefault()
        edit()
      }}
    >
      <div className="md-special-head">
        <span className="md-special-kind">دستگاه مختصات</span>
        <span className="md-special-actions">
          <button type="button" onClick={edit} title="ویرایش نمودار" aria-label="ویرایش نمودار">
            <Pencil aria-hidden="true" className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const pos = typeof getPos === 'function' ? getPos() : undefined
              if (typeof pos === 'number' && deleteNodeAt(editor, pos)) return
              deleteNode()
            }}
            title="حذف نمودار"
            aria-label="حذف نمودار"
          >
            <Trash2 aria-hidden="true" className="size-3.5" />
          </button>
        </span>
      </div>
      <div className="md-cartesian-preview">
        <CartesianChart data={data} editable={false} label="دستگاه مختصات در حال ویرایش" />
      </div>
    </NodeViewWrapper>
  )
}
