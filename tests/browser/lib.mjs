import sparticuz from '@sparticuz/chromium'
import { chromium } from 'playwright'

import { fileURLToPath } from 'node:url'

/** Where a scenario writes its screenshot (next to the scripts, ignored by git). */
export function shot(name) {
  return fileURLToPath(new URL(name, import.meta.url))
}

export const BASE = process.env.APP_URL ?? 'http://localhost:5173/college'
/** The shared libraries of the portable Chromium (see README); empty when the browser runs without them. */
const chromeLibs = process.env.CHROMIUM_LIB_PATH ?? ''

export async function launch() {
  const executablePath = await sparticuz.executablePath()
  const browser = await chromium.launch({
    executablePath,
    args: [...sparticuz.args, '--no-sandbox', '--disable-dev-shm-usage'],
    headless: true,
    env: { ...process.env, ...(chromeLibs ? { LD_LIBRARY_PATH: chromeLibs } : {}) },
  })
  return browser
}

export const DRAFT = {
  step: 3,
  optionalSettingsExpanded: false,
  collection: 'media',
  path: [],
  created: [],
  folder: 'browser-test',
  settings: { title: 'آزمون ویرایشگر', lang: 'fa' },
  body: '',
  pages: [],
  extraFrontmatter: [],
  editingExisting: false,
}

export async function openEditor(browser, { body = '', viewport = { width: 1440, height: 1000 }, hasTouch = false, isMobile = false } = {}) {
  const context = await browser.newContext({ viewport, locale: 'fa-IR', hasTouch, isMobile, ...(hasTouch ? { deviceScaleFactor: 3 } : {}) })
  await context.addInitScript(
    ([draft]) => {
      if (!sessionStorage.getItem('browser-test-seeded')) {
        sessionStorage.setItem('browser-test-seeded', '1')
        localStorage.setItem('md-editor-draft', JSON.stringify(draft))
        localStorage.removeItem('md-editor-autosave') // if present from older runs
      }
    },
    [ { ...DRAFT, body } ],
  )
  const page = await context.newPage()
  const errors = []
  const requests = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('request', (request) => requests.push(request.url()))
  await page.goto(`${BASE}/editor`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.md-editor-prose', { timeout: 60_000 })
  await page.waitForTimeout(500)
  return { context, page, errors, requests }
}

export const results = []
export function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  const mark = ok ? 'PASS' : 'FAIL'
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ''}`)
}

export async function summary() {
  const failed = results.filter((entry) => !entry.ok)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  if (failed.length) {
    console.log('failed:')
    for (const entry of failed) console.log(` - ${entry.name}: ${entry.detail}`)
    process.exitCode = 1
  }
  return failed.length === 0
}
