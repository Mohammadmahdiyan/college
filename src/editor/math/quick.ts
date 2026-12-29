/**
 * The one-click mathematics of the toolbar: the author selects a number (or nothing), presses «توان», and the
 * exponent slot opens above the number. `#?` marks the slot MathLive puts the cursor in; `#0` stands for the
 * selected text.
 */

export interface QuickMathAction {
  id: string
  /** What the button says (Persian). */
  label: string
  /** A short mathematical hint shown in the tooltip. */
  hint: string
  /** LaTeX with `#0` where the selected text goes and `#?` for the slot to fill next. */
  template: string
  /** Placed on its own line (matrices, systems …). */
  display?: boolean
}

export const QUICK_MATH_ACTIONS: readonly QuickMathAction[] = [
  { id: 'power', label: 'توان', hint: 'x²', template: '#0^{#?}' },
  { id: 'index', label: 'اندیس', hint: 'x₂', template: '#0_{#?}' },
  { id: 'power-index', label: 'توان و اندیس', hint: 'x²₃', template: '#0_{#?}^{#?}' },
  { id: 'fraction', label: 'کسر', hint: 'a/b', template: '\\frac{#0}{#?}' },
  { id: 'sqrt', label: 'رادیکال', hint: '√', template: '\\sqrt{#0}' },
  { id: 'nth-root', label: 'ریشهٔ n‌ام', hint: 'ⁿ√', template: '\\sqrt[#?]{#0}' },
  { id: 'abs', label: 'قدر مطلق', hint: '|x|', template: '\\left|#0\\right|' },
  { id: 'parenthesis', label: 'پرانتز', hint: '( )', template: '\\left(#0\\right)' },
  { id: 'integral', label: 'انتگرال', hint: '∫', template: '\\int #0 \\, dx' },
  { id: 'definite-integral', label: 'انتگرال معین', hint: '∫ₐᵇ', template: '\\int_{#?}^{#?} #0 \\, dx' },
  { id: 'sum', label: 'سیگما', hint: 'Σ', template: '\\sum_{#?}^{#?} #0' },
  { id: 'product', label: 'حاصل‌ضرب', hint: 'Π', template: '\\prod_{#?}^{#?} #0' },
  { id: 'limit', label: 'حد', hint: 'lim', template: '\\lim_{#? \\to #?} #0' },
  { id: 'derivative', label: 'مشتق', hint: 'd/dx', template: '\\frac{d#0}{d#?}' },
  { id: 'partial', label: 'مشتق جزئی', hint: '∂', template: '\\frac{\\partial #0}{\\partial #?}' },
  { id: 'log', label: 'لگاریتم', hint: 'log', template: '\\log_{#?}\\left(#0\\right)' },
  { id: 'ln', label: 'لگاریتم طبیعی', hint: 'ln', template: '\\ln\\left(#0\\right)' },
  { id: 'exp', label: 'نمایی', hint: 'eˣ', template: 'e^{#0}' },
  { id: 'sin', label: 'سینوس', hint: 'sin', template: '\\sin\\left(#0\\right)' },
  { id: 'cos', label: 'کسینوس', hint: 'cos', template: '\\cos\\left(#0\\right)' },
  { id: 'tan', label: 'تانژانت', hint: 'tan', template: '\\tan\\left(#0\\right)' },
  { id: 'vector', label: 'بردار', hint: 'v⃗', template: '\\vec{#0}' },
  { id: 'norm', label: 'اندازهٔ بردار', hint: '‖v‖', template: '\\left\\lVert #0 \\right\\rVert' },
  { id: 'scientific', label: 'نماد علمی', hint: '×10ⁿ', template: '#0 \\times 10^{#?}' },
  { id: 'matrix-2', label: 'ماتریس ۲×۲', hint: '[ ]', template: '\\begin{bmatrix} #? & #? \\\\ #? & #? \\end{bmatrix}', display: true },
  { id: 'matrix-3', label: 'ماتریس ۳×۳', hint: '[ ]', template: '\\begin{bmatrix} #? & #? & #? \\\\ #? & #? & #? \\\\ #? & #? & #? \\end{bmatrix}', display: true },
  { id: 'determinant', label: 'دترمینان', hint: '|A|', template: '\\begin{vmatrix} #? & #? \\\\ #? & #? \\end{vmatrix}', display: true },
  { id: 'cases', label: 'دستگاه معادلات', hint: '{', template: '\\begin{cases} #? & #? \\\\ #? & #? \\end{cases}', display: true },
  { id: 'aligned', label: 'چندخطی', hint: '=', template: '\\begin{aligned} #? &= #? \\\\ #? &= #? \\end{aligned}', display: true },
  { id: 'mean', label: 'میانگین', hint: 'x̄', template: '\\bar{#0}' },
  { id: 'expectation', label: 'امید ریاضی', hint: 'E[X]', template: '\\operatorname{E}\\left[#0\\right]' },
  { id: 'variance', label: 'واریانس', hint: 'Var', template: '\\operatorname{Var}\\left(#0\\right)' },
  { id: 'std', label: 'انحراف معیار', hint: 'σ', template: '\\sigma_{#0}' },
  { id: 'probability', label: 'احتمال', hint: 'P(A)', template: 'P\\left(#0\\right)' },
  { id: 'conditional', label: 'احتمال شرطی', hint: 'P(A|B)', template: 'P\\left(#0 \\mid #?\\right)' },
  { id: 'combination', label: 'ترکیب', hint: 'C(n,k)', template: '\\binom{#0}{#?}' },
  { id: 'permutation', label: 'جایگشت', hint: 'P(n,k)', template: '{}_#?P_{#?}' },
  { id: 'union', label: 'اجتماع', hint: '∪', template: '#0 \\cup #?' },
  { id: 'intersection', label: 'اشتراک', hint: '∩', template: '#0 \\cap #?' },
  { id: 'real', label: 'اعداد حقیقی', hint: 'ℝ', template: '#0 \\in \\mathbb{R}' },
  { id: 'logic', label: 'نمادهای منطقی', hint: '⇒', template: '#0 \\Rightarrow #?' },
]

export const QUICK_BUTTONS: readonly string[] = ['power', 'index', 'fraction', 'sqrt', 'abs', 'integral', 'sum', 'limit', 'vector', 'log']

export const PHYSICS_BUTTONS: readonly string[] = ['vector', 'norm', 'scientific', 'derivative', 'integral', 'partial', 'sum', 'log']
export const STATS_BUTTONS: readonly string[] = ['mean', 'expectation', 'variance', 'std', 'probability', 'conditional', 'combination', 'permutation', 'union', 'intersection']

/** The selected text as LaTeX: ordinary Latin/digit maths is used as it is, anything else becomes `\\text{…}`. */
export function selectionToLatex(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return '#0'
  // Latin letters/digits and Persian/Arabic-Indic digits are mathematics; a word is written as `\text{…}`.
  if (/^[A-Za-z0-9\u06F0-\u06F9\u0660-\u0669\s+\-*/=<>.,^_{}()[\]|]+$/.test(trimmed)) return trimmed
  return `\\text{${trimmed.replace(/[{}]/g, '')}}`
}

/** A quick action → LaTeX with the selection in place and the next slot marked. */
export function actionLatex(action: QuickMathAction, selectedText: string): string {
  const own = selectionToLatex(selectedText)
  const hasSelection = own !== '#0'
  // With a selection the selected text takes the base slot; without one every slot is simply an empty box.
  const latex = action.template.replace(/#0/g, hasSelection ? own : '#?')
  return latex.replace(/\s{2,}/g, ' ').trim()
}
