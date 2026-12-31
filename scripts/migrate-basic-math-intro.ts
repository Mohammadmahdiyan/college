/**
 * One-off migration (2026-12-31): split the giant basicMath/Intro article — one
 * `:::accordion{ai}` holding 23 topic items — into a course hub (`intro/index.md`)
 * plus one independent article per topic (`intro/<slug>/index.md`), and register
 * them in content/media.json. Item bodies are moved verbatim; only the article
 * title line, a back-link, prev/next links and per-topic frontmatter are added.
 *
 * Safety: refuses to run when the target folder already exists, asserts the exact
 * item titles/order, and audits afterwards that every non-blank body line of the
 * original items survives exactly once across the new articles (multiset compare).
 * Run: npx tsx scripts/migrate-basic-math-intro.ts
 */
import { access, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE_DIR = path.join(projectRoot, 'content/sem1/basicMath/Intro')
const TARGET_BASE = path.join(projectRoot, 'content/sem1/basicMath/intro')
const REGISTRY_FILE = path.join(projectRoot, 'content/media.json')
const HUB_SLUG = 'sem1/basicMath/intro'
const HUB_URL = '/media/sem1/basicMath/intro'

interface TopicSpec {
  title: string
  slug: string
  blurb: string
  /** Indices into the original frontmatter tags / suggestions lists. */
  tagIdx: number[]
  suggIdx: number[]
}

const TOPICS: TopicSpec[] = [
  { title: '۶. مفهوم مجهول و متغیر', slug: 'unknown-variable', blurb: 'علامت سؤالِ قیمت سیب یعنی مجهول؛ و حرفی که می‌تواند عددهای مختلفی بگیرد یعنی متغیر.', tagIdx: [3, 4, 40, 41], suggIdx: [0, 1, 2, 3, 4, 5, 6, 7] },
  { title: '۷. محور اعداد', slug: 'number-line', blurb: 'خطِ عددها همچون دماسنج و آسانسور؛ جای عددها روی محور و فاصلهٔ دو عدد.', tagIdx: [5], suggIdx: [8, 9, 10, 11] },
  { title: '۸. مقایسه و مرتب‌سازی اعداد', slug: 'comparing-numbers', blurb: 'بزرگ‌تر و کوچک‌تر یعنی چه روی محور؟ مقایسه و مرتب‌سازی عددها از کوچک به بزرگ.', tagIdx: [6, 7], suggIdx: [12, 13] },
  { title: '۹. اعداد طبیعی', slug: 'natural-numbers', blurb: 'شمردن کتاب‌های قفسه: یک، دو، سه… اعداد طبیعی و قرارداد صفر.', tagIdx: [8], suggIdx: [14, 15] },
  { title: '۱۰. اعداد صحیح', slug: 'integers', blurb: 'عددهایی که با انگشت شمرده نمی‌شوند: زیر صفر، بدهی و قدرمطلق.', tagIdx: [9], suggIdx: [17, 18, 19] },
  { title: '۱۲. ضرب و تقسیم', slug: 'multiplication-division', blurb: '۴ بستهٔ ۶تایی مداد یعنی ضرب؛ تقسیم یعنی قسمت‌کردن به‌طور مساوی.', tagIdx: [10], suggIdx: [20] },
  { title: '۱۳. ترتیب انجام عملیات', slug: 'order-of-operations', blurb: 'چرا در «۳ کتابِ ۴هزارتومانی به‌علاوهٔ ۲هزار» اول ضرب می‌آید و بعد جمع؟ قانون ترتیب عملیات.', tagIdx: [11], suggIdx: [23, 24, 25] },
  { title: '۱۴. پرانتز و عبارت‌های عددی', slug: 'parentheses-expressions', blurb: '«قیمت ۴ بسته که در هر بسته…»؛ پرانتز مشخص می‌کند اولِ کار کدام است، بعد حساب.', tagIdx: [12, 13], suggIdx: [26, 27, 28] },
  { title: '۱۵. بخش‌پذیری', slug: 'divisibility', blurb: '۱۲ شکلات بین ۳ نفر بدون اضافه؛ بخش‌پذیری و قواعد آزمون آن.', tagIdx: [14], suggIdx: [16, 29, 30] },
  { title: '۱۶. مضرب و مقسوم‌علیه', slug: 'multiples-divisors', blurb: 'همهٔ مقسوم‌علیه‌های یک عدد کدام‌اند و چطور پیداشان کنیم؟', tagIdx: [15, 16], suggIdx: [36, 37, 38] },
  { title: '۱۷. اعداد اول و مرکب', slug: 'prime-composite', blurb: 'عددهایی که فقط بر ۱ و خودشان بخش‌پذیرند؛ تشخیص عدد اول و غربال اراتستن.', tagIdx: [17, 18, 19, 31], suggIdx: [31, 32, 41, 42, 43, 44, 45, 46] },
  { title: '۱۸. ب.م.م و ک.م.م', slug: 'gcd-lcm', blurb: 'بزرگ‌ترین مقسوم‌علیه مشترک و کوچک‌ترین مضرب مشترک با تجزیه و الگوریتم اقلیدس.', tagIdx: [20, 21, 22], suggIdx: [33, 34, 35, 39, 40, 47, 48, 49, 50, 51] },
  { title: '۱۹. مفهوم کسر', slug: 'fraction-concept', blurb: 'نیمی از کیکِ واقعی: چرا به کسر نیاز داریم و کسر یعنی چه؟', tagIdx: [23, 39], suggIdx: [53, 57] },
  { title: '۲۰. صورت و مخرج کسر', slug: 'numerator-denominator', blurb: 'صورت یعنی چند قسمت برداشته‌ایم و مخرج یعنی کل چند قسمت شده است.', tagIdx: [24, 28], suggIdx: [54, 59, 60, 62, 63] },
  { title: '۲۱. کسرهای مساوی', slug: 'equivalent-fractions', blurb: 'یک مقدار، نام‌های مختلف: کسرهای مساوی با گسترده‌کردن و ساده‌کردن.', tagIdx: [25, 27, 29], suggIdx: [55, 58, 61, 64, 65, 67, 68] },
  { title: '۲۲. ساده‌کردن کسر', slug: 'simplifying-fractions', blurb: 'از میان همهٔ نام‌های یک کسر، ساده‌ترین شکلش کدام است؟', tagIdx: [26, 30], suggIdx: [52, 56, 66, 69, 70, 71, 72, 73] },
  { title: '۲۳. مقایسه کسرها', slug: 'comparing-fractions', blurb: 'کدام کسر بزرگ‌تر است؟ مقایسه و مرتب‌کردن کسرها روی محور و با اعشار.', tagIdx: [32], suggIdx: [74, 75, 76, 77, 78] },
  { title: '۲۴. جمع و تفریق کسر', slug: 'adding-subtracting-fractions', blurb: 'جمع و تفریق کسرها با مخرج نابرابر، با کمک ک.م.م و کسرهای مساوی.', tagIdx: [33], suggIdx: [79, 80, 81, 82, 83] },
  { title: '۲۵. ضرب و تقسیم کسر', slug: 'multiplying-dividing-fractions', blurb: 'ضرب کسرها یعنی صورت در صورت و مخرج در مخرج؛ تقسیم کسر یعنی ضرب در معکوس.', tagIdx: [34], suggIdx: [21, 84, 85, 86, 87, 88] },
  { title: '۲۶. اعداد اعشاری', slug: 'decimals', blurb: 'نمایش دیگری از همان مقدار کسر: ارزش مکانی رقم‌های اعشاری و گرد کردن.', tagIdx: [35], suggIdx: [89, 90, 91] },
  { title: '۲۷. عملیات اعداد اعشاری', slug: 'decimal-operations', blurb: 'چهار عمل اصلی روی اعشار با ستون‌نویسی و میان‌برهای مطمئن.', tagIdx: [36], suggIdx: [22, 93, 94, 95, 96, 97, 98] },
  { title: '۲۸. تبدیل کسر به اعشار و برعکس', slug: 'fraction-decimal-conversion', blurb: 'پل میان کسرها و اعشار: تبدیل کسر به اعشار و برعکس، اعشار متناهی و دوره‌ای.', tagIdx: [37], suggIdx: [92, 99, 100, 101, 102, 103] },
  { title: '۲۹. نسبت', slug: 'ratio', blurb: 'وقتی دو مقدار را با هم مقایسه می‌کنیم؛ نسبت، تناسب و تقسیم بر اساس نسبت در زندگی واقعی.', tagIdx: [38], suggIdx: [104, 105, 106, 107, 108] },
]

const HUB_TAG_IDX = [0, 1, 2]

const CLUSTERS: { heading: string; topics: number[] }[] = [
  { heading: 'مجهول و اعداد', topics: [0, 1, 2, 3, 4] },
  { heading: 'عملیات، بخش‌پذیری و اعداد اول', topics: [5, 6, 7, 8, 9, 10, 11] },
  { heading: 'کسرها', topics: [12, 13, 14, 15, 16, 17, 18] },
  { heading: 'اعداد اعشاری و نسبت', topics: [19, 20, 21, 22] },
]

function fail(message: string): never {
  console.error(`✗ ${message}`)
  process.exit(1)
}

async function exists(target: string): Promise<boolean> {
  try {
    await access(target)
    return true
  } catch {
    return false
  }
}

function addDays(isoDay: string, days: number): string {
  const date = new Date(`${isoDay}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

const OPEN = /^(\s{0,3})(:{3,})(?=[A-Za-z])/
const CLOSE = /^(\s{0,3})(:{3,})[ \t]*\r?$/
const CODE_FENCE = /^\s{0,3}(`{3,}|~{3,})/
const DIRECTIVE_NAME = /^\s{0,3}:{3,}([A-Za-z][\w-]*)/
const ITEM_TITLE = /title="([^"]*)"/

