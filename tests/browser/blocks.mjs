import { launch, openEditor, record, summary, shot } from './lib.mjs'

const BODY = `# کار و انرژی

در فیزیک، **کار** برابر است با نیرو ضربدر جابه‌جایی.

::chat{a="پرسشگر" b="پاسخگو"}
a(چرا آسمان آبی است؟)b(چون نور آبی در جو بیشتر پراکنده می‌شود.)a(یعنی رنگ دیگر کمتر؟)(بله.)
::

::::accordion{faq}
:::item{title="نور چیست؟"}
نور تابش الکترومغناطیسی است.
:::
:::item{title="سرعت نور چقدر است؟" open}
حدود $3\\times10^{8}$ متر بر ثانیه.
:::
::::

--- بخش دوم ---

>$ نقل‌قول بلند برای آزمون خوانایی
`

const browser = await launch()
const { page, errors } = await openEditor(browser, { body: BODY })
await page.waitForTimeout(1500)
const prose = page.locator('.md-editor-prose').first()
const text = await prose.innerText()

record('no chat syntax is visible', !text.includes('::chat') && !text.includes('a(') && !text.includes('b('), JSON.stringify(text.slice(0, 200)))
record('no directive syntax is visible', !text.includes(':::') && !text.includes('item{'), JSON.stringify(text.slice(0, 200)))
record('no quote or divider syntax is visible', !text.includes('>$') && !text.includes('--- بخش'), JSON.stringify(text.slice(0, 200)))
record('the chat is shown as a conversation', text.includes('چرا آسمان آبی است') && text.includes('پرسشگر'), JSON.stringify(text.slice(0, 200)))
record('the accordion shows its questions', text.includes('نور چیست؟') && text.includes('سرعت نور چقدر است؟'))
record('the formula inside an accordion is typeset', (await page.locator('mjx-container').count()) > 0)

// ── the chat editor is a form, not a code window
await page.getByRole('button', { name: 'ویرایش این بلوک' }).first().click()
await page.waitForTimeout(500)
const dialog = page.getByRole('dialog')
record('the chat opens with its own title', (await dialog.innerText()).includes('گفتگوی پرسش و پاسخ'), (await dialog.innerText()).slice(0, 80))
const dialogText = await dialog.innerText()
record('the chat form shows no syntax', !dialogText.includes('::chat') && !dialogText.includes('a('), dialogText.slice(0, 200))
const nameFields = await dialog.locator('input#chat-name-a').count()
record('the two speakers are named in fields', nameFields === 1 && (await dialog.locator('input#chat-name-b').count()) === 1)
await dialog.getByRole('button', { name: /افزودن پیام پاسخگو/ }).click()
await page.waitForTimeout(300)
const editors = dialog.locator('.md-editor-prose')
await editors.last().click()
await page.keyboard.insertText('و این پاسخ تازه است.')
await page.waitForTimeout(400)
await dialog.getByRole('button', { name: /ذخیرهٔ بلوک/ }).first().click()
await page.waitForTimeout(900)
const afterChat = await page.evaluate(() => JSON.parse(localStorage.getItem('md-editor-draft') ?? '{}').body)
record('the new message is written to the chat source', /و این پاسخ تازه است\./.test(afterChat) && afterChat.includes('::chat'), JSON.stringify(afterChat.slice(0, 240)))
record('the chat still shows no syntax after saving', !(await prose.innerText()).includes('::chat'))

// ── the accordion editor is a list of items
await page.getByRole('button', { name: 'ویرایش این بلوک' }).nth(1).click()
await page.waitForTimeout(500)
const accordion = page.getByRole('dialog')
record('the accordion dialog is titled in Persian', (await accordion.innerText()).startsWith('آکاردئون'), (await accordion.innerText()).slice(0, 40))
const accordionText = await accordion.innerText()
record('the accordion editor names itself in Persian and lists its items', accordionText.includes('آکاردئون') && accordionText.includes('موردها') && (await accordion.locator('input[aria-label^="عنوان مورد"]').count()) === 2, accordionText.slice(0, 160))
record('the accordion form shows no syntax', !/:::|item\{|accordion/.test(accordionText), accordionText.slice(0, 160))
const title = accordion.locator('input[aria-label="عنوان مورد 1"]')
await title.fill('نور چیست؟ (ویرایش‌شده)')
await accordion.getByRole('button', { name: /ذخیرهٔ بلوک/ }).last().click()
await page.waitForTimeout(900)
record('the edited title reaches both source and preview', (await prose.innerText()).includes('ویرایش‌شده'), (await prose.innerText()).slice(0, 160))

// ── the math builder offers no LaTeX source field
await page.getByRole('button', { name: /^فرمول‌ساز/ }).click()
await page.waitForSelector('#math-dialog-field math-field')
await page.waitForTimeout(300)
record('the formula builder has no LaTeX text box', (await page.locator('textarea').count()) === 0, String(await page.locator('textarea').count()))
await page.keyboard.press('Escape')
await page.waitForTimeout(300)
await page.getByRole('button', { name: /انصراف|بستن/ }).last().click().catch(() => {})

record('the toolbar has no Markdown entry', (await page.getByRole('button', { name: /Markdown/ }).count()) === 0)

console.log('page errors:', errors.filter((line) => !line.includes("hasn't mounted")).slice(0, 6))
await page.screenshot({ path: shot('blocks.png'), fullPage: true })
await browser.close()
const ok = await summary()
process.exit(ok ? 0 : 1)
