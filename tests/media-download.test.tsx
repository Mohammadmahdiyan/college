// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MarkdownRenderer } from '../src/components/MarkdownRenderer.tsx'
import { LightboxProvider } from '../src/components/Lightbox.tsx'

// jsdom's Blob does not implement Blob#arrayBuffer; polyfill it via FileReader (jsdom implements it).
if (typeof Blob !== 'undefined' && typeof (Blob.prototype as { arrayBuffer?: unknown }).arrayBuffer !== 'function') {
  Object.assign(Blob.prototype, {
    arrayBuffer(this: Blob): Promise<ArrayBuffer> {
      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as ArrayBuffer)
        reader.onerror = () => reject(reader.error ?? new Error('reading the blob failed'))
        reader.readAsArrayBuffer(this)
      })
    },
  })
}

vi.mock('react-toastify', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}))
import { toast } from 'react-toastify'

/** A tiny, deterministic "image" (PNG magic bytes followed by fill). */
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const imageBlob = (size = 64) => new Blob([new Uint8Array([...PNG_MAGIC, ...new Uint8Array(size)])], { type: 'image/png' })

const galleryMarkdown = [
  ':::gallery',
  '![image-one](./pic-one.jpg)',
  '![image-two](./pic-two.jpg)',
  ':::',
].join('\n')

let container: HTMLDivElement | null = null
let root: Root | null = null
let clickSpy: ReturnType<typeof vi.spyOn> | null = null
let createObjectURL: ReturnType<typeof vi.fn>
let revokeObjectURL: ReturnType<typeof vi.fn>
let fetchMock: ReturnType<typeof vi.fn>
let createdObjects: Blob[]

function pngBlobFor(url: string) {
  return imageBlob(url.includes('big') ? 512 : 64)
}

async function mount(markdown: string): Promise<HTMLDivElement> {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => {
    root?.render(createElement(LightboxProvider, null, createElement(MemoryRouter, null, createElement(MarkdownRenderer, { markdown }))))
    await new Promise((resolve) => window.setTimeout(resolve, 50))
  })
  return container as HTMLDivElement
}

async function click(element: Element): Promise<void> {
  await act(async () => {
    ;(element as HTMLElement).click()
    await new Promise((resolve) => window.setTimeout(resolve, 80))
  })
}

const findButton = (scope: ParentNode, label: string) =>
  [...scope.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
    (button.textContent ?? '').includes(label) || (button.getAttribute('aria-label') ?? '').includes(label),
  )

function bytesInclude(haystack: Uint8Array, needle: string): boolean {
  const wanted = new TextEncoder().encode(needle)
  outer: for (let index = 0; index + wanted.length <= haystack.length; index += 1) {
    for (let offset = 0; offset < wanted.length; offset += 1) {
      if (haystack[index + offset] !== wanted[offset]) continue outer
    }
    return true
  }
  return false
}

beforeEach(() => {
  vi.clearAllMocks()
  createdObjects = []
  clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  createObjectURL = vi.fn((blob: Blob) => {
    createdObjects.push(blob)
    return 'blob:mock-gallery'
  })
  revokeObjectURL = vi.fn()
  Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true, writable: true })
  Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true, writable: true })
  fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    return {
      ok: true,
      status: 200,
      blob: async () => pngBlobFor(url),
    } as unknown as Response
  })
  vi.stubGlobal('fetch', fetchMock)
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

afterEach(async () => {
  if (root) await act(async () => root?.unmount())
  container?.remove()
  container = null
  root = null
  clickSpy?.mockRestore()
  clickSpy = null
  vi.unstubAllGlobals()
  window.history.pushState({}, '', '/')
})

