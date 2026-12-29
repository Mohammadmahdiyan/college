import { MathJaxContext } from 'better-react-mathjax'
import { mathJaxConfig, mathJaxSrc } from '../../lib/mathJaxConfig'
import type { ReactNode } from 'react'
import { Formula } from '../math/Formula'

export function MathProvider({ children }: { children: ReactNode }) {
  return (
    <MathJaxContext version={3} config={mathJaxConfig} src={mathJaxSrc}>
      {children}
    </MathJaxContext>
  )
}

/**
 * One `$…$` (inline) or `$$…$$` (block) formula from the Markdown. Formulas are always left-to-right.
 * The same `Formula` component renders them in the editor, so both look identical.
 */
export function MathBlock({ display, tex = '' }: { display?: string; tex?: string }) {
  if (display === 'block') {
    return (
      <div dir="ltr" className="md-math-block my-5 overflow-x-auto py-1 text-center">
        <Formula latex={tex} display />
      </div>
    )
  }
  return <Formula latex={tex} className="md-math-inline" />
}
