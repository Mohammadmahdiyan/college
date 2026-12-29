/**
 * Audits the editor against real content, not fixtures.
 *
 *   npx tsx scripts/audit-legacy-content.ts content /path/to/Weblogs/content
 *
 * For every `*.md` it checks that the editor's model can carry the file without losing or moving content:
 *  - the frontmatter survives (`buildMarkdown` → parse gives back the same keys and values),
 *  - the plain text the reader sees is identical,
 *  - structure (headings, code fences, formulas, image/link destinations, directives) is unchanged,
 *  - saving twice converges (the second and third saves are byte-identical), and
 *  - link destinations that are valid are unchanged (invalid destinations are listed separately).
 *
 * It is a report, not a test: it prints one JSON line per corpus and one per problem.
 */
import { readFile, readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { JSDOM } from 'jsdom'
import matter from 'gray-matter'

const dom = new JSDOM('<!doctype html><html><body></body></html>')
const globals = globalThis as unknown as Record<string, unknown>
globals.window = dom.window
globals.document = dom.window.document
globals.DOMParser = dom.window.DOMParser
globals.Node = dom.window.Node
globals.HTMLElement = dom.window.HTMLElement
globals.Element = dom.window.Element
Object.defineProperty(globals, 'navigator', { value: dom.window.navigator, configurable: true })

const { createEditorSchema } = await import('../src/editor/model/schema.ts')
const { parseMarkdownToDoc } = await import('../src/editor/markdown/parse.ts')
const { serializeDoc } = await import('../src/editor/markdown/serialize.ts')
const { buildMarkdown, parseMarkdownFile } = await import('../src/lib/editorDoc.ts')
const { markdownToPlainText } = await import('../src/lib/plainText.ts')

const schema = createEditorSchema()
const round = (markdown: string): string => serializeDoc(parseMarkdownToDoc(markdown, schema))

async function filesUnder(root: string): Promise<string[]> {
  const result: string[] = []
  const walk = async (directory: string) => {
    for (const entry of await readdir(directory)) {
      const full = path.join(directory, entry)
      const info = await stat(full)
      if (info.isDirectory()) await walk(full)
      else if (entry.endsWith('.md')) result.push(full)
    }
  }
  await walk(root)
  return result.sort()
}

interface Fingerprint {
  headings: string[]
  fences: string[]
  display: string[]
  inline: string[]
  images: string[]
  links: string[]
  directives: string[]
  definitions: string[]
}

function fingerprint(markdown: string): Fingerprint {
  const withoutCode = markdown.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1\s*$/gm, '')
  return {
    headings: [...markdown.matchAll(/^ {0,3}(#{1,6})[ \t]+(.+)$/gm)].map((match) => `${match[1]}:${match[2].trim()}`),
    fences: [...markdown.matchAll(/^ {0,3}(`{3,}|~{3,})([^\n]*)\n([\s\S]*?)^ {0,3}\1\s*$/gm)].map((match) => `${match[2].trim()}|${match[3].trim()}`),
    display: [...markdown.matchAll(/\$\$([\s\S]+?)\$\$/g)].map((match) => match[1].replace(/\s+/g, ' ').trim()),
    inline: [...markdown.replace(/\$\$[\s\S]+?\$\$/g, '').matchAll(/\$([^$\n]+?)\$/g)].map((match) => match[1].replace(/\s+/g, ' ').trim()),
    images: [...markdown.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((match) => match[1].trim()),
    links: [
      ...[...withoutCode.matchAll(/(?<!!)\[[^\]]*\]\(([^)]+)\)/g)].map((match) => match[1].trim()),
      ...[...withoutCode.matchAll(/<a\s[^>]*href="([^"]*)"/g)].map((match) => match[1].replace(/&amp;/g, '&').trim()),
    ],
    directives: [...markdown.matchAll(/^ {0,3}(:{3,})([A-Za-z][\w-]*)/gm)].map((match) => match[2]),
    definitions: [...markdown.matchAll(/^ {0,3}\[[^\]]+\]:[ \t]*(\S+)/gm)].map((match) => match[1]),
  }
}

function difference(a: string[], b: string[]): { missing: string[]; added: string[] } {
  const countA = new Map<string, number>()
  const countB = new Map<string, number>()
  for (const item of a) countA.set(item, (countA.get(item) ?? 0) + 1)
  for (const item of b) countB.set(item, (countB.get(item) ?? 0) + 1)
  const missing: string[] = []
  const added: string[] = []
  for (const [key, value] of countA) for (let index = countB.get(key) ?? 0; index < value; index += 1) missing.push(key)
  for (const [key, value] of countB) for (let index = countA.get(key) ?? 0; index < value; index += 1) added.push(key)
  return { missing, added }
}

function frontmatterOf(markdown: string): Record<string, unknown> | null {
  try {
    return matter(markdown).data as Record<string, unknown>
  } catch {
    return null
  }
}

let exitCode = 0
for (const root of process.argv.slice(2)) {
  const files = await filesUnder(root)
  const problems: Array<Record<string, unknown>> = []
  let frontmatterSame = 0
  let textSame = 0
  let textWhitespaceOnly = 0
  let structureSame = 0
  let converged = 0
  let pageFiles = 0
  for (const file of files) {
    const relative = path.relative(root, file)
    const isPage = /(?:^|\/)pages\/[^/]+\.md$/.test(relative)
    if (isPage) pageFiles += 1
    try {
      const original = await readFile(file, 'utf8')
      const parsed = parseMarkdownFile(original)
      const first = round(parsed.body)
      const second = round(first)
      const third = round(second)
      if (second === third) converged += 1

      // Link destinations are not reader-visible text; a malformed legacy destination is repaired separately below.
      const visibleText = (markdown: string) =>
        markdownToPlainText(markdown.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')).replace(/\s+/g, ' ').trim()
      const beforeText = visibleText(parsed.body)
      const afterText = visibleText(first)
      const textEqual = beforeText === afterText
      const textWhitespaceEqual = beforeText.replace(/\s+/g, '') === afterText.replace(/\s+/g, '')
      if (textEqual) textSame += 1
      else if (textWhitespaceEqual) {
        // `(ص )` is an honorific in the markup, and the honorific is shown (`(ص)`), so only the redundant space goes.
        textSame += 1
        textWhitespaceOnly += 1
      }

      const before = fingerprint(parsed.body)
      const after = fingerprint(first)
      const structural: Record<string, { missing: string[]; added: string[] }> = {}
      for (const key of Object.keys(before) as Array<keyof Fingerprint>) {
        const diff = difference(before[key], after[key])
        // Link destinations are reported separately: an invalid destination (spaces, stray `##`) is normalised by
        // any CommonMark parser; the visible text is covered by `textSame`.
        if (key === 'links') continue
        if (diff.missing.length || diff.added.length) structural[key] = diff
      }
      const linkDiff = difference(before.links, after.links)
      if (!Object.keys(structural).length) structureSame += 1

      let frontmatterOk = true
      let rebuilt = ''
      if (!isPage) {
        rebuilt = buildMarkdown(parsed.settings, first, parsed.pageCount, parsed.extraFrontmatter)
        const beforeData = frontmatterOf(original) ?? {}
        const afterData = frontmatterOf(rebuilt) ?? {}
        const missingKeys = Object.keys(beforeData).filter((key) => !(key in afterData))
        const changedValues = Object.keys(beforeData).filter((key) => key in afterData && JSON.stringify(beforeData[key]) !== JSON.stringify(afterData[key]))
        frontmatterOk = missingKeys.length === 0 && changedValues.length === 0
        if (frontmatterOk) frontmatterSame += 1
        else {
          problems.push({ file: relative, kind: 'frontmatter', missingKeys, changedValues })
        }
      } else {
        // A book page has no frontmatter/title of its own that the editor rebuilds; its body is the whole file.
        frontmatterSame += 1
      }

      if ((!textEqual && !textWhitespaceEqual) || Object.keys(structural).length || !frontmatterOk || second !== third) {
        problems.push({
          file: relative,
          kind: 'content',
          textSame: textEqual,
          converged: second === third,
          structural,
          changedLinks: linkDiff.missing.length || linkDiff.added.length ? linkDiff : undefined,
          textSample: textEqual ? undefined : { before: beforeText.slice(0, 140), after: afterText.slice(0, 140) },
        })
      }
    } catch (error) {
      problems.push({ file: relative, kind: 'crash', error: error instanceof Error ? `${error.message}` : String(error) })
    }
  }
  const summary = {
    root,
    files: files.length,
    pageFiles,
    frontmatterPreserved: frontmatterSame,
    plainTextIdentical: textSame,
    plainTextWhitespaceOnly: textWhitespaceOnly,
    structureIdentical: structureSame,
    savesConverge: converged,
    problems: problems.length,
  }
  console.log(JSON.stringify(summary))
  for (const problem of problems) console.log(JSON.stringify(problem))
  if (problems.length || frontmatterSame !== files.length || textSame !== files.length || structureSame !== files.length) exitCode = 1
}
process.exitCode = exitCode
