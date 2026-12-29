/**
 * Safe processing for authored SVG (accordion title / foot icons).
 *
 * An SVG pasted into the article is XML, not HTML: it is parsed as `image/svg+xml`, walked, and only a small
 * allowlist of tags and attributes survives. Everything else — including `<script>`, `<foreignObject>`,
 * `<image>` and `<use>` with external targets — is dropped with its children. No event handlers
 * (`on*`), no `style` attribute, no external references (`url()` / `href` may only point at a `#fragment`).
 * The result is serialized back with XMLSerializer and is only ever injected as a static fragment.
 *
 * Returns null when the source is not a usable SVG (length cap, DOCTYPE/entity, parse error, wrong root).
 */
export const MAX_SVG_SOURCE_LENGTH = 64 * 1024

const DROP_SUBTREE = new Set([
  'script', 'style', 'foreignobject', 'image', 'use', 'iframe', 'object', 'embed', 'audio', 'video', 'canvas', 'link', 'meta',
])

const ALLOWED_TAGS = new Set([
  'svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon',
  'defs', 'lineargradient', 'radialgradient', 'stop', 'symbol', 'clippath', 'mask',
  'text', 'title', 'desc',
])

/** Compared on the lower-cased attribute name (SVG attribute casing is handled by the HTML/XML parser). */
const ALLOWED_ATTRIBUTES = new Set([
  'viewbox', 'version', 'width', 'height',
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity',
  'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-miterlimit',
  'opacity', 'transform', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry',
  'points', 'd', 'clip-rule', 'maskunits', 'maskcontentunits', 'gradientunits', 'gradienttransform', 'spreadmethod',
  'offset', 'stop-color', 'stop-opacity', 'text-anchor', 'dominant-baseline', 'font-size', 'font-family',
  'font-weight', 'font-style', 'dx', 'dy', 'id', 'role', 'aria-label', 'aria-hidden',
])

/** Attributes whose value may carry a reference; only `#fragment` references are allowed. */
const REFERENCE_ATTRIBUTES = new Set(['href', 'xlink:href'])
/** Presentation attributes that may embed `url(#…)`; the URL must name a fragment. */
const URL_ATTRIBUTES = new Set(['fill', 'stroke', 'clip-path', 'mask', 'filter', 'marker-end', 'marker-start', 'marker-mid'])

const urlReferencesOnly = (value: string) => {
  // Every url(...) occurrence in the value must point at a fragment (#id); anything else vetoes the value.
  const matches = value.match(/url\([^)]*\)/gi)
  if (!matches) return true
  return matches.every((entry) => /^url\(\s*['"]?#[A-Za-z0-9_-]+['"]?\s*\)$/.test(entry))
}

const attributeValueIsSafe = (name: string, value: string): boolean => {
  const trimmed = value.trim()
  // eslint-disable-next-line no-control-regex -- control characters are exactly what we strip from untrusted SVG attribute values
  const lower = trimmed.toLowerCase().replace(/[\u0000-\u0020]/g, '')
  if (/^(?:javascript|data|vbscript):/.test(lower)) return false
  if (REFERENCE_ATTRIBUTES.has(name)) return /^#[A-Za-z0-9_-]+$/.test(trimmed)
  if (URL_ATTRIBUTES.has(name)) return urlReferencesOnly(trimmed)
  return true
}

export function sanitizeSvg(source: string): string | null {
  if (typeof source !== 'string') return null
  const trimmed = source.trim()
  if (!trimmed || trimmed.length > MAX_SVG_SOURCE_LENGTH) return null
  // Entities and doctype subsets can carry entity-expansion tricks; an authored icon never needs them.
  if (/<!DOCTYPE|<!ENTITY/i.test(trimmed)) return null
  if (typeof DOMParser === 'undefined' || typeof XMLSerializer === 'undefined') return null

  let doc: Document
  try {
    doc = new DOMParser().parseFromString(trimmed, 'image/svg+xml')
  } catch {
    return null
  }
  if (doc.querySelector('parsererror')) return null
  const root = doc.documentElement
  if (!root || root.tagName.toLowerCase() !== 'svg') return null

  const walk = (root: Element): void => {
    const stack = [root as Element]
    while (stack.length > 0) {
      const child = stack.pop()!
      const tag = child.tagName.toLowerCase()
      if (!ALLOWED_TAGS.has(tag)) {
        if (DROP_SUBTREE.has(tag)) {
          // Executable or self-loading content is dropped with its subtree.
          child.remove()
          continue
        }
        // Anything else unknown is inert markup; keep what it carries, replace it with its children.
        stack.push(...[...child.children])
        child.replaceWith(...child.childNodes)
        continue
      }
      stack.push(...[...child.children])
      for (const attribute of [...child.attributes]) {
        const name = attribute.name.toLowerCase()
        if (name.startsWith('on')) {
          child.removeAttribute(attribute.name)
          continue
        }
        if (!ALLOWED_ATTRIBUTES.has(name) && !REFERENCE_ATTRIBUTES.has(name)) {
          child.removeAttribute(attribute.name)
          continue
        }
        if (!attributeValueIsSafe(name, attribute.value)) child.removeAttribute(attribute.name)
      }
    }
  }
  walk(root)

  // Nothing usable inside the outer <svg> (e.g. every child was dropped): render nothing at all.
  if (root.children.length === 0 && !(root.textContent ?? '').trim()) return null
  return new XMLSerializer().serializeToString(root)
}
