// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ReactElement } from 'react'
import { createMarkdownProcessor } from '../../src/lib/markdown.ts'
import { createEditorSchema } from '../../src/editor/model/schema.ts'
import { parseMarkdownToDoc, markdownToDocJson, splitSpecialSegments } from '../../src/editor/markdown/parse.ts'
import { serializeDoc } from '../../src/editor/markdown/serialize.ts'
import type { NodeJson } from '../../src/editor/model/types.ts'

const schema = createEditorSchema()
const round = (markdown: string): string => serializeDoc(parseMarkdownToDoc(markdown, schema))
const blocks = (markdown: string): NodeJson[] => markdownToDocJson(markdown).content

describe('the saved file never contains an editor instruction', () => {
  it('writes a formula without its empty slots and drops a formula that only had slots', () => {
    const withSlot = schema.nodeFromJSON({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'مساحت ' },
            { type: 'mathInline', attrs: { latex: 'x^{#?}' } },
            { type: 'text', text: ' است.' },
          ],
        },
        { type: 'mathBlock', attrs: { latex: '#?^{#?}' } },
      ],
    })
    const markdown = serializeDoc(withSlot)
    expect(markdown).toBe('مساحت $x$ است.')
    expect(markdown).not.toContain('#?')
  })
})

describe('Markdown → document → Markdown', () => {
  it('keeps bold applied to exactly one word', () => {
    const doc = parseMarkdownToDoc('سلام **دنیا** خوبی', schema)
    const paragraph = doc.firstChild
    expect(paragraph?.type.name).toBe('paragraph')
    const marks = new Map<string, string[]>()
    paragraph?.forEach((node) => {
      if (node.isText) marks.set(node.text ?? '', node.marks.map((mark) => mark.type.name))
    })
    expect(marks.get('دنیا')).toEqual(['bold'])
    expect(marks.get('سلام ')).toEqual([])
    expect(round('سلام **دنیا** خوبی')).toBe('سلام **دنیا** خوبی')
  })

  it('keeps italic, strike, code and underline', () => {
    expect(round('**a** *b* ~~c~~ `d` <u>e</u>')).toContain('**a**')
    expect(round('**a** *b* ~~c~~ `d` <u>e</u>')).toContain('<u>e</u>')
  })

  it('keeps headings and paragraphs', () => {
    const result = round('## عنوان دوم\n\nمتن ساده')
    expect(result).toBe('## عنوان دوم\n\nمتن ساده')
  })

  it('keeps ordered and bullet lists', () => {
    expect(round('- یک\n- دو\n- سه')).toBe('- یک\n- دو\n- سه')
    expect(round('1. یک\n2. دو')).toBe('1. یک\n2. دو')
    expect(round('- یک\n  - زیر\n- دو')).toBe('- یک\n  - زیر\n- دو')
  })

  it('keeps quotes, code and dividers', () => {
    expect(round('> نقل قول')).toBe('> نقل قول')
    expect(round('```js\nconst a = 1 < 2\n```')).toBe('```js\nconst a = 1 < 2\n```')
    expect(round('متن\n\n---\n\nادامه')).toBe('متن\n\n---\n\nادامه')
  })

  it('keeps GFM tables and their alignment', () => {
    const table = '| a | b |\n| :--- | ---: |\n| 1 | 2 |'
    expect(round(table)).toBe(table)
  })

  it('keeps inline and display formulas as formulas', () => {
    expect(round('توان $2^{3}$ است.')).toBe('توان $2^{3}$ است.')
    const display = '$$\n\\frac{1}{2}\n$$'
    expect(round(display)).toBe(display)
    expect(round('$$\\frac{1}{2}$$')).toBe(display)
  })

  it('keeps a table cell formula', () => {
    const table = '| x | $x^2$ |\n| --- | --- |\n| 1 | $1$ |'
    expect(round(table)).toBe(table)
  })

  it('keeps mixed Persian and English text with numbers', () => {
    const text = 'قضیهٔ Pythagorean: $a^2+b^2=c^2$ برای هر مثلث قائم‌الزاویه.'
    expect(round(text)).toBe(text)
  })

  it('keeps inline HTML formatting (colour, size, superscript)', () => {
    const input = '<span style="color: #e11d48">قرمز</span> و <sup>۲</sup> و <span style="background-color: #fde68a">زرد</span>'
    expect(round(input)).toBe(input)
  })

  it('keeps images and links', () => {
    expect(round('![توضیح](./a.png)')).toBe('![توضیح](./a.png)')
    expect(round('[متن](https://example.com/a)')).toBe('[متن](https://example.com/a)')
  })

  it('repairs a legacy link whose destination has spaces instead of showing Markdown to the author', () => {
    // A real Weblogs article has `[text](https://…/## a heading)`; that is not Markdown, so without the repair the
    // author saw `[text](` as literal text and a doubled auto-link.
    const input = 'متن [آیا شیعه می‌تواند بگوید ضعیفه ؟](https://example.com/blog/hadis/## مجلسی : صحیح هست) پایان'
    const doc = parseMarkdownToDoc(input, schema)
    expect(doc.textContent).toBe('متن آیا شیعه می‌تواند بگوید ضعیفه ؟ پایان')
    let href = ''
    doc.firstChild?.forEach((node) => {
      for (const mark of node.marks) if (mark.type.name === 'link') href = String(mark.attrs.href)
    })
    expect(href).toBe('https://example.com/blog/hadis/## مجلسی : صحیح هست')
    expect(round(input)).not.toContain('\\[')
    expect(round(input)).toContain('https://example.com/blog/hadis/## مجلسی : صحیح هست')
  })

  it('shows that repaired link as a link on the public page, not as Markdown', async () => {
    const input = 'متن [آیا شیعه](https://example.com/a/## مجلسی : صحیح هست) پایان'
    const processor = createMarkdownProcessor({})
    const file = await processor.process(round(input))
    const html = renderToStaticMarkup(file.result as ReactElement)
    expect(html).toContain('href="https://example.com/a/## مجلسی : صحیح هست"')
    expect(html).toContain('آیا شیعه')
    expect(html).not.toContain('](')
  })

  it('leaves valid links with a title, and code fences, untouched', () => {
    expect(round('[متن](https://example.com/a "عنوان")')).toBe('[متن](https://example.com/a "عنوان")')
    const fenced = '```\n[متن](https://example.com/a b)\n```'
    expect(round(fenced)).toBe(fenced)
  })

  it('escapes Markdown characters in plain text and reads them back', () => {
    const input = 'قیمت \\*ویژه\\* و \\[لینک\\] و # نه عنوان'
    const output = round(input)
    expect(output).toBe(input)
    expect(parseMarkdownToDoc(output, schema).textContent).toBe('قیمت *ویژه* و [لینک] و # نه عنوان')
  })

  it('keeps chat threads, long quotes and text dividers byte for byte', () => {
    const chat = '::chat\nسوال: سلام\nجواب: درود\n::'
    const longQuote = '>> متن طولانی نقل قول\nکه ادامه دارد<<'
    const divider = '--- بخش دوم ---'
    for (const input of [chat, longQuote, divider]) {
      const doc = blocks(input)
      expect(doc[0]?.type).toBe('specialBlock')
      expect(doc[0]?.attrs?.source).toBe(input)
      expect(round(input)).toBe(input)
    }
  })

  it('keeps directives of every kind unchanged', () => {
    const video = '::video{link="./a.mp4"}'
    const accordion = ':::accordion\n:::item{title="یک"}\nمتن\n:::\n:::'
    const gallery = ':::gallery\n![a](./a.png)\n![b](./b.png)\n:::'
    for (const input of [video, accordion, gallery]) {
      expect(round(input)).toBe(input)
    }
  })

  it('keeps spoilers, honorifics, stickers and tooltips as their notation but shows them as rich content', () => {
    const doc = blocks('این ||پنهان|| است و (ص) و {😂} و :tooltip[راهنما]{text="توضیح"}')
    const paragraph = doc[0]
    const types = (paragraph.content ?? []).map((node) => node.type)
    expect(types).toContain('rawInline')
    expect(types).toContain('honorific')
    expect(types).toContain('emoji')
    const spoilerText = (paragraph.content ?? []).find((node) => node.type === 'text' && (node.marks ?? []).some((mark) => mark.type === 'spoiler'))
    expect(spoilerText?.text).toBe('پنهان')
    expect(round('این ||پنهان|| است و (ص) و {😂} و :tooltip[راهنما]{text="توضیح"}')).toBe(
      'این ||پنهان|| است و (ص) و {😂} و :tooltip[راهنما]{text="توضیح"}',
    )
  })

  it('does not turn literal asterisks or dollar amounts into formatting', () => {
    expect(round('۵ دلار و ۱۰۰ دلار')).toBe('۵ دلار و ۱۰۰ دلار')
    expect(round('a * b')).toBe('a \\* b')
    expect(round('a \\* b')).toBe('a \\* b')
  })

  it('falls back to unambiguous HTML when delimiters would be read differently', () => {
    expect(round('**ab** *c*')).toBe('**ab** *c*')
    // A paragraph whose formatting cannot be written with delimiters is written with HTML and still reads back.
    const html = '<strong>ab</strong><em>bc</em>'
    const htmlDoc = parseMarkdownToDoc(html, schema)
    const saved = serializeDoc(htmlDoc)
    expect(serializeDoc(parseMarkdownToDoc(saved, schema))).toBe(saved)
  })

  it('splits special segments without swallowing ordinary Markdown', () => {
    const segments = splitSpecialSegments('سلام\n\n:::accordion\nداخل\n:::\n\nدنیا')
    expect(segments.map((segment) => segment.kind)).toEqual(['markdown', 'special', 'markdown'])
  })

  it('survives being saved and loaded repeatedly', () => {
    const source = [
      '## فصل اول',
      '',
      'متن **پررنگ** با $x^2$ و فرمول جدا:',
      '',
      '$$',
      '\\int_0^1 x\\,dx = \\frac{1}{2}',
      '$$',
      '',
      '- مورد یک',
      '- مورد دو',
      '',
      '| ستون | مقدار |',
      '| --- | --- |',
      '| a | 1 |',
      '',
      ':::accordion',
      ':::item{title="پرسش"}',
      'پاسخ',
      ':::',
      ':::',
    ].join('\n')
    const once = round(source)
    const twice = round(once)
    const thrice = round(twice)
    expect(twice).toBe(once)
    expect(thrice).toBe(once)
    expect(parseMarkdownToDoc(once, schema).textContent).toContain('فصل اول')
  })
})
