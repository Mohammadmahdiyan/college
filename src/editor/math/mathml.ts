/**
 * MathML → LaTeX.
 *
 * ChatGPT, Wikipedia, MathJax and KaTeX all put MathML on the clipboard (usually with a TeX annotation next to it).
 * The annotation is used whenever it exists; otherwise this small converter covers the structures university notes
 * actually use: fractions, roots, scripts, large operators, matrices, accents and fences.
 */

const GREEK: Record<string, string> = {
  'α': '\\alpha', 'β': '\\beta', 'γ': '\\gamma', 'δ': '\\delta', 'ε': '\\varepsilon', 'ϵ': '\\epsilon',
  'ζ': '\\zeta', 'η': '\\eta', 'θ': '\\theta', 'ϑ': '\\vartheta', 'ι': '\\iota', 'κ': '\\kappa',
  'λ': '\\lambda', 'μ': '\\mu', 'ν': '\\nu', 'ξ': '\\xi', 'π': '\\pi', 'ϖ': '\\varpi', 'ρ': '\\rho',
  'ϱ': '\\varrho', 'σ': '\\sigma', 'ς': '\\varsigma', 'τ': '\\tau', 'υ': '\\upsilon', 'φ': '\\varphi',
  'ϕ': '\\phi', 'χ': '\\chi', 'ψ': '\\psi', 'ω': '\\omega',
  'Γ': '\\Gamma', 'Δ': '\\Delta', 'Θ': '\\Theta', 'Λ': '\\Lambda', 'Ξ': '\\Xi', 'Π': '\\Pi',
  'Σ': '\\Sigma', 'Υ': '\\Upsilon', 'Φ': '\\Phi', 'Ψ': '\\Psi', 'Ω': '\\Omega',
}

const SYMBOLS: Record<string, string> = {
  '×': '\\times', '÷': '\\div', '±': '\\pm', '∓': '\\mp', '·': '\\cdot', '⋅': '\\cdot',
  '−': '-', '–': '-', '≤': '\\le', '≥': '\\ge', '≠': '\\ne', '≈': '\\approx', '≡': '\\equiv',
  '∼': '\\sim', '≅': '\\cong', '∝': '\\propto', '∞': '\\infty', '∂': '\\partial', '∇': '\\nabla',
  '∑': '\\sum', '∏': '\\prod', '∫': '\\int', '∬': '\\iint', '∭': '\\iiint', '∮': '\\oint',
  '√': '\\sqrt', '∈': '\\in', '∉': '\\notin', '⊂': '\\subset', '⊃': '\\supset', '⊆': '\\subseteq',
  '⊇': '\\supseteq', '∪': '\\cup', '∩': '\\cap', '∅': '\\emptyset', '∀': '\\forall', '∃': '\\exists',
  '¬': '\\neg', '∧': '\\land', '∨': '\\lor', '→': '\\to', '←': '\\leftarrow', '⇒': '\\Rightarrow',
  '⇐': '\\Leftarrow', '⇔': '\\Leftrightarrow', '↔': '\\leftrightarrow', '↦': '\\mapsto',
  '°': '^{\\circ}', '′': "'", '″': "''", '…': '\\ldots', '⋯': '\\cdots', '⋮': '\\vdots', '⋱': '\\ddots',
  '∗': '*', '⁎': '*', '∘': '\\circ', '⊕': '\\oplus', '⊗': '\\otimes', '⊥': '\\perp', '∥': '\\parallel',
  '∠': '\\angle', '△': '\\triangle', 'ℝ': '\\mathbb{R}', 'ℕ': '\\mathbb{N}', 'ℤ': '\\mathbb{Z}',
  'ℚ': '\\mathbb{Q}', 'ℂ': '\\mathbb{C}', 'ℓ': '\\ell', 'ℏ': '\\hbar', '⟨': '\\langle', '⟩': '\\rangle',
}

const ACCENTS: Record<string, string> = {
  '^': '\\hat', 'ˆ': '\\hat', '~': '\\tilde', '˜': '\\tilde', '¯': '\\bar', '‾': '\\bar',
  '→': '\\vec', '˙': '\\dot', '¨': '\\ddot', '⌒': '\\widehat',
}

/** Reads the TeX annotation MathJax/KaTeX put inside MathML, if there is one. */
export function texAnnotationFromMathMl(element: Element): string | null {
  const annotation = element.querySelector('annotation[encoding="application/x-tex"], annotation[encoding="TeX"]')
  const value = annotation?.textContent?.trim()
  return value ? value : null
}

function literal(value: string): string {
  let result = ''
  for (const character of value) result += GREEK[character] ?? SYMBOLS[character] ?? character
  return result
}

function children(element: Element): string {
  return [...element.children].map(convert).join('')
}