interface ParsedItem {
  title: string
  body: string
}

function splitItems(lines: string[]): ParsedItem[] {
  const items: ParsedItem[] = []
  const stack: { name: string; open: number }[] = []
  let codeFence: string | null = null
  let accordionOpens = 0
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    const codeMarker = line.match(CODE_FENCE)?.[1]
    if (codeMarker) {
      if (codeFence === null) codeFence = codeMarker
      else if (codeMarker[0] === codeFence[0] && codeMarker.length >= codeFence.length && line.trim() === codeFence) codeFence = null
      continue
    }
    if (codeFence !== null) continue
    if (OPEN.test(line)) {
      const name = DIRECTIVE_NAME.exec(line)?.[1] ?? ''
      if (name === 'accordion' && stack.length === 0) accordionOpens += 1
      if (name === 'item' && stack.length === 1 && stack[0].name === 'accordion') {
        const title = ITEM_TITLE.exec(line)?.[1]
        if (!title) fail(`item without a title at line ${index + 1}`)
        items.push({ title, body: '' })
      }
      stack.push({ name, open: index })
    } else if (CLOSE.test(line)) {
      const container = stack.pop()
      if (!container) fail(`unbalanced fence at line ${index + 1}`)
      if (container.name === 'item' && stack.length === 1 && stack[0].name === 'accordion') {
        const item = items[items.length - 1]
        item.body = lines.slice(container.open + 1, index).join('\n').replace(/^\n+/, '').replace(/\n+$/, '')
      }
    }
  }
  if (stack.length > 0) fail(`unclosed directive(s) at EOF: ${stack.map((c) => c.name).join(', ')}`)
  if (accordionOpens !== 1) fail(`expected exactly one top-level accordion, found ${accordionOpens}`)
  return items
}

