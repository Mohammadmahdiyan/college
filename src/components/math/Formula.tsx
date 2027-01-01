import { useContext, useEffect, useRef } from 'react'
import { MathJax, MathJaxBaseContext } from 'better-react-mathjax'
import { clsx } from 'clsx'
import { splitEdgeOperators } from './edgeOperators'

/**
 * The one formula renderer of the project.
 *
 * The editor and the public pages both use this component with the same MathJax configuration
 * (`src/lib/mathJaxConfig.ts`), so a formula looks exactly the same while writing, in the editor's preview and on the
 * published page — same fonts, same spacing, same line breaking.
 *
 * Formulas inside the editor are node views: React renders them in their own root, outside the app's providers. When
 * there is no `MathJaxContext` above the component, the formula is typeset with the MathJax that the page already
 * loaded (`window.MathJax`) instead of throwing, so the two paths look the same.
 *
 * The LaTeX is kept on the element as `data-latex`, so a formula copied from the editor and pasted back is still a
 * formula (see `src/editor/markdown/html.ts`).
 */
export function Formula({
  latex,
  display = false,
  className,
}: {
  latex: string
  display?: boolean
  className?: string
}) {
  const context = useContext(MathJaxBaseContext)
  const parts = display ? { lead: '', core: latex, trail: '' } : splitEdgeOperators(latex)
  const source = display ? `\\[${latex}\\]` : `\\(${parts.core}\\)`
  return (
    <>
      {parts.lead ? <span className="md-formula-edge-op">{` ${parts.lead} `}</span> : null}
      <span
        className={clsx('md-formula', display ? 'md-formula-display' : 'md-formula-inline', className)}
        dir="ltr"
        data-latex={latex}
        data-math={display ? 'block' : 'inline'}
      >
        {context ? (
          <MathJax inline={!display} dynamic hideUntilTypeset="first">
            {source}
          </MathJax>
        ) : (
          <TypesetWithPageMathJax source={source} display={display} />
        )}
      </span>
      {parts.trail ? <span className="md-formula-edge-op">{` ${parts.trail} `}</span> : null}
    </>
  )
}

interface PageMathJax {
  typesetPromise?: (elements?: HTMLElement[]) => Promise<unknown>
  typeset?: (elements?: HTMLElement[]) => void
}

/**
 * Typesetting for formula elements that live outside the app's React tree (editor node views). The page has one
 * MathJax instance (`MathProvider` in `main.tsx`); this asks it to typeset just this element.
 */
function TypesetWithPageMathJax({ source, display }: { source: string; display: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    let cancelled = false
    let timer: number | undefined

    const typeset = (): boolean => {
      const mathJax = (window as unknown as { MathJax?: PageMathJax }).MathJax
      if (!mathJax) return false
      try {
        if (mathJax.typesetPromise) {
          void mathJax.typesetPromise([element]).catch(() => {})
        } else if (mathJax.typeset) {
          mathJax.typeset([element])
        } else {
          return false
        }
      } catch {
        return false
      }
      return true
    }

    // MathJax is loaded once for the whole page and may still be on its way when the first formula appears.
    if (!typeset() && typeof window !== 'undefined') {
      timer = window.setInterval(() => {
        if (cancelled) return
        if (typeset() && timer !== undefined) window.clearInterval(timer)
      }, 250)
    }

    return () => {
      cancelled = true
      if (timer !== undefined) window.clearInterval(timer)
    }
  }, [source])

  return (
    <span ref={ref} className={clsx('md-formula-raw', display && 'md-formula-raw-display')}>
      {source}
    </span>
  )
}
