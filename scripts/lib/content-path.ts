import { readdir } from 'node:fs/promises'
import path from 'node:path'

/** Folders directly inside content/ that are not semesters (site data, books, stories). */
export const RESERVED_CONTENT_FOLDERS = new Set(['folder-pages', 'books', 'media', 'story'])

function isSkippedChild(root: string, directory: string, name: string): boolean {
  if (name === 'story' || name.startsWith('.')) return true
  return directory === root && path.basename(root) === 'content' && RESERVED_CONTENT_FOLDERS.has(name)
}

export function articlePathSlug(root: string, directory: string): string {
  return path.relative(root, directory).split(path.sep).join('/')
}

export function englishFolderName(slug: string): string {
  return slug
    .split('/')
    .at(-1)!
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(' ')
}

export async function discoverContentDirectories(root: string): Promise<string[]> {
  const found: string[] = []
  async function walk(directory: string): Promise<void> {
    const entries = await readdir(directory, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return []
      throw error
    })
    if (directory !== root) found.push(directory)
    // An article folder may hold nested articles (e.g. a course hub with one folder per topic):
    // keep descending so they are registered too. A book's `pages/` folder is the one exception —
    // its numbered files are pages of the article, never folders of their own.
    const isArticleFolder = entries.some((entry) => entry.isFile() && entry.name === 'index.md')
    for (const entry of entries
      .filter((item) => item.isDirectory() && !isSkippedChild(root, directory, item.name))
      .filter((item) => !(isArticleFolder && item.name === 'pages'))
      .sort((a, b) => a.name.localeCompare(b.name))) {
      await walk(path.join(directory, entry.name))
    }
  }
  await walk(root)
  return found
}

export async function discoverArticleDirectories(root: string): Promise<string[]> {
  const found: string[] = []
  async function walk(directory: string): Promise<void> {
    const entries = await readdir(directory, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return []
      throw error
    })
    const relative = articlePathSlug(root, directory)
    if (relative.split('/').includes('story')) return
    const isArticleFolder = entries.some((entry) => entry.isFile() && entry.name === 'index.md')
    if (isArticleFolder) found.push(directory)
    // Nested articles below an article folder are articles in their own right (a course hub folder
    // holding one folder per topic). The exception is a book's `pages/` folder: numbered page files
    // belong to the enclosing book and must never surface as articles.
    for (const entry of entries
      .filter((item) => item.isDirectory() && !isSkippedChild(root, directory, item.name))
      .filter((item) => !(isArticleFolder && item.name === 'pages'))
      .sort((a, b) => a.name.localeCompare(b.name))) {
      await walk(path.join(directory, entry.name))
    }
  }
  await walk(root)
  return found
}
