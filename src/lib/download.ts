/**
 * Download helpers for images and galleries.
 *
 * Names are sanitised for the local file system and for zip entries. Fetching is a plain CORS fetch with
 * credentials omitted: same-origin content always works; cross-origin hosts must send
 * `Access-Control-Allow-Origin`, otherwise the browser refuses to hand over the bytes (and we surface a
 * clear error instead of guessing). Nothing here is specific to thumbnails — every action saves the
 * original file the article points at.
 */
import { createZip } from './zip.ts'

/** Caps so a malicious or broken page cannot wedge the tab with an endless download. */
export const MAX_ENTRY_BYTES = 64 * 1024 * 1024 // 64 MB per image
export const MAX_TOTAL_BYTES = 256 * 1024 * 1024 // 256 MB per gallery

// eslint-disable-next-line no-control-regex -- stripping ASCII control characters is the point
const ILLEGAL_NAME_CHARACTERS = /[\\/:*?"<>|\u0000-\u001f\u007f]/g

/** Strips characters file systems do not accept, trims trailing dots/spaces and caps the length (keeping the extension). */
export function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(ILLEGAL_NAME_CHARACTERS, '_')
    .replace(/\s+/g, ' ')
    .trim()
    // Windows forbids leading/trailing dots and trailing spaces.
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '')
  if (cleaned.length <= 120) return cleaned
  const dot = cleaned.lastIndexOf('.')
  const extension = dot > 0 ? cleaned.slice(dot).slice(0, 12) : ''
  const stem = cleaned.slice(0, Math.max(1, 120 - extension.length)).replace(/[._\s]+$/, '')
  return `${stem}${extension}`
}

/** True when the name carries at least one letter or digit (Persian included); pure punctuation is unusable. */
const hasWordCharacter = (value: string): boolean => /[\p{L}\p{N}]/u.test(value)

/** Percent-decoded, sanitised basename of a URL (`./a/b%201.jpg?x=1` → `b 1.jpg`); `fallback` when there is none. */
export function fileNameFromUrl(url: string, fallback = 'image'): string {
  // Backslashes are path separators on Windows and a common traversal trick; treat them as such.
  const normalized = url.split(/[?#]/, 1)[0].replace(/\\/g, '/')
  let path: string
  try {
    path = new URL(normalized).pathname
  } catch {
    try {
      path = new URL(normalized, 'https://placeholder.invalid').pathname
    } catch {
      path = normalized
    }
  }
  let segment = path.split('/').filter(Boolean).pop() ?? ''
  try {
    segment = decodeURIComponent(segment)
  } catch {
    // Not a valid percent sequence — there is no usable name.
    segment = ''
  }
  const clean = sanitizeFileName(segment)
  return clean && hasWordCharacter(clean) ? clean : fallback
}

/** Makes every name unique (case-insensitively): `a.jpg`, `a-2.jpg`, `a-3.jpg`, … */
export function uniqueFileNames(names: readonly string[]): string[] {
  const used = new Map<string, number>()
  return names.map((name) => {
    const key = name.toLowerCase()
    const seen = used.get(key) ?? 0
    used.set(key, seen + 1)
    if (seen === 0) return name
    const dot = name.lastIndexOf('.')
    const stem = dot > 0 ? name.slice(0, dot) : name
    const extension = dot > 0 ? name.slice(dot) : ''
    return `${stem}-${seen + 1}${extension}`
  })
}

/** `<base>.zip`, sanitised; falls back to `gallery.zip` for an unusable base. */
export function zipNameFor(base: string): string {
  const clean = sanitizeFileName(base).replace(/\.zip$/i, '')
  return `${clean && hasWordCharacter(clean) ? clean : 'gallery'}.zip`
}

/** Last meaningful path segment of the current page (e.g. the article slug); '' when it cannot be known. */
export function currentSlug(): string {
  try {
    if (typeof window === 'undefined' || !window.location?.pathname) return ''
    return sanitizeFileName(decodeURIComponent(window.location.pathname.split('/').filter(Boolean).pop() ?? ''))
  } catch {
    return ''
  }
}

async function fetchAsBlob(url: string): Promise<Blob> {
  let response: Response
  try {
    response = await fetch(url, { credentials: 'omit' })
  } catch (error) {
    // CORS failure, DNS, offline, …
    const reason = error instanceof Error && error.message ? error.message : 'خطای شبکه'
    throw new Error(`بارگیری تصویر انجام نشد (${reason}).`, { cause: error })
  }
  if (!response.ok) throw new Error(`بارگیری تصویر انجام نشد (HTTP ${response.status}).`)
  return response.blob()
}

/** Saves a blob as a local file. The object URL is revoked afterwards; the download attribute is honoured same-origin. */
export function triggerDownload(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = fileName
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  // Keep the URL alive long enough for the browser to start the download.
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000)
}

/** Downloads one image (original quality, original file name). Throws an Error with a user-facing message on failure. */
export async function downloadSingleImage(url: string, fallbackName = 'image'): Promise<string> {
  const blob = await fetchAsBlob(url)
  if (blob.size > MAX_ENTRY_BYTES) throw new Error('حجم این تصویر بیش از حد مجاز است؛ دانلود انجام نشد.')
  const fileName = fileNameFromUrl(url, fallbackName)
  triggerDownload(blob, fileName)
  return fileName
}

export interface GalleryZipResult {
  blob: Blob
  fileName: string
  /** How many images were stored in the zip. */
  count: number
  totalBytes: number
}

/**
 * Builds a zip of the given images (fetching them one at a time to stay gentle on the server and on the tab).
 * `onProgress` is called after every image; it also stops a double-click race by being the caller's busy state.
 * Throws an Error with a user-facing message naming the failing file when something goes wrong — no partial zip is produced.
 */
export async function buildImagesZip(
  images: readonly { url: string }[],
  baseName: string,
  onProgress?: (done: number, total: number) => void,
): Promise<GalleryZipResult> {
  if (images.length === 0) throw new Error('هیچ تصویری در این گالری نیست.')

  const names = uniqueFileNames(images.map((image, index) => fileNameFromUrl(image.url, `image-${index + 1}`)))
  const entries: { path: string; data: Uint8Array }[] = []
  let totalBytes = 0

  for (let index = 0; index < images.length; index += 1) {
    let blob: Blob
    try {
      blob = await fetchAsBlob(images[index].url)
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      throw new Error(`دانلود «${names[index]}» کامل نشد: ${reason}`, { cause: error })
    }
    if (blob.size > MAX_ENTRY_BYTES) {
      throw new Error(`«${names[index]}» بیش از حد مجاز است؛ ساخت ZIP انجام نشد.`)
    }
    totalBytes += blob.size
    if (totalBytes > MAX_TOTAL_BYTES) {
      throw new Error('حجم مجموع تصاویر این گالری بیش از حد مجاز است؛ ZIP ساخته نشد.')
    }
    entries.push({ path: names[index], data: new Uint8Array(await blob.arrayBuffer()) })
    onProgress?.(index + 1, images.length)
  }

  const zip = createZip(entries, new Date())
  const blob = new Blob([zip.buffer as ArrayBuffer], { type: 'application/zip' })
  return { blob, fileName: zipNameFor(baseName), count: entries.length, totalBytes }
}
