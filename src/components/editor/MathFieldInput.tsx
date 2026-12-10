import { useEffect, useRef, useState } from 'react'
import { MathJax } from 'better-react-mathjax'
import { MATH_SYMBOL_GROUPS } from '../../lib/mathSymbols'
import { controlClassName } from './ui.styles'

interface MathFieldElement extends HTMLElement {
  value: string
  executeCommand: (command: unknown) => boolean
  focus: () => void
}

/** A visual formula editor (MathLive) with a palette of university symbols; its value is LaTeX. */
export function MathFieldInput({ value, onChange, id }: { value: string; onChange: (latex: string) => void; id: string }) {
  const hostRef = useRef<HTMLDivElement>(null)
  const fieldRef = useRef<MathFieldElement | null>(null)
  const onChangeRef = useRef(onChange)
  const [ready, setReady] = useState(false)
  const [group, setGroup] = useState(MATH_SYMBOL_GROUPS[0].id)
  const [showSource, setShowSource] = useState(false)

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  useEffect(() => {
    let cancelled = false
    let field: MathFieldElement | null = null
    void import('mathlive').then(({ MathfieldElement }) => {
      if (cancelled || !hostRef.current) return
      MathfieldElement.fontsDirectory = 'https://cdn.jsdelivr.net/npm/mathlive@0.111.4/fonts'
      MathfieldElement.soundsDirectory = null
      field = new MathfieldElement() as unknown as MathFieldElement
      const mathField = field
      mathField.setAttribute('dir', 'ltr')
      mathField.setAttribute('aria-label', 'فرمول')
      mathField.style.width = '100%'
      mathField.style.minHeight = '3rem'
      mathField.style.fontSize = '1.25rem'
      mathField.style.padding = '0.5rem'
      mathField.style.borderRadius = 'var(--radius-md)'
      mathField.style.border = '1px solid var(--border)'
      mathField.style.background = 'var(--surface)'
      mathField.style.color = 'var(--text)'
      mathField.value = value
      mathField.addEventListener('input', () => onChangeRef.current(mathField.value))
      hostRef.current.replaceChildren(mathField)
      fieldRef.current = mathField
      setReady(true)
    })
    return () => {
      cancelled = true
      field?.remove()
      if (fieldRef.current === field) fieldRef.current = null
    }
    // The field is created once; later value changes come from it or from the palette below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function insert(latex: string) {
    const field = fieldRef.current
    if (field) {
      field.executeCommand(['insert', latex, { focus: true, selectionMode: 'placeholder' }])
      onChange(field.value)
      return
    }
    onChange(`${value}${latex}`)
  }

  function editSource(latex: string) {
    onChange(latex)
    if (fieldRef.current) fieldRef.current.value = latex
  }

  const current = MATH_SYMBOL_GROUPS.find((item) => item.id === group) ?? MATH_SYMBOL_GROUPS[0]

  return (
    <div className="grid gap-3">
      {/* The host div must never have React children: the MathLive field is inserted into it
          imperatively (replaceChildren above), so React removing a child it rendered here
          would throw NotFoundError from removeChild. The loading hint lives outside it. */}
      <div ref={hostRef} id={id} dir="ltr" className="min-h-12" />
      {!ready && <span className="text-sm text-[var(--text-secondary)]">در حال بارگذاری ویرایشگر فرمول…</span>}

      <div className="flex flex-wrap gap-1" role="tablist" aria-label="دسته نمادها">
        {MATH_SYMBOL_GROUPS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={item.id === group}
            onClick={() => setGroup(item.id)}
            className={`rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-medium ${
              item.id === group ? 'bg-[var(--brand)] text-[var(--brand-contrast)]' : 'bg-[var(--surface-alt)] text-[var(--text)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="flex max-h-56 flex-wrap gap-1 overflow-y-auto rounded-[var(--radius-md)] bg-[var(--surface-alt)] p-2" role="tabpanel" dir="ltr">
        {current.symbols.map((symbol) => (
          <button
            key={symbol.latex}
            type="button"
            title={`${symbol.name} — ${symbol.latex}`}
            aria-label={symbol.name}
            onClick={() => insert(symbol.latex)}
            className="grid min-h-10 min-w-10 place-items-center rounded-[var(--radius-sm)] bg-[var(--surface)] px-2 text-sm text-[var(--text)] hover:bg-[var(--surface-strong)]"
          >
            <MathJax inline dynamic>{`\\(${symbol.preview ?? symbol.latex.replace(/#\?|#0/g, '\\square')}\\)`}</MathJax>
          </button>
        ))}
      </div>

      <button type="button" className="justify-self-start text-xs text-[var(--info)] underline" onClick={() => setShowSource((open) => !open)}>
        {showSource ? 'بستن کد LaTeX' : 'نمایش و ویرایش کد LaTeX'}
      </button>
      {showSource && (
        <textarea
          dir="ltr"
          rows={3}
          aria-label="کد LaTeX فرمول"
          value={value}
          onChange={(event) => editSource(event.target.value)}
          className={`${controlClassName} font-mono text-sm`}
        />
      )}
    </div>
  )
}
