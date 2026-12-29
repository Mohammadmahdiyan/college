import { Children, isValidElement, useEffect, useId, useRef, useState, type ComponentPropsWithoutRef, type ReactElement, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { Download, Loader2 } from 'lucide-react'
import { toast } from 'react-toastify'
import { useFont } from '../../lib/font'
import { galleryRows } from '../../lib/gallery'
import { ensureVideoAudible, isVideoControlsClick } from '../../lib/videoAudio'
import { ImageWithFallback } from '../ImageWithFallback'
import { buildImagesZip, currentSlug, triggerDownload } from '../../lib/download'
import { LightboxContext, useLightbox, useLightboxRegistration, type LightboxMedia, type OpenLightbox } from '../../lib/lightbox'

export function MarkdownImage({
  src, alt = '', width, height, title, className, style, ...props
}: ComponentPropsWithoutRef<'img'>) {
  const openLightbox = useLightbox()
  const registerMedia = useLightboxRegistration()
  const id = useId()
  const imageButtonRef = useRef<HTMLButtonElement>(null)
  const dimensions = width && height ? { aspectRatio: `${width} / ${height}` } : undefined

  useEffect(() => {
    if (!src) return
    return registerMedia(id, { url: src, type: 'image', alt, title: title ?? undefined }, imageButtonRef.current)
  }, [alt, id, registerMedia, src, title])

  return (
    <button
      ref={imageButtonRef}
      type="button"
      onClick={() => src && openLightbox({ url: src, type: 'image', alt, title: title ?? undefined })}
      aria-label={alt ? `نمایش تصویر: ${alt}` : 'نمایش تصویر'}
      className="not-prose my-4 flex h-auto w-full max-w-full cursor-zoom-in overflow-hidden rounded-[var(--radius-sm)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--info)]"
    >
      <ImageWithFallback
        {...props}
        src={src}
        alt={alt}
        title={title}
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
        style={{ ...style, ...dimensions }}
        className={clsx('block h-auto w-full max-w-full', className)}
        fallbackClassName="aspect-video w-full max-w-full"
      />
    </button>
  )
}

export function MarkdownVideo({
  src, poster, title, onClick, className, ...props
}: ComponentPropsWithoutRef<'video'>) {
  const openLightbox = useLightbox()
  const registerMedia = useLightboxRegistration()
  const id = useId()
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    if (!src) return
    return registerMedia(id, { url: src, type: 'video', alt: title, title, poster: poster ?? undefined }, videoRef.current)
  }, [id, poster, registerMedia, src, title])

  useEffect(() => { ensureVideoAudible(videoRef.current) }, [src])

  return (
    <video
      ref={videoRef}
      {...props}
      src={src}
      poster={poster}
      title={title}
      controls
      playsInline
      preload="metadata"
      onLoadedMetadata={(event) => {
        props.onLoadedMetadata?.(event)
        ensureVideoAudible(event.currentTarget)
      }}
      onPlay={(event) => {
        props.onPlay?.(event)
        ensureVideoAudible(event.currentTarget)
      }}
      onClick={(event) => {
        onClick?.(event)
        if (!src) return
        const video = event.currentTarget
        // Pressing the control bar (play, volume, timeline) must not also open the enlarged view.
        if (isVideoControlsClick(video, event.clientY)) return
        video.pause() // the enlarged view plays its own copy; never two soundtracks at once
        openLightbox({ url: src, type: 'video', alt: title, title, poster: poster ?? undefined })
      }}
      className={clsx('my-4 max-h-[80vh] w-full rounded-[var(--radius-sm)] bg-[var(--surface-strong)]', className)}
    />
  )
}

/**
 * `::video{link="./a.mp4", cover="./a.jpg"}` — `link` is the file (or URL) and `cover` the picture shown before play.
 * The older names `src` and `poster` keep working.
 */
export function VideoDirective({ link, src, cover, poster, title, alt }: { link?: string; src?: string; cover?: string; poster?: string; title?: string; alt?: string }) {
  return <MarkdownVideo src={link ?? src ?? ''} poster={cover ?? poster} title={title ?? alt} aria-label={alt ?? title ?? 'ویدیو'} />
}

/** `::audio{link="./a.mp3"}` (`src` also works). */
export function AudioDirective({ link, src, title, alt }: { link?: string; src?: string; title?: string; alt?: string }) {
  return <audio src={link ?? src ?? ''} controls preload="none" aria-label={alt ?? title ?? 'صوت'} className="not-prose my-4 w-full" />
}

const videoExtension = /\.(mp4|webm|ogv|mov|m4v)$/i

