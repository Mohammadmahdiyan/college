const EDGE_OP_GLYPHS: Record<string, string> = {
  '\\times': '×',
  '\\div': '÷',
  '\\leq': '≤',
  '\\geq': '≥',
  '\\Longrightarrow': '⟹',
  '\\Rightarrow': '⇒',
  '-': '−',
}
const LEADING_EDGE_OP = /^\\(times|div|leq|geq|Longrightarrow|Rightarrow)(?![A-Za-z])|^[=<>×÷≤≥⟹⇒]/
const TRAILING_EDGE_OP = /(?:\\(times|div|leq|geq|Longrightarrow|Rightarrow)(?![A-Za-z])|[=<>×÷≤≥⟹⇒+\-−])$/

/**
 * Splits binary operators sitting on the edge of an inline formula fragment.
 *
 * An isolated LTR formula run inside an RTL paragraph is read as one unit, so a
 * trailing/leading operator that really belongs to the surrounding sentence
 * (e.g. `$x=$ قیمت...` or `عدد $=6$`) lands on the wrong side of its operand.
 * Rendering such edge operators as plain paragraph text lets the bidi algorithm
 * place them between the formula and the neighbouring Persian word.
 * Complete formulas, standalone operators and signed expressions (`-5`,
 * `-(-8)=+8`, `-(3+5)`) are left untouched: a leading sign belongs to its
 * operand inside the isolated run, which already renders in correct order.
 */
export function splitEdgeOperators(latex: string): { lead: string; core: string; trail: string } {
  let core = latex.trim()
  let lead = ''
  let trail = ''
  const leadMatch = core.match(LEADING_EDGE_OP)
  if (leadMatch && core.length > leadMatch[0].length) {
    lead = EDGE_OP_GLYPHS[leadMatch[0]] ?? leadMatch[0]
    core = core.slice(leadMatch[0].length).trimStart()
  }
  const trailMatch = core.match(TRAILING_EDGE_OP)
  if (trailMatch && core.length > trailMatch[0].length) {
    const before = core.slice(0, core.length - trailMatch[0].length).trimEnd()
    if (before && !/[=<>×÷≤≥⟹⇒+\-−(]$/.test(before)) {
      trail = EDGE_OP_GLYPHS[trailMatch[0]] ?? trailMatch[0]
      core = before
    }
  }
  return { lead, core, trail }
}
