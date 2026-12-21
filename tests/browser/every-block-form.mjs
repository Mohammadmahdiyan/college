import { launch, openEditor, record, summary, shot } from './lib.mjs'

/** Every structural block the editor can open must offer a form or a typeset preview, never raw syntax by default. */
const BODY = [
  'متن آغازین برای آزمون.',
  '',
  '::chat{a="پرسشگر" b="پاسخگو"}',
  'a(سؤال)',
  'b(پاسخ)',
  '::',
  '',
  '::::accordion{faq}',
  ':::item{title="پرسش نمونه"}',
  'پاسخ نمونه با فرمول $x^{2}$.',
  ':::',
  '::::',
  '',
  ':::alert{type="info"}',
  'پیام اطلاع‌رسانی.',
  ':::',
  '',
  '::::tabs',
  ':::item{title="زبانهٔ نمونه"}',
  'متن زبانه.',
  ':::',
  '::::',
  '',
  '::::columns',
  ':::item{title="ستون نمونه"}',
  'متن ستون.',
  ':::',
  '::::',
  '',
  '::::steps',
  ':::item{title="گام نمونه"}',
  'متن گام.',
  ':::',
  '::::',
  '',
  ':::figure{src="./sample.png" caption="تصویر با توضیح"}',
  ':::',
  '',
  ':::audio{link="./sample.mp3"}',
  ':::',
  '',
  ':::details{title="بخش بازشدنی"}',
  'متن جزئیات.',
  ':::',
  '',
  ':::gallery',
  '![تصویر نمونه](./sample.png)',
  ':::',
  '',
  ':::video{link="./sample.mp4" title="ویدیوی نمونه"}',
  ':::',
  '',
  ':::embed{src="https://example.com" height="320" title="صفحهٔ نمونه"}',
  ':::',
  '',
  ':::card{title="کارت نمونه" image="./sample.png"}',
  'متن کارت.',
  ':::',
  '',
  ':::note',
  'یادداشت نمونه.',
  ':::',
  '',
  ':::unknown-thing{foo="bar"}',
  'متن بلوک ناشناس.',
  ':::',
  '',
  '<div class="sample">HTML خام نمونه</div>',
  '',
  '--- بخش دوم ---',
  '',
  '>$ نقل‌قول بلند نمونه',
  '',
  '[^1]: پانویس نمونه',
  '',
  '[تعریف]: https://example.com "نمونه"',
].join('\n')

const browser = await launch()
const { page, errors } = await openEditor(browser, { body: BODY })
await page.waitForTimeout(1800)
const blocks = page.locator('.md-special-block')
const total = await blocks.count()
record('the sample blocks are all in the editor', total >= 10, String(total))

let checked = 0
let problems = []
for (let index = 0; index < total; index += 1) {
  const block = blocks.nth(index)
  const kind = (await block.locator('.md-special-kind').innerText().catch(() => '')).trim()
  await block.getByRole('button', { name: 'ویرایش این بلوک' }).click()
  await page.waitForTimeout(400)
  const dialog = page.getByRole('dialog').last()
  const text = await dialog.innerText()
  const visibleTextareas = await dialog.locator('textarea:visible').count()
  const rawSyntax = /:::|::[a-z]|>\$|\[\^\d|\]\(/.test(text)
  if (visibleTextareas > 0 || rawSyntax) problems.push({ kind, visibleTextareas, sample: text.slice(0, 160) })
  if (kind.includes('HTML') || kind.includes('ناشناس') || text.includes('ساختار ویژه')) {
    const toggle = dialog.getByRole('button', { name: /باز کردن/ })
    if (await toggle.count()) {
      await toggle.first().click()
      await page.waitForTimeout(200)
      record(`the source of “${kind}” is opt-in`, (await dialog.locator('textarea:visible').count()) === 1)
    }
  }
  checked += 1
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  if (await dialog.count()) await dialog.getByRole('button', { name: 'انصراف' }).first().click().catch(() => {})
  await page.waitForTimeout(300)
}
// ── a media attribute is a labelled field, not `key=value` text, and changing it reaches the saved source
// The block kind is not in the DOM (the header only says «بلوک ساختاری»), so this check reloads a video-only draft.
await page.evaluate(() => {
  const draft = JSON.parse(localStorage.getItem('md-editor-draft') ?? '{}')
  draft.body = ':::video{link="./sample.mp4" title="ویدیوی نمونه"}\n:::'
  localStorage.setItem('md-editor-draft', JSON.stringify(draft))
})
await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForSelector('.md-special-block', { timeout: 60_000 })
await page.waitForTimeout(800)
await page.getByRole('button', { name: 'ویرایش این بلوک' }).first().click()
await page.waitForTimeout(400)
const videoDialog = page.getByRole('dialog').last()
await videoDialog.getByText('تنظیمات بیشتر این بلوک').click()
await page.waitForTimeout(200)
const videoText = await videoDialog.innerText()
record('a media address is a labelled field', !videoText.includes('link=') && videoText.includes('نشانی فایل یا صفحه'), videoText.slice(0, 160))
const linkInput = videoDialog.locator('input#directive-attribute-link')
record('the video address keeps its current value', (await linkInput.inputValue()) === './sample.mp4', await linkInput.inputValue())
await linkInput.fill('./other.mp4')
await videoDialog.getByRole('button', { name: 'ذخیرهٔ بلوک' }).click()
await page.waitForTimeout(800)
const savedBody = await page.evaluate(() => JSON.parse(localStorage.getItem('md-editor-draft') ?? '{}').body ?? '')
record('the edited address is what the draft saves', savedBody.includes('link="./other.mp4"'), savedBody.slice(savedBody.indexOf(':::video'), savedBody.indexOf(':::video') + 90))

record('every block dialog opens as a form or a preview', checked === total && problems.length === 0, JSON.stringify(problems))
record('no visible source in any block dialog', problems.length === 0, JSON.stringify(problems.slice(0, 2)))
console.log('page errors:', errors.slice(0, 5))
await page.screenshot({ path: shot('every-block-form.png'), fullPage: true })
await browser.close()
const ok = await summary()
process.exit(ok ? 0 : 1)
