import { useMemo } from 'react'
import { clsx } from 'clsx'
import { sanitizeSvg } from '../../lib/svgSanitize.ts'

/**
 * The authored SVG an accordion can carry (written as a fenced code block with the language `svg-title` or
 * `svg-foot` anywhere inside the item). The fence is pulled out of the content by `Pre` and either hoisted
 * next to the chevron (`variant="title"`) or rendered at the very end of the panel (`variant="foot"`).
 * The source passes through the allowlist sanitizer; anything unusable renders nothing.
 */
export function AccordionSvg({ source, variant }: { source: string; variant: 'title' | 'foot' }) {
  const html = useMemo(() => sanitizeSvg(source), [source])
  if (!html) return null
  const className = variant === 'title'
    ? 'accordion-item-icon inline-flex size-5 shrink-0 items-center justify-center [&>svg]:size-full'
    : 'accordion-item-foot my-3 flex w-full justify-center [&>svg]:h-24 [&>svg]:w-auto [&>svg]:max-w-full [&>svg]:object-contain'
  return (
    <span
      aria-hidden="true"
      dir="ltr"
      data-accordion-svg={variant}
      className={clsx(className)}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