describe('«دانلود گالری» — the per-gallery zip download', () => {
  it('renders the button whenever the gallery contains at least one image', async () => {
    const gallery = await mount(galleryMarkdown)
    expect(findButton(gallery, 'دانلود گالری')).toBeTruthy()

    const single = await mount(':::gallery\n![only](./only.jpg)\n:::')
    expect(findButton(single, 'دانلود گالری')).toBeTruthy()
  })

  it('downloads THIS gallery as one zip with the image names inside', async () => {
    const view = await mount(galleryMarkdown)
    const button = findButton(view, 'دانلود گالری')!
    await click(button)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls.map((call) => String(call[0]))).toEqual(['./pic-one.jpg', './pic-two.jpg'])
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(clickSpy).toHaveBeenCalledTimes(1)

    const blob = createdObjects[0]
    expect(blob.type).toBe('application/zip')
    const bytes = new Uint8Array(await blob.arrayBuffer())
    expect(bytesInclude(bytes, 'pic-one.jpg')).toBe(true)
    expect(bytesInclude(bytes, 'pic-two.jpg')).toBe(true)
    // End of central directory record: every zip a reader must carry it.
    expect(bytes[bytes.length - 22]).toBe(0x50) // 'P'
    expect(bytes[bytes.length - 21]).toBe(0x4b) // 'K'
    expect(vi.mocked(toast.success)).toHaveBeenCalledTimes(1)
  })

  it('names the zip after the page slug', async () => {
    window.history.pushState({}, '', '/college/media/my-gallery-page/')
    const view = await mount(galleryMarkdown)
    const button = findButton(view, 'دانلود گالری')!
    await click(button)
    expect(clickSpy).toHaveBeenCalled()
    const anchor = clickSpy!.mock.instances[0] as unknown as HTMLAnchorElement
    expect(anchor.download).toBe('my-gallery-page-gallery.zip')
  })

  it('falls back to «gallery.zip» when the page slug cannot be known', async () => {
    const view = await mount(galleryMarkdown)
    const button = findButton(view, 'دانلود گالری')!
    await click(button)
    const anchor = clickSpy!.mock.instances[0] as unknown as HTMLAnchorElement
    expect(anchor.download).toBe('gallery.zip')
  })

  it('does not produce a partial zip when an image fails, and re-enables the button', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('pic-two')) throw new TypeError('Failed to fetch')
      return { ok: true, status: 200, blob: async () => imageBlob() } as unknown as Response
    })
    const view = await mount(galleryMarkdown)
    const button = findButton(view, 'دانلود گالری')! as HTMLButtonElement
    await click(button)

    expect(vi.mocked(toast.error)).toHaveBeenCalledTimes(1)
    expect(String(vi.mocked(toast.error).mock.calls[0][0])).toContain('pic-two.jpg')
    expect(createObjectURL).not.toHaveBeenCalled()
    expect(button.disabled).toBe(false)
  })

  it('leaves videos out of the zip but keeps the images that are there', async () => {
    const mixed = [
      ':::gallery',
      '![photo](./photo.jpg)',
      '![clip](./clip.mp4)',
      '\u0020',
      ':::',
    ].join('\n')
    const view = await mount(mixed)
    const button = findButton(view, 'دانلود گالری')!
    await click(button)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toContain('photo.jpg')
  })

  it('ignores repeated activation while a download is in flight', async () => {
    let release: (() => void) | null = null
    const gate = new Promise<void>((resolve) => { release = resolve })
    fetchMock.mockImplementation(async () => {
      await gate
      return { ok: true, status: 200, blob: async () => imageBlob() } as unknown as Response
    })
    const view = await mount(galleryMarkdown)
    const button = findButton(view, 'دانلود گالری')! as HTMLButtonElement
    await act(async () => {
      button.click()
      button.click()
      button.click()
      await new Promise((resolve) => window.setTimeout(resolve, 30))
    })
    // while the first image is fetched, the second has not started yet
    expect(fetchMock.mock.calls.filter((call) => String(call[0]).includes('pic-one')).length).toBe(1)
    expect(fetchMock.mock.calls.filter((call) => String(call[0]).includes('pic-two')).length).toBe(0)
    release!()
    await act(async () => {
      await gate
      await new Promise((resolve) => window.setTimeout(resolve, 80))
    })
    // exactly one download per image, no duplicates
    expect(fetchMock.mock.calls.filter((call) => String(call[0]).includes('pic-one')).length).toBe(1)
    expect(fetchMock.mock.calls.filter((call) => String(call[0]).includes('pic-two')).length).toBe(1)
  })
})

describe('«دانلود تصویر» — the download button inside the lightbox', () => {
  it('downloads exactly the current image and keeps the lightbox open', async () => {
    const view = await mount('![توضیح تصویر](./big-image.jpg)')
    const openButton = findButton(view, 'نمایش تصویر')!
    await click(openButton)
    const dialog = document.body.querySelector('[role="dialog"]')
    expect(dialog).toBeTruthy()

    const downloadButton = findButton(document.body, 'دانلود تصویر')!
    await click(downloadButton)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toBe('./big-image.jpg')
    expect(clickSpy).toHaveBeenCalledTimes(1)
    const anchor = clickSpy!.mock.instances[0] as unknown as HTMLAnchorElement
    expect(anchor.download).toBe('big-image.jpg')
    expect(vi.mocked(toast.success)).toHaveBeenCalledTimes(1)

    // still open, same image selected
    expect(document.body.querySelector('[role="dialog"]')).toBeTruthy()
    expect(document.body.textContent).toContain('توضیح تصویر')
  })

  it('shows an error toast and keeps the lightbox open when the fetch fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const view = await mount('![x](./gone.jpg)')
    await click(findButton(view, 'نمایش تصویر')!)
    const downloadButton = findButton(document.body, 'دانلود تصویر')! as HTMLButtonElement
    await click(downloadButton)

    expect(vi.mocked(toast.error)).toHaveBeenCalledTimes(1)
    expect(document.body.querySelector('[role="dialog"]')).toBeTruthy()
    expect(downloadButton.disabled).toBe(false)
  })
})
