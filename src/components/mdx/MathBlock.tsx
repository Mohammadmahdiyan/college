import { MathJax, MathJaxContext } from 'better-react-mathjax'
import { mathJaxConfig, mathJaxSrc } from '../../lib/mathJaxConfig'
import type { ReactNode } from 'react'

export function MathProvider({ children }: { children: ReactNode }) {
  return (
    <MathJaxContext version={3} config={mathJaxConfig} src={mathJaxSrc}>
      {children}
    </MathJaxContext>
  )
}

/** One `$…$` (inline) or `$$…$$` (block) formula from the Markdown. Formulas are always left-to-right. */
export function MathBlock({ display, tex = '' }: { display?: string; tex?: string }) {
  if (display === 'block') {
    return (
      <div dir="ltr" className="md-math-block my-5 overflow-x-auto py-1 text-center">
        <MathJax hideUntilTypeset="first">{`\\[${tex}\\]`}</MathJax>
      </div>
    )
  }
  return (
    <MathJax inline dir="ltr" hideUntilTypeset="first" className="md-math-inline">
      {`\\(${tex}\\)`}
    </MathJax>
  )
}
