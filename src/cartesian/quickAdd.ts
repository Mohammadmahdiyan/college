/**
 * The «ورود سریع» (quick add) box of the chart editor: type what you mean — `(2, 3)`, `x = 1`, `y = 2`,
 * `y = 2x + 3` — and get the matching element. No `eval`, no `new Function`: functions go through
 * `compileExpression` (the same safe parser used for plotted functions), vertical/horizontal lines are only
 * accepted for constant right-hand sides, and every input is either understood or rejected with a readable error.
 */

import { compileExpression } from './expression'

export type QuickAddResult =
  | { ok: true; kind: 'point'; x: number; y: number }
  | { ok: true; kind: 'vertical-line'; at: number; expression: string }
  | { ok: true; kind: 'horizontal-line'; at: number; expression: string }
  | { ok: true; kind: 'function'; expression: string }
  | { ok: false; error: string }

const NUMBER = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?`
const POINT_PATTERN = new RegExp(String.raw`^\(\s*(${NUMBER})\s*[,،]\s*(${NUMBER})\s*\)$`)
const EQUATION_PATTERN = /^([a-zA-Z](?:\s*\(\s*x\s*\))?|y|x)\s*=\s*(.+)$/i

function normalizeDigits(text: string): string {
  return text
    .replace(/[\u06f0-\u06f9\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) % 0x10))
    .replace(/[−–—]/g, '-')
    .replace(/[×·]/g, '*')
    .replace(/[÷∕]/g, '/')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * True only when the expression provably does not read its variable. `compileAst` propagates NaN, so probing with
 * x = NaN yields a finite number exactly when no subexpression depends on x — a structural test, unlike sampling
 * (which could be fooled by something like sin(x·π) vanishing at 0, 1 and 7). The sampled triple is kept as a
 * belt-and-braces check for numerical noise in the engine's own operations.
 */
function constantValue(source: string): { constant: boolean; value?: number; error?: string } {
  const compiled = compileExpression(source)
  if (!compiled.ok) return { constant: false, error: compiled.error }
  if (!Number.isFinite(compiled.evaluate(Number.NaN))) return { constant: false }
  const samples = [0, 1, 7].map((x) => compiled.evaluate(x))
  const allFinite = samples.every((value) => Number.isFinite(value))
  const equal = samples.every((value) => Math.abs(value - samples[0]) < 1e-9)
  if (allFinite && equal) return { constant: true, value: samples[0] }
  return { constant: false }
}

/**
 * Parses one quick-add entry. Everything the tool does not understand is an error, never a silent no-op and never
 * executed as code.
 */
export function parseQuickInput(raw: string): QuickAddResult {
  const text = normalizeDigits(raw ?? '')
  if (!text) return { ok: false, error: 'عبارت را وارد کنید؛ مثلاً y = 2x + 3 یا (2, 3).' }

  // 1) A literal coordinate pair: (2, 3) or (-3, 4) or (0.5, -2)
  const point = POINT_PATTERN.exec(text)
  if (point) {
    const x = Number(point[1])
    const y = Number(point[2])
    if (Number.isFinite(x) && Number.isFinite(y)) return { ok: true, kind: 'point', x, y }
    return { ok: false, error: 'مختصات نقطه معتبر نیست.' }
  }
  if (text.startsWith('(') && text.endsWith(')')) {
    return { ok: false, error: 'فرمت نقطه درست نیست؛ به این شکل بنویسید: (2, 3).' }
  }

  // 2) An equation: x = …, y = … or f(x) = …
  const equation = EQUATION_PATTERN.exec(text)
  if (equation) {
    const left = equation[1].replace(/\s+/g, '').toLowerCase()
    const right = equation[2].trim()
    if (!right) return { ok: false, error: 'سمت راست معادله خالی است.' }

    if (left === 'x' || left === 'y') {
      const constant = constantValue(right)
      if (constant.error) return { ok: false, error: `سمت راست معتبر نیست: ${constant.error}` }
      if (constant.constant && constant.value !== undefined) {
        if (left === 'x') return { ok: true, kind: 'vertical-line', at: constant.value, expression: `x = ${constant.value}` }
        return { ok: true, kind: 'horizontal-line', at: constant.value, expression: `y = ${constant.value}` }
      }
      if (left === 'x') {
        return { ok: false, error: 'خط عمودی فقط با مقدار ثابت ممکن است؛ مثلاً x = 2.' }
      }
      // y = … with a variable on the right is a plotted function.
      const fn = compileExpression(right)
      if (!fn.ok) return { ok: false, error: fn.error }
      return { ok: true, kind: 'function', expression: fn.source }
    }

    // f(x) = … / g(x) = … behaves like a plain function definition.
    const fn = compileExpression(right)
    if (!fn.ok) return { ok: false, error: fn.error }
    return { ok: true, kind: 'function', expression: fn.source }
  }

  if (text.includes('=')) {
    return { ok: false, error: 'این معادله پشتیبانی نمی‌شود؛ خط عمودی را «x = عدد» و خط افقی را «y = عدد» بنویسید.' }
  }

  // 3) A bare expression such as `x^2` or `sin(x)` is a function of x.
  const fn = compileExpression(text)
  if (!fn.ok) return { ok: false, error: fn.error }
  return { ok: true, kind: 'function', expression: fn.source }
}

/** A stable, readable label for a typed element, e.g. «x = 1» or «y = 2». */
export function quickLineLabel(value: number): string {
  const rounded = Math.round(value * 1e10) / 1e10
  return String(rounded)
}