function parseFrontmatterLists(markdown: string): { tags: string[]; suggestions: string[] } {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(markdown)
  if (!match) fail('source has no frontmatter block')
  const lines = match[1].split('\n')
  const tagsLine = lines.find((line) => line.startsWith('tags:'))
  if (!tagsLine) fail('source frontmatter has no tags')
  const tags = tagsLine.slice('tags:'.length).trim().replace(/^\[/, '').replace(/\]$/, '').split(',').map((tag) => tag.trim()).filter(Boolean)
  const suggestions: string[] = []
  let inSuggestions = false
  for (const line of lines) {
    if (/^suggestions:/.test(line)) { inSuggestions = true; continue }
    if (inSuggestions && /^ {2}- /.test(line)) suggestions.push(line.slice(4).trim())
    else if (inSuggestions && line.trim()) inSuggestions = false
  }
  return { tags, suggestions }
}

function countOccurrences(text: string, needle: string): number {
  return text.split(needle).length - 1
}

function sortedNonBlankLines(text: string): string[] {
  return text.split('\n').filter((line) => line.trim() !== '').sort()
}

function multisetEquals(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((line, index) => line === right[index])
}

async function main(): Promise<void> {
  if (await exists(TARGET_BASE)) fail(`target already exists: ${TARGET_BASE} (refusing to overwrite)`)
  const sourcePath = path.join(SOURCE_DIR, 'index.md')
  const source = await readFile(sourcePath, 'utf8')
  const { tags, suggestions } = parseFrontmatterLists(source)
  const lines = source.split('\n')
  const items = splitItems(lines)

  if (items.length !== TOPICS.length) fail(`expected ${TOPICS.length} items, parsed ${items.length}`)
  items.forEach((item, index) => {
    if (item.title !== TOPICS[index].title) fail(`item ${index}: title mismatch "${item.title}" vs "${TOPICS[index].title}"`)
    if (!item.body.trim()) fail(`item "${item.title}" has an empty body`)
  })

  // Every original tag/suggestion must be assigned exactly once (hub tags included).
  const allTagIdx = [...HUB_TAG_IDX, ...TOPICS.flatMap((topic) => topic.tagIdx)].sort((a, b) => a - b)
  if (JSON.stringify(allTagIdx) !== JSON.stringify(tags.map((_, index) => index))) fail('tag assignment does not cover the original tags exactly once')
  const allSuggIdx = TOPICS.flatMap((topic) => topic.suggIdx).sort((a, b) => a - b)
  if (JSON.stringify(allSuggIdx) !== JSON.stringify(suggestions.map((_, index) => index))) fail('suggestion assignment does not cover the original suggestions exactly once')

  const pick = (list: string[], indices: number[]) => [...indices].sort((a, b) => a - b).map((index) => list[index])
  const topNav = `[فهرست همهٔ مباحث](${HUB_URL})`
  const bottomNavFor = (index: number): string => {
    const parts: string[] = []
    const prev = TOPICS[index - 1]
    const next = TOPICS[index + 1]
    if (prev) parts.push(`مبحث قبلی: [${prev.title}](${HUB_URL}/${prev.slug})`)
    parts.push(topNav)
    if (next) parts.push(`مبحث بعدی: [${next.title}](${HUB_URL}/${next.slug})`)
    return parts.join(' · ')
  }

  const written: { slug: string; text: string }[] = []
  for (const [index, topic] of TOPICS.entries()) {
    const frontmatter = [
      '---',
      `tags: [${pick(tags, topic.tagIdx).join(', ')}]`,
      'suggestions:',
      ...pick(suggestions, topic.suggIdx).map((suggestion) => `  - ${suggestion}`),
      'ai: true',
      '---',
    ].join('\n')
    const text = `${frontmatter}\n\n# ${topic.title}\n\n${topNav}\n\n${items[index].body}\n\n${bottomNavFor(index)}\n`
    const directory = path.join(TARGET_BASE, topic.slug)
    await mkdir(directory, { recursive: true })
    await writeFile(path.join(directory, 'index.md'), text, 'utf8')
    written.push({ slug: topic.slug, text })
    console.log(`+ intro/${topic.slug}/index.md (${items[index].body.split('\n').length} body lines)`)
  }

  // The hub replaces the old article opening: same H1, now a course home with links.
  const hubTags = pick(tags, HUB_TAG_IDX)
  const clusterSections = CLUSTERS.map((cluster) => {
    const entries = cluster.topics.map((topicIndex) => {
      const topic = TOPICS[topicIndex]
      return `- [${topic.title}](${HUB_URL}/${topic.slug}) — ${topic.blurb}`
    })
    return `### ${cluster.heading}\n\n${entries.join('\n')}`
  }).join('\n\n')
  const hub = [
    '---',
    `tags: [${hubTags.join(', ')}]`,
    'description: "دورهٔ مقدماتی ریاضیات در ۲۳ مبحث: از مفهوم مجهول و متغیر تا نسبت، با مثال، تمرین و آزمون."',
    '---',
    '',
    '# مقدمه‌ای بر ریاضیات',
    '',
    'این صفحه خانهٔ دورهٔ «مقدمه‌ای بر ریاضیات» است؛ مسیر یادگیری ریاضیات پایه (پیش‌نیاز دانشگاهی) در ۲۳ مبحث، از مفهوم مجهول و متغیر تا نسبت. مباحث را به‌ترتیب بخوانید؛ هر مبحث صفحهٔ خودش را دارد و در پایان هرکدام می‌توانید به مبحث قبلی و بعدی برگردید.',
    '',
    '## فهرست مباحث',
    '',
    clusterSections,
    '',
    `[بازگشت به صفحهٔ ریاضیات پایه](/media/sem1/basicMath)`,
    '',
  ].join('\n')
  await writeFile(path.join(TARGET_BASE, 'index.md'), hub, 'utf8')
  console.log('+ intro/index.md (hub)')

  // Audit: every non-blank original body line survives exactly once across the new articles.
  const expected = sortedNonBlankLines(items.map((item) => item.body).join('\n'))
  const addedCounts = new Map<string, number>()
  const countAdded = (line: string) => addedCounts.set(line, (addedCounts.get(line) ?? 0) + 1)
  TOPICS.forEach((topic, index) => {
    countAdded(`# ${topic.title}`)
    countAdded(topNav)
    countAdded(bottomNavFor(index))
  })
  const actual: string[] = []
  for (const file of written) {
    const body = file.text.replace(/^---\n[\s\S]*?\n---\n/, '')
    for (const line of sortedNonBlankLines(body)) {
      const remaining = addedCounts.get(line) ?? 0
      if (remaining > 0) addedCounts.set(line, remaining - 1)
      else actual.push(line)
    }
  }
  actual.sort()
  if (!multisetEquals([...expected].sort(), actual)) fail('AUDIT FAILED: body lines do not match between the original items and the new articles')
  const markers = [':::mcq', ':::quiz', '::numberline', ':::collapse']
  for (const marker of markers) {
    const before = countOccurrences(items.map((item) => item.body).join('\n'), marker)
    const after = written.reduce((sum, file) => sum + countOccurrences(file.text, marker), 0)
    console.log(`  audit ${marker}: before=${before} after=${after}`)
    if (before !== after) fail(`AUDIT FAILED for ${marker}`)
  }
  console.log(`  audit body lines: ${expected.length} preserved exactly once ✓`)

  // Registry: swap the old Intro entry for the hub + topic entries (dates staggered by course order).
  const registry = JSON.parse(await readFile(REGISTRY_FILE, 'utf8')) as Record<string, Record<string, unknown>>
  const nextRegistry: Record<string, Record<string, unknown>> = {}
  for (const [slug, entry] of Object.entries(registry)) {
    if (slug === 'sem1/basicMath/Intro') {
      nextRegistry[HUB_SLUG] = {
        date: '2026-12-21',
        updated: '2026-12-28',
        completed: true,
        published: true,
        name: 'مقدمه‌ای بر ریاضیات',
        route: HUB_URL,
      }
      TOPICS.forEach((topic, index) => {
        const day = addDays('2026-12-21', index + 1)
        nextRegistry[`sem1/basicMath/intro/${topic.slug}`] = {
          date: day,
          updated: day,
          completed: true,
          published: true,
          name: topic.title,
          route: `${HUB_URL}/${topic.slug}`,
        }
      })
      continue
    }
    nextRegistry[slug] = entry
  }
  if (!nextRegistry[HUB_SLUG]) fail('registry does not contain the old Intro entry to replace')
  await writeFile(REGISTRY_FILE, `${JSON.stringify(nextRegistry, null, 2)}\n`, 'utf8')
  console.log('+ content/media.json: Intro entry replaced by hub + 23 topics')

  await rm(SOURCE_DIR, { recursive: true, force: true })
  console.log('− removed content/sem1/basicMath/Intro/ (its content now lives in intro/)')
  console.log('\nMigration written. Next: npm run content, then update redirects/tests and run the gates.')
}

await main()
