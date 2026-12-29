import { describe, expect, it } from 'vitest'
import {
  buildChat,
  buildDirective,
  buildDivider,
  buildFootnote,
  buildLinkDefinition,
  buildLongQuote,
  parseChat,
  parseDirective,
  parseDivider,
  parseLongQuote,
  parseNamedBlock,
} from '../../src/editor/blocks/syntax'

describe('chat threads', () => {
  it('reads the two sides and their bubbles, including a multiline bubble', () => {
    const source = '::chat{a="علی" b="رضا"}\na(سلام)b(چطوری)a(خوبی تو چطوری)(چخبر)\n::'
    const thread = parseChat(source)
    expect(thread?.names).toEqual({ a: 'علی', b: 'رضا' })
    expect(thread?.messages).toEqual([
      { side: 'a', text: 'سلام' },
      { side: 'b', text: 'چطوری' },
      { side: 'a', text: 'خوبی تو چطوری' },
      { side: 'a', text: 'چخبر' },
    ])
    // Bubbles may be written on one line or one per line; both mean the same thread.
    expect(buildChat(thread!).replace(/\s+/g, '')).toBe(source.replace(/\s+/g, ''))
  })

  it('keeps parentheses inside a bubble and writes the lines back', () => {
    const source = '::chat\na(نیرو (F) برابر است با)b(باشه)'
    const thread = parseChat(`${source}\n::`)
    expect(thread?.messages[0].text).toBe('نیرو (F) برابر است با')
    expect(buildChat(thread!).startsWith('::chat\n')).toBe(true)
    expect(buildChat(thread!).endsWith('\n::')).toBe(true)
  })

  it('does not lose a bubble whose parenthesis was never closed', () => {
    const thread = parseChat('::chat\na(سلام b(حالت\n::')
    expect(thread?.messages.some((message) => message.text.includes('حالت'))).toBe(true)
  })
})

describe('long quotes', () => {
  it('reads and writes the collapsible form, line by line', () => {
    const source = '>$ خط اول\n>$ خط دوم'
    const quote = parseLongQuote(source)
    expect(quote).toEqual({ text: 'خط اول\nخط دوم', form: 'flag' })
    expect(buildLongQuote(quote!)).toBe(source)
  })

  it('reads and writes the paired form', () => {
    const quote = parseLongQuote('>> متن طولانی\nکه ادامه دارد\n<<')
    expect(quote?.text).toBe('متن طولانی\nکه ادامه دارد')
    expect(buildLongQuote(quote!)).toBe('>> متن طولانی\nکه ادامه دارد\n<<')
  })
})

describe('dividers, notes and definitions', () => {
  it('reads the text and the id of a divider', () => {
    const divider = parseDivider('--- بخش دوم ---{id="part-2"}')
    expect(divider).toEqual({ text: 'بخش دوم', id: 'part-2' })
    expect(buildDivider(divider!)).toBe('--- بخش دوم ---{id="part-2"}')
  })

  it('reads a footnote and a link definition', () => {
    expect(parseNamedBlock('[^1]: توضیح پانویس')).toEqual({ kind: 'footnote', label: '1', value: 'توضیح پانویس' })
    expect(buildFootnote({ label: '1', value: 'توضیح پانویس' })).toBe('[^1]: توضیح پانویس')
    expect(parseNamedBlock('[ref]: https://example.com "عنوان"')).toEqual({
      kind: 'definition',
      label: 'ref',
      value: 'https://example.com',
      title: 'عنوان',
    })
    expect(buildLinkDefinition({ label: 'ref', value: 'https://example.com', title: 'عنوان' })).toBe('[ref]: https://example.com "عنوان"')
  })
})

describe('directives', () => {
  it('reads an accordion with its items and writes the same container back', () => {
    const source = '::::accordion{faq}\n:::item{title="پرسش نخست" open}\nپاسخ نمونه.\n:::\n:::item{title="پرسش دوم"}\nپاسخ دوم.\n:::\n::::'
    const block = parseDirective(source)
    expect(block?.name).toBe('accordion')
    expect(block?.attributes).toEqual({ faq: '' })
    expect(block?.items).toEqual([
      { title: 'پرسش نخست', open: true, copy: false, content: 'پاسخ نمونه.' },
      { title: 'پرسش دوم', open: false, copy: false, content: 'پاسخ دوم.' },
    ])
    expect(buildDirective(block!)).toBe(source)
  })

  it('reads and writes an alert with one body', () => {
    const block = parseDirective(':::alert{type="info"}\nپیام اطلاع‌رسانی.\n:::')
    expect(block).toEqual({ name: 'alert', attributes: { type: 'info' }, items: [], content: 'پیام اطلاع‌رسانی.' })
    expect(buildDirective(block!)).toBe(':::alert{type="info"}\nپیام اطلاع‌رسانی.\n:::')
  })

  it('starts a container with four colons, as the site\'s Markdown requires', () => {
    const built = buildDirective({
      name: 'accordion',
      attributes: { single: '' },
      items: [{ title: 'یک', open: false, copy: false, content: 'متن' }],
      content: '',
    })
    expect(built.split('\n')[0]).toBe('::::accordion{single}')
    expect(built.trimEnd().endsWith('::::')).toBe(true)
  })

  it('keeps text that stands before the items instead of dropping it', () => {
    const block = parseDirective('::::columns\nمقدمه\n:::item{title="ستون"}\nمتن\n:::\n::::')
    expect(block?.content).toBe('مقدمه')
    expect(buildDirective(block!)).toContain('مقدمه')
  })
})

describe('splitting a document with several constructs', () => {
  it('does not let an accordion swallow the text, divider and quote after it', async () => {
    const { splitSpecialSegments } = await import('../../src/editor/markdown/parse')
    const source = [
      '::::accordion{faq}',
      ':::item{title="یک"}',
      'متن',
      ':::',
      '::::',
      '',
      '--- بخش دوم ---',
      '',
      '>$ نقل‌قول',
    ].join('\n')
    const segments = splitSpecialSegments(source)
    // Blank lines between constructs are not segments of their own.
    expect(segments.map((segment) => segment.blockKind)).toEqual(['directive', 'divider', 'longquote'])
    expect(segments[0].source).not.toContain('بخش دوم')
    expect(segments[0].source.trimEnd().endsWith('::::')).toBe(true)
  })

  it('keeps a chat thread that stands between two paragraphs on its own', async () => {
    const { splitSpecialSegments } = await import('../../src/editor/markdown/parse')
    const source = 'پیش از گفتگو\n\n::chat\na(سلام)\n::\n\nپس از گفتگو'
    const segments = splitSpecialSegments(source)
    expect(segments.map((segment) => segment.blockKind)).toEqual(['markdown', 'chat', 'markdown'])
    expect(segments[1].source).toBe('::chat\na(سلام)\n::')
  })
})