function pathnameOf(url: string): string {
  return url.split(/[?#]/, 1)[0]
}

interface GalleryItem {
  element: ReactElement
  media: LightboxMedia
}

/**
 * Finds every photo, GIF and video inside a gallery, however it was written
 * (`![](a.jpg)`, `![](a.mp4)`, `::video{src=…}`, raw <img>/<video>) and whether or not
 * Markdown wrapped adjacent lines in a paragraph.
 */
function collectGalleryItems(node: ReactNode): GalleryItem[] {
  if (Array.isArray(node)) return node.flatMap(collectGalleryItems)
  if (!isValidElement<{ src?: string; link?: string; alt?: string; title?: string; poster?: string; cover?: string; children?: ReactNode }>(node)) return []
  const { alt, title } = node.props
  // `::video{link=… cover=…}` uses the new names; `src` / `poster` are the older ones.
  const src = node.props.link ?? node.props.src
  const poster = node.props.cover ?? node.props.poster

  if (node.type === MarkdownImage && typeof src === 'string') {
    return [{ element: node, media: { url: src, type: 'image', alt, title } }]
  }
  if (typeof src === 'string' && (node.type === MarkdownVideo || videoExtension.test(pathnameOf(src)))) {
    return [{ element: node, media: { url: src, type: 'video', alt: alt ?? title, title, poster } }]
  }
  return Children.toArray(node.props.children).flatMap(collectGalleryItems)
}

/** The page's rem scale is `fontPercent / 100`, so a "7rem" tile is 112px at 100%. */
const MIN_TILE_REM = 7

/**
 * Photo / GIF / video collection. Layout by count (see src/lib/gallery.ts): 1 item = plain media,
 * 2 = side by side, 3 = 2 + 1 full width, 4 = 2 × 2, 5 = 3 + 2, 6 = 3 + 3, more continue the same way.
 * The number per row shrinks as the reader raises the font size and grows as they lower it.
 * A «دانلود گالری» button downloads THIS gallery's images as one zip (never the page's other galleries);
 * videos are not part of the zip. The zip is named after the page slug.
 */
export function Gallery({ children }: { children?: ReactNode }) {
  const openLightbox = useLightbox()
  const { size } = useFont()
  const items = collectGalleryItems(children)
  const lightboxItems = items.map((item) => item.media)
  const openGalleryItem: OpenLightbox = (item) =>
    openLightbox(item, lightboxItems)

  const containerRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)

  const imageItems = items.filter((item) => item.media.type === 'image')
  const [downloadState, setDownloadState] = useState<{ busy: boolean; done: number; total: number }>({ busy: false, done: 0, total: 0 })
  const downloadBusyRef = useRef(false)

  const downloadGallery = async () => {
    if (downloadBusyRef.current || imageItems.length === 0) return
    downloadBusyRef.current = true
    setDownloadState({ busy: true, done: 0, total: imageItems.length })
    try {
      const slug = currentSlug()
      const baseName = slug ? `${slug}-gallery` : 'gallery'
      const result = await buildImagesZip(
        imageItems.map((item) => item.media),
        baseName,
        (done, total) => setDownloadState({ busy: true, done, total }),
      )
      triggerDownload(result.blob, result.fileName)
      toast.success('فایل ZIP گالری دانلود شد.')
    } catch (error) {
      console.error('Gallery download failed:', error)
      toast.error(error instanceof Error ? error.message : 'ساخت فایل ZIP گالری انجام نشد.')
    } finally {
      downloadBusyRef.current = false
      setDownloadState({ busy: false, done: 0, total: 0 })
    }
  }

  const downloadButton = imageItems.length > 0 && (
    <div className="flex justify-end">
      <button
        type="button"
        onClick={() => { void downloadGallery() }}
        disabled={downloadState.busy}
        aria-busy={downloadState.busy}
        aria-label={downloadState.busy ? `در حال آماده‌سازی فایل ZIP — ${downloadState.done} از ${downloadState.total}` : 'دانلود گالری'}
        title="دانلود تصاویر همین گالری به‌صورت ZIP"
        className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-light)] bg-[var(--surface-strong)] px-3 py-1 text-xs font-semibold text-[var(--text-secondary)] transition hover:border-[var(--brand)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--info)] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {downloadState.busy ? <Loader2 aria-hidden="true" className="size-3.5 animate-spin" /> : <Download aria-hidden="true" className="size-3.5" />}
        {downloadState.busy ? `در حال آماده‌سازی… ${downloadState.done} از ${downloadState.total}` : 'دانلود گالری'}
      </button>
    </div>
  )

  useEffect(() => {
    const element = containerRef.current
    if (!element || typeof ResizeObserver === 'undefined') return

    const observer = new ResizeObserver(([entry]) => {
      setWidth(entry.contentRect.width)
    })

    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  if (items.length === 0) return null

  if (items.length === 1) {
    return (
      <LightboxContext.Provider value={openGalleryItem}>
        {downloadButton}
        {items[0].element}
      </LightboxContext.Provider>
    )
  }

  const tilePx = MIN_TILE_REM * 16 * (size / 100)
  const rows = galleryRows(
    items.length,
    size,
    width > 0
      ? Math.max(1, Math.floor(width / tilePx))
      : Number.POSITIVE_INFINITY,
  )

  return (
    <LightboxContext.Provider value={openGalleryItem}>
      <div
        ref={containerRef}
        data-gallery-rows={rows.join(',')}
        className="not-prose my-5 grid gap-3"
      >
        {downloadButton}
        {rows.map((columns, rowIndex) => {
          const start = rows
            .slice(0, rowIndex)
            .reduce((total, count) => total + count, 0)

          const rowItems = items.slice(start, start + columns)

          return (
            <div
              key={rowIndex}
              className="grid gap-3"
              style={{
                gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              }}
            >
              {rowItems.map((item, index) => (
                <div
                  key={`${start}-${index}`}
                  className={clsx(
                    'relative h-full min-w-0 overflow-hidden rounded-[var(--radius-sm)] bg-[var(--surface-strong)]',
                    columns === 1
                      ? 'aspect-[16/9]'
                      : columns <= 3
                        ? 'aspect-[4/3]'
                        : 'aspect-square',
                    '[&>button]:!my-0 [&>button]:!flex [&>button]:!h-full [&>button]:!w-full [&>button]:!max-w-none',
                    '[&_img]:!h-full [&_img]:!w-full [&_img]:!max-w-none [&_img]:!max-h-none [&_img]:!object-cover',
                    '[&>video]:!my-0 [&>video]:!h-full [&>video]:!w-full [&>video]:!max-h-none [&>video]:!object-cover',
                  )}
                >
                  {item.element}
                </div>
              ))}
            </div>
          )
        })}
      </div>
    </LightboxContext.Provider>
  )
}