function convert(element: Element): string {
  const tag = element.tagName.toLowerCase().replace(/^.*:/, '')

  switch (tag) {
    case 'math':
    case 'mrow':
    case 'mstyle':
    case 'mpadded':
    case 'mphantom':
    case 'merror':
      return children(element)
    case 'semantics': {
      const annotation = texAnnotationFromMathMl(element)
      if (annotation) return annotation
      const first = element.querySelector(':scope > *:not(annotation)')
      return first ? convert(first) : ''
    }
    case 'annotation':
    case 'annotation-xml':
      return ''
    case 'mi':
    case 'mn':
    case 'mo':
    case 'mtext':
    case 'ms':
      if (tag === 'mtext') return `\\text{${(element.textContent ?? '').trim()}}`
      return literal(element.textContent ?? '')
    case 'mspace': {
      const width = element.getAttribute('width') ?? ''
      if (/^(1|2|3)?em$/.test(width) || width === '') return '\\,'
      return '\\;'
    }
    case 'mfrac': {
      const [numerator, denominator] = [...element.children]
      return `\\frac{${numerator ? convert(numerator) : ''}}{${denominator ? convert(denominator) : ''}}`
    }
    case 'msqrt':
      return `\\sqrt{${children(element)}}`
    case 'mroot': {
      const [radicand, index] = [...element.children]
      return `\\sqrt[${index ? convert(index) : ''}]{${radicand ? convert(radicand) : ''}}`
    }
    case 'msup': {
      const [base, exponent] = [...element.children]
      return `${base ? convert(base) : ''}^{${exponent ? convert(exponent) : ''}}`
    }
    case 'msub': {
      const [base, subscript] = [...element.children]
      return `${base ? convert(base) : ''}_{${subscript ? convert(subscript) : ''}}`
    }
    case 'msubsup': {
      const [base, subscript, exponent] = [...element.children]
      return `${base ? convert(base) : ''}_{${subscript ? convert(subscript) : ''}}^{${exponent ? convert(exponent) : ''}}`
    }
    case 'mover': {
      const [base, over] = [...element.children]
      const overText = (over?.textContent ?? '').trim()
      const accent = ACCENTS[overText]
      if (accent && base) return `${accent}{${convert(base)}}`
      return `\\overset{${over ? convert(over) : ''}}{${base ? convert(base) : ''}}`
    }
    case 'munder': {
      const [base, under] = [...element.children]
      return `\\underset{${under ? convert(under) : ''}}{${base ? convert(base) : ''}}`
    }
    case 'munderover': {
      const [base, under, over] = [...element.children]
      return `${base ? convert(base) : ''}_{${under ? convert(under) : ''}}^{${over ? convert(over) : ''}}`
    }
    case 'mmultiscripts': {
      const parts = [...element.children].map(convert)
      return parts.join('')
    }
    case 'mfenced': {
      const open = element.getAttribute('open') ?? '('
      const close = element.getAttribute('close') ?? ')'
      const separators = element.getAttribute('separators') ?? ','
      const body = [...element.children].map(convert).join(` ${literateSeparator(separators)} `)
      return `\\left${open}${body}\\right${close}`
    }
    case 'menclose': {
      const notation = element.getAttribute('notation') ?? ''
      const body = children(element)
      if (notation.includes('updiagonalstrike')) return `\\cancel{${body}}`
      if (notation.includes('box')) return `\\boxed{${body}}`
      return body
    }
    case 'mtable': {
      const rows = [...element.querySelectorAll(':scope > mtr, :scope > mlabeledtr')].map((row) => {
        const cells = [...row.children].map((cell) => children(cell))
        return cells.join(' & ')
      })
      const parent = element.parentElement
      const before = parent ? [...parent.children] : []
      const index = before.indexOf(element)
      const open = before[index - 1]?.textContent?.trim() ?? ''
      const close = before[index + 1]?.textContent?.trim() ?? ''
      const environment = open === '[' && close === ']' ? 'bmatrix'
        : open === '|' && close === '|' ? 'vmatrix'
          : open === '(' || (open === '{' && close === '') ? 'pmatrix'
            : 'matrix'
      return `\\begin{${environment}} ${rows.join(' \\\\ ')} \\end{${environment}}`
    }
    case 'mtr':
    case 'mtd':
    case 'mlabeledtr':
      return children(element)
    default:
      return children(element) || literal(element.textContent ?? '')
  }
}

function literateSeparator(value: string): string {
  return literal(value).trim() || ','
}

/** Converts a `<math>` element (already parsed in the DOM) to LaTeX. */
export function mathMlElementToLatex(element: Element): string {
  const annotation = texAnnotationFromMathMl(element)
  if (annotation) return annotation
  return convert(element).replace(/\s+/g, ' ').trim()
}

/** Converts MathML source text to LaTeX. Without a DOM (node tests) `DOMParser` is provided by the test environment. */
export function mathMlToLatex(mathml: string): string {
  const parsed = new DOMParser().parseFromString(mathml, 'text/html')
  const math = parsed.querySelector('math')
  if (!math) return ''
  return mathMlElementToLatex(math)
}
