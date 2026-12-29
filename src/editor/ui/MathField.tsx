import { useEffect, useRef, useState } from 'react'
import { mathLiveFontsDirectory } from '../../lib/mathAssets'
import { AlertTriangle } from 'lucide-react'

interface MathfieldLike extends HTMLElement {
  value: string
  position: number
  focus: () => void
  executeCommand: (command: unknown) => boolean
}

let fontsConfigured = false

/**
 * The visual formula input (MathLive).
 *
 * The author never types LaTeX: the field shows the formula as mathematics, with the virtual keyboard, fraction
 * slots, exponents and matrices. `#?` is MathLive's placeholder for "the cursor goes here next".
 */
export function MathField({
  value,
  onChange,
  onCommit,
  onCancel,
  ariaLabel = 'فرمول',
  autoFocus = true,
  className,
}: {
  value: string
  onChange?: (latex: string) => void
  onCommit?: (latex: string, reason: 'enter' | 'blur') => void
  onCancel?: () => void
  ariaLabel?: string
  autoFocus?: boolean
  className?: string
}) {
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  const handlers = useRef({ onChange, onCommit, onCancel })
  const finished = useRef(false)

  useEffect(() => {
    handlers.current = { onChange, onCommit, onCancel }
  }, [onChange, onCommit, onCancel])

  useEffect(() => {
    let cancelled = false
    let field: MathfieldLike | null = null
    const openedAt = Date.now()
    let changed = false
    finished.current = false

    void import('mathlive').then(({ MathfieldElement }) => {
      if (cancelled || !host.current) return
      if (!fontsConfigured) {
        MathfieldElement.fontsDirectory = mathLiveFontsDirectory
        MathfieldElement.soundsDirectory = null
        fontsConfigured = true
      }
      field = new MathfieldElement() as unknown as MathfieldLike
      const mathfield = field
      mathfield.setAttribute('dir', 'ltr')
      mathfield.setAttribute('aria-label', ariaLabel)
      mathfield.setAttribute('class', 'md-mathfield')
      mathfield.addEventListener('input', () => {
        changed = true
        handlers.current.onChange?.(mathfield.value)
      })
      mathfield.addEventListener('keydown', (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          if (finished.current) return
          finished.current = true
          handlers.current.onCancel?.()
          return
        }
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault()
          event.stopPropagation()
          if (finished.current) return
          finished.current = true
          handlers.current.onCommit?.(mathfield.value, 'enter')
        }
      })
      // MathLive focuses and blurs its own inner span while it places the caret, so a `blur` event alone does not mean
      // the author left the formula. A press inside the field starts an interaction; a blur that immediately follows
      // it, or a blur after which the field still holds the focus, is not a reason to close and save.
      let pointerDownAt = 0
      mathfield.addEventListener('pointerdown', () => {
        pointerDownAt = Date.now()
      }, true)
      mathfield.addEventListener('blur', () => {
        if (finished.current) return
        window.setTimeout(() => {
          if (finished.current) return
          const active = document.activeElement
          if (active === mathfield || mathfield.contains(active) || Date.now() - pointerDownAt < 350) return
          // Clicking the formula and typing into it happens after the editor gives the field the focus; a blur in the
          // first moments is the click itself, not the author leaving the formula.
          if (Date.now() - openedAt < 400 && !changed) {
            finished.current = true
            handlers.current.onCancel?.()
            return
          }
          finished.current = true
          handlers.current.onCommit?.(mathfield.value, 'blur')
        }, 0)
      })
      host.current.replaceChildren(mathfield)
      // Fill the field through MathLive's own paste path (it must already be in the page): it leaves the selection on
      // the first `#?` slot, so the next keystroke fills the exponent instead of landing after it.
      if (value) {
        try {
          mathfield.executeCommand(['insert', value, { selectionMode: 'placeholder' }])
        } catch {
          mathfield.value = value
        }
      }
      if (autoFocus) {
        mathfield.focus()
        // A value without a slot (an existing formula) opens with the caret at its end; a value with `#?` already
        // selected that slot above.
        if (!value.includes('#?')) {
          try {
            mathfield.executeCommand(['moveToMathfieldEnd'])
          } catch {
            // An older MathLive build may not know the command; the field is still usable.
          }
        }
      }
    }).catch(() => setFailed(true))

    return () => {
      cancelled = true
      field?.remove()
    }
    // The field is created once per editing session; its value is managed by MathLive afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className={className} dir="ltr" onKeyDown={(event) => event.stopPropagation()}>
      <div ref={host} className="min-h-11" />
      {failed && (
        <p role="alert" className="m-0 mt-1 flex items-center gap-1 text-xs text-[var(--danger)]">
          <AlertTriangle aria-hidden="true" className="size-3.5" />
          ویرایشگر بصری فرمول بارگذاری نشد؛ اتصال اینترنت را بررسی کنید.
        </p>
      )}
    </div>
  )
}
