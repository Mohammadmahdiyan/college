/**
 * A small, safe expression language for plotted functions.
 *
 * The user types what they would write on paper — `y = 2x + 3`, `x² − 4`, `√x`, `1/x`, `sin(x)` — and this module
 * turns it into a JavaScript closure **without `eval` or `new Function`**. Only numbers, `x`, the constants `pi`/`e`,
 * arithmetic and a fixed list of Math functions are accepted; anything else is a readable Persian error. A malicious
 * expression is therefore only a parse error, never code execution.
 */

export interface CompiledExpression {
  ok: boolean
  source: string
  error: string
  evaluate: (x: number) => number
}

const FUNCTIONS: Record<string, { arity: number; fn: (...args: number[]) => number }> = {
  sin: { arity: 1, fn: Math.sin },
  cos: { arity: 1, fn: Math.cos },
  tan: { arity: 1, fn: Math.tan },
  cot: { arity: 1, fn: (value) => 1 / Math.tan(value) },
  asin: { arity: 1, fn: Math.asin },
  acos: { arity: 1, fn: Math.acos },
  atan: { arity: 1, fn: Math.atan },
  sinh: { arity: 1, fn: Math.sinh },
  cosh: { arity: 1, fn: Math.cosh },
  tanh: { arity: 1, fn: Math.tanh },
  sqrt: { arity: 1, fn: Math.sqrt },
  cbrt: { arity: 1, fn: Math.cbrt },
  abs: { arity: 1, fn: Math.abs },
  exp: { arity: 1, fn: Math.exp },
  ln: { arity: 1, fn: Math.log },
  log: { arity: 1, fn: Math.log10 },
  log10: { arity: 1, fn: Math.log10 },
  log2: { arity: 1, fn: Math.log2 },
  floor: { arity: 1, fn: Math.floor },
  ceil: { arity: 1, fn: Math.ceil },
  round: { arity: 1, fn: Math.round },
  sign: { arity: 1, fn: Math.sign },
  min: { arity: 2, fn: Math.min },
  max: { arity: 2, fn: Math.max },
  pow: { arity: 2, fn: Math.pow },
}

const CONSTANTS: Record<string, number> = { pi: Math.PI, π: Math.PI, e: Math.E }

const SUPERSCRIPTS: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+',
}

export function normalizeExpressionText(input: string): string {
  let text = (input ?? '').replace(/[\u06f0-\u06f9\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) % 0x10))
  text = text
    .replace(/[−–—]/g, '-')
    .replace(/[×·]/g, '*')
    .replace(/[÷∕]/g, '/')
    .replace(/[⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (run) => `^(${Array.from(run, (character) => SUPERSCRIPTS[character] ?? '').join('')})`)
    .replace(/√/g, 'sqrt ')
    .replace(/π/g, 'pi')
    .replace(/\s+/g, ' ')
    .trim()
  // `y = …`, `f(x) = …`, `g(x)=…` — the left-hand side only names the function.
  text = text.replace(/^(?:y|[A-Za-z]\s*\(\s*x\s*\))\s*=\s*/i, '')
  return text.trim()
}

type Token =
  | { kind: 'number'; value: number }
  | { kind: 'ident'; value: string }
  | { kind: 'op'; value: '+' | '-' | '*' | '/' | '^' }
  | { kind: 'lparen' }
  | { kind: 'rparen' }
  | { kind: 'comma' }
  | { kind: 'end' }

class ExpressionError extends Error {}

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let index = 0
  while (index < source.length) {
    const character = source[index]
    if (/\s/.test(character)) {
      index += 1
      continue
    }
    if (/[0-9.]/.test(character)) {
      const match = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i.exec(source.slice(index))
      if (!match) throw new ExpressionError('عدد نامعتبر است.')
      tokens.push({ kind: 'number', value: Number(match[0]) })
      index += match[0].length
      continue
    }
    if (/[A-Za-z_]/.test(character)) {
      const match = /^[A-Za-z_][A-Za-z0-9_]*/.exec(source.slice(index))
      if (!match) throw new ExpressionError('نام نامعتبر است.')
      tokens.push({ kind: 'ident', value: match[0].toLowerCase() })
      index += match[0].length
      continue
    }
    if (character === '+' || character === '-' || character === '*' || character === '/' || character === '^') {
      tokens.push({ kind: 'op', value: character })
      index += 1
      continue
    }
    if (character === '(') {
      tokens.push({ kind: 'lparen' })
      index += 1
      continue
    }
    if (character === ')') {
      tokens.push({ kind: 'rparen' })
      index += 1
      continue
    }
    if (character === ',') {
      tokens.push({ kind: 'comma' })
      index += 1
      continue
    }
    throw new ExpressionError(`نماد «${character}» پشتیبانی نمی‌شود.`)
  }
  tokens.push({ kind: 'end' })
  return tokens
}

