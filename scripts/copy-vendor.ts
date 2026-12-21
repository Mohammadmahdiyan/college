/**
 * Copies the two libraries that are too big (or too structured) to import through Vite into `public/vendor`, so the
 * site serves MathJax and the MathLive fonts from its own origin. `npm run content` (and therefore dev and build)
 * runs this; Vite then copies `public/` into the build like any other asset.
 *
 * Only the files a page actually needs are copied: the self-contained `tex-chtml-full.js` (all TeX packages) and the
 * CHTML fonts it references, plus the MathLive fonts of the visual formula field.
 */
import { cp, mkdir, stat } from 'node:fs/promises'
import path from 'node:path'

const root = process.cwd()
const publicRoot = path.join(root, 'public', 'vendor')
const modules = path.join(root, 'node_modules')

async function exists(target: string): Promise<boolean> {
  try {
    return (await stat(target)).isFile()
  } catch {
    return false
  }
}

async function copyFileIfChanged(from: string, to: string): Promise<void> {
  const source = await stat(from).catch(() => null)
  if (!source?.isFile()) {
    console.warn(`⚠ vendor asset missing: ${path.relative(root, from)} (run npm install)`)
    return
  }
  const target = await stat(to).catch(() => null)
  if (target?.isFile() && target.size === source.size && target.mtimeMs >= source.mtimeMs) return
  await mkdir(path.dirname(to), { recursive: true })
  await cp(from, to)
}

async function main(): Promise<void> {
  const mathjaxScript = path.join(modules, 'mathjax', 'es5', 'tex-chtml-full.js')
  if (!(await exists(mathjaxScript))) {
    console.warn('⚠ mathjax package not installed; formulas would fall back to the CDN.')
    return
  }
  await copyFileIfChanged(mathjaxScript, path.join(publicRoot, 'mathjax', 'tex-chtml-full.js'))
  await mkdir(path.join(publicRoot, 'mathjax', 'output', 'chtml', 'fonts'), { recursive: true })
  await cp(
    path.join(modules, 'mathjax', 'es5', 'output', 'chtml', 'fonts', 'woff-v2'),
    path.join(publicRoot, 'mathjax', 'output', 'chtml', 'fonts', 'woff-v2'),
    { recursive: true, force: true },
  )

  const mathliveFonts = path.join(modules, 'mathlive', 'fonts')
  if ((await stat(mathliveFonts).catch(() => null))?.isDirectory()) {
    await mkdir(path.join(publicRoot, 'mathlive'), { recursive: true })
    await cp(mathliveFonts, path.join(publicRoot, 'mathlive', 'fonts'), { recursive: true, force: true })
  }
  console.log('→ self-hosted MathJax and MathLive fonts are in public/vendor')
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
