/**
 * Escaping for stored Markdown. The author never sees these backslashes (the editor shows formatted text); they are
 * only what keeps a saved file from turning into different formatting when it is read again.
 */

/** Characters that would start Markdown formatting anywhere in a line. */
const INLINE_SPECIAL = /[\\`*_[\]<>~$|&]/g

export function escapeInlineText(value: string): string {
  return value.replace(INLINE_SPECIAL, '\\$&')
}

/** Same, for text inside an HTML tag written by the serializer: entities cannot start Markdown either. */
export function escapeHtmlModeText(value: string): string {
  return escapeInlineText(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

const ENTITY_FOR_START: Record<string, string> = {
  '#': '&#35;',
  '-': '&#45;',
  '+': '&#43;',
  '=': '&#61;',
  ':': '&#58;',
  '>': '&#62;',
  '|': '&#124;',
  '[': '&#91;',
  '*': '&#42;',
  '_': '&#95;',
  '~': '&#126;',
  '`': '&#96;',
  '<': '&#60;',
}

/**
 * A line that begins with `#`, `-`, `1.`, `|`, `>` … would be read as a different block when the file is loaded
 * again. The first character is written as an HTML character reference: it renders as the same character but
 * cannot start a block. Trailing spaces (which would become a hard break) are protected the same way.
 */
export function protectLineStarts(markdown: string): string {
  return markdown
    .split('\n')
    .map((line) => {
      let result = line.replace(/[ \t]+$/, (spaces) => '&#32;'.repeat(spaces.length))
      const leading = /^[ \t]*/.exec(result)?.[0] ?? ''
      const rest = result.slice(leading.length)
      if (!rest) return result
      // Inline HTML the writer itself produced (`<u>`, `<span>`, …) must stay a tag; those tags never start a block.
      if (/^<\/?[A-Za-z][\w-]*[\s/>]/.test(rest) && !/^<(?:div|p|table|section|article|figure|pre|blockquote|ul|ol|details|iframe|video|audio|math)\b/i.test(rest)) {
        return result
      }
      const linkDefinition = /^\[[^\]]+\]:/.test(rest) || /^\[\^/.test(rest)
      if (/^\d+[.)]/.test(rest) || /^[-#+=>:|<]/.test(rest) || linkDefinition) {
        const character = rest[0]
        const entity = ENTITY_FOR_START[character]
        if (entity) result = `${leading}${entity}${rest.slice(1)}`
      }
      // Four spaces at the start make a code block.
      if (/^ {4}/.test(result)) result = `&#32;${result.slice(1)}`
      return result
    })
    .join('\n')
}

/** A Markdown link destination: angle brackets when it contains characters that would end it too early. */
export function markdownUrl(url: string): string {
  const value = url.trim()
  if (!value) return ''
  if (/[\s<>()]/.test(value)) {
    return `<${value.replace(/[<>]/g, (character) => (character === '<' ? '%3C' : '%3E')).replace(/ /g, '%20')}>`
  }
  return value
}

export function markdownTitle(title: string): string {
  if (!title) return ''
  return ` "${title.replace(/(["\\])/g, '\\$1')}"`
}

/** Text of an image description / link label. */
export function escapeLabel(value: string): string {
  return value.replace(/([\\[\]])/g, '\\$1').replace(/\n/g, ' ')
}