type Ast =
  | { type: 'number'; value: number }
  | { type: 'variable' }
  | { type: 'unary'; op: '+' | '-'; value: Ast }
  | { type: 'binary'; op: '+' | '-' | '*' | '/' | '^'; left: Ast; right: Ast }
  | { type: 'call'; name: string; args: Ast[] }

class Parser {
  private index = 0
  private readonly tokens: Token[]

  constructor(tokens: Token[]) {
    this.tokens = tokens
  }

  private peek(): Token {
    return this.tokens[this.index]
  }

  private next(): Token {
    const token = this.tokens[this.index]
    this.index += 1
    return token
  }

  parse(): Ast {
    const expression = this.parseExpression(0)
    if (this.peek().kind !== 'end') throw new ExpressionError('بخش اضافه‌ای در عبارت هست.')
    return expression
  }

  private startsPrimary(token: Token): boolean {
    if (token.kind === 'number' || token.kind === 'ident' || token.kind === 'lparen') return true
    return false
  }

  private parseExpression(minimum: number): Ast {
    let left = this.parseUnary()
    for (;;) {
      const token = this.peek()
      let operator: '+' | '-' | '*' | '/' | '^' | null = null
      let precedence = 0
      let nextMinimum = 0
      if (token.kind === 'op') {
        operator = token.value
        precedence = token.value === '+' || token.value === '-' ? 10 : token.value === '*' || token.value === '/' ? 20 : 30
        nextMinimum = token.value === '^' ? precedence : precedence + 1
      } else if (this.startsPrimary(token)) {
        // Implicit multiplication: 2x, 3(x+1), x(x−1), (x+1)(x−1), sin(x)cos(x).
        operator = '*'
        precedence = 20
        nextMinimum = 21
      }
      if (!operator || precedence < minimum) break
      if (token.kind === 'op') this.next()
      const right = this.parseExpression(nextMinimum)
      left = { type: 'binary', op: operator, left, right }
    }
    return left
  }

  private parseUnary(): Ast {
    const token = this.peek()
    if (token.kind === 'op' && (token.value === '+' || token.value === '-')) {
      this.next()
      return { type: 'unary', op: token.value, value: this.parseUnary() }
    }
    return this.parsePower()
  }

  private parsePower(): Ast {
    const left = this.parsePrimary()
    const token = this.peek()
    if (token.kind === 'op' && token.value === '^') {
      this.next()
      return { type: 'binary', op: '^', left, right: this.parseUnary() }
    }
    return left
  }

  private parsePrimary(): Ast {
    const token = this.next()
    if (token.kind === 'number') return { type: 'number', value: token.value }
    if (token.kind === 'lparen') {
      const value = this.parseExpression(0)
      if (this.next().kind !== 'rparen') throw new ExpressionError('پرانتز بسته نشده است.')
      return value
    }
    if (token.kind === 'ident') {
      if (token.value === 'x') return { type: 'variable' }
      if (Object.hasOwn(CONSTANTS, token.value)) return { type: 'number', value: CONSTANTS[token.value] }
      if (!Object.hasOwn(FUNCTIONS, token.value)) throw new ExpressionError(`تابع یا متغیر «${token.value}» شناخته نمی‌شود.`)
      const definition = FUNCTIONS[token.value]
      const args: Ast[] = []
      if (this.peek().kind === 'lparen') {
        this.next()
        if (this.peek().kind !== 'rparen') {
          args.push(this.parseExpression(0))
          while (this.peek().kind === 'comma') {
            this.next()
            args.push(this.parseExpression(0))
          }
        }
        if (this.next().kind !== 'rparen') throw new ExpressionError('پرانتز بسته نشده است.')
      } else {
        // √x and `sin x` are common on paper: a function may take the next unary expression.
        args.push(this.parseUnary())
      }
      if (args.length !== definition.arity) {
        throw new ExpressionError(`تابع ${token.value} به ${definition.arity} ورودی نیاز دارد.`)
      }
      return { type: 'call', name: token.value, args }
    }
    throw new ExpressionError('عبارت کامل نیست.')
  }
}

