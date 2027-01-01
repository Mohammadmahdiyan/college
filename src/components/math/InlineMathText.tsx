import { Fragment, type ReactNode } from 'react'
import { Formula } from './Formula'

/**
 * Renders a plain-text string that may contain inline `$…$` math (quiz `hint`s, number-line `caption`s).
 *
 * These strings come from directive attributes, so they never pass through the Markdown/MDX pipeline that
 * turns `$…$` into `<Formula>`. Rendering them verbatim showed raw LaTeX (`$\frac12$`) to readers, and
 * authors worked around the resulting bidi mess with invisible LRM/RLM marks around every formula.
 * Typesetting the math parts (already direction-isolated by the `.md-formula` CSS) and dropping those
 * workaround marks fixes both the raw source and the ordering.
 */
const INLINE_MATH = /(?<!\\)\$([^$\n]+?)(?<!\\)\$/g
const BIDI_MARKS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g

function stripBidiMarks(text: string): string {
  return text.replace(BIDI_MARKS, '')
}

export function InlineMathText({ text }: { text: string }) {
  const parts: ReactNode[] = []
  let last = 0
  for (const match of text.matchAll(INLINE_MATH)) {
    const start = match.index
    if (start > last) {
      parts.push(<Fragment key={parts.length}>{stripBidiMarks(text.slice(last, start))}</Fragment>)
    }
    parts.push(<Formula key={parts.length} latex={match[1]} />)
    last = start + match[0].length
  }
  if (last < text.length) {
    parts.push(<Fragment key={parts.length}>{stripBidiMarks(text.slice(last))}</Fragment>)
  }
  return <>{parts}</>
}