function compileAst(ast: Ast): (x: number) => number {
  switch (ast.type) {
    case 'number': {
      const value = ast.value
      return () => value
    }
    case 'variable':
      return (x) => x
    case 'unary': {
      const inner = compileAst(ast.value)
      return ast.op === '-' ? (x) => -inner(x) : inner
    }
    case 'binary': {
      const left = compileAst(ast.left)
      const right = compileAst(ast.right)
      switch (ast.op) {
        case '+': return (x) => left(x) + right(x)
        case '-': return (x) => left(x) - right(x)
        case '*': return (x) => left(x) * right(x)
        case '/': return (x) => left(x) / right(x)
        case '^': return (x) => Math.pow(left(x), right(x))
      }
      break
    }
    case 'call': {
      const definition = FUNCTIONS[ast.name]
      const args = ast.args.map(compileAst)
      if (args.length === 1) {
        const only = args[0]
        return (x) => definition.fn(only(x))
      }
      const first = args[0]
      const second = args[1]
      return (x) => definition.fn(first(x), second(x))
    }
  }
  return () => Number.NaN
}

export function compileExpression(input: string): CompiledExpression {
  const source = normalizeExpressionText(input)
  if (!source) {
    return { ok: false, source, error: 'عبارت را وارد کنید؛ مثلاً y = 2x + 3.', evaluate: () => Number.NaN }
  }
  try {
    const ast = new Parser(tokenize(source)).parse()
    const evaluate = compileAst(ast)
    return { ok: true, source, error: '', evaluate }
  } catch (error) {
    return {
      ok: false,
      source,
      error: error instanceof ExpressionError ? error.message : 'عبارت معتبر نیست.',
      evaluate: () => Number.NaN,
    }
  }
}

export interface SampleSegment {
  points: { x: number; y: number }[]
  /** A gap the renderer must not bridge: division by zero, a root of a negative number, or an asymptote. */
  afterGap: boolean
}

/**
 * Samples a function across the visible x range. Undefined values start a new polyline, and a jump larger than the
 * visible height is treated as an asymptote (1/x, tan), so no false near-vertical line is drawn across a gap.
 */
export function sampleExpression(
  compiled: CompiledExpression,
  view: { xMin: number; xMax: number; yMin: number; yMax: number },
  count = 900,
): { segments: SampleSegment[]; hasGap: boolean } {
  if (!compiled.ok || view.xMax <= view.xMin) return { segments: [], hasGap: false }
  const span = view.xMax - view.xMin
  const ySpan = view.yMax - view.yMin
  const step = span / Math.max(2, count)
  const segments: SampleSegment[] = []
  let current: { x: number; y: number }[] = []
  let previous: { x: number; y: number } | null = null
  let hasGap = false

  const breakSegment = () => {
    if (current.length >= 2) segments.push({ points: current, afterGap: true })
    if (current.length > 0) hasGap = true
    current = []
    previous = null
  }

  for (let index = 0; index <= count; index += 1) {
    const x = view.xMin + step * index
    const y = compiled.evaluate(x)
    if (!Number.isFinite(y)) {
      breakSegment()
      continue
    }
    const point = { x, y }
    if (previous) {
      const jump = Math.abs(y - previous.y)
      // A real asymptote jumps by much more than the whole visible canvas. A steep but continuous curve may exceed
      // the canvas too, so the jump must also be a sign-changing, very large step.
      const nearPole = Math.min(Math.abs(y), Math.abs(previous.y)) > ySpan * 0.4
      if (jump > ySpan * 1.25 && nearPole) {
        breakSegment()
        hasGap = true
      }
    }
    current.push(point)
    previous = point
  }
  if (current.length >= 2) segments.push({ points: current, afterGap: false })
  return { segments, hasGap }
}

/** True when at least one sampled value is inside the visible y range (used for domain hints). */
export function hasVisibleValues(segments: readonly SampleSegment[], view: { yMin: number; yMax: number }): boolean {
  return segments.some((segment) => segment.points.some((point) => point.y >= view.yMin - 1e-9 && point.y <= view.yMax + 1e-9))
}
