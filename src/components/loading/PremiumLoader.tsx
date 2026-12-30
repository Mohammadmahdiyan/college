import { useEffect, useRef } from 'react'
import siteConfig from '../../site.config'
import { MorningScene } from './morningScene'
import { WinterScene } from './winterScene'

/**
 * Full-viewport premium loader, rendered only while the route-level Suspense
 * boundary is actually showing a fallback (and the battery gate allows it).
 * Dark → interactive winter snowfall; light → spring-morning light scene.
 * Switching `dark` at runtime (theme change mid-load) rebuilds the scene.
 * Canvases are `aria-hidden`: meaning is carried by the status text below.
 */
export function PremiumLoader({ dark }: { dark: boolean }) {
  const backRef = useRef<HTMLCanvasElement>(null)
  const frontRef = useRef<HTMLCanvasElement>(null)
  const logoRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const back = backRef.current
    const logo = logoRef.current
    if (!back || !logo) return
    const coarse = window.matchMedia('(pointer: coarse)').matches
    if (dark) {
      const front = frontRef.current
      if (!front) return
      const scene = new WinterScene(back, front, logo, coarse)
      scene.start()
      return () => scene.destroy()
    }
    const scene = new MorningScene(back, logo, coarse)
    scene.start()
    return () => scene.destroy()
  }, [dark])

  return (
    <div
      className={`premium-loader select-none ${dark ? 'premium-loader--dark' : 'premium-loader--light'}`}
      role="status"
      aria-label="در حال آماده‌سازی"
    >
      <canvas ref={backRef} className="absolute inset-0 size-full" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-5 px-6 text-center">
        <div ref={logoRef} className="premium-logo" aria-hidden="true">
          {siteConfig.siteName}
        </div>
        <p className="premium-message m-0" aria-hidden="true">
          در حال آماده‌سازی...
        </p>
      </div>
      {dark && <canvas ref={frontRef} className="absolute inset-0 size-full" aria-hidden="true" />}
      <p className="premium-hint" aria-hidden="true">
        {dark ? 'برف‌ها را کنار بزنید، روی نوشته دست بکشید و یک توپک برفی پرتاب کنید'
              : 'در نور صبحگاهی دست بکشید تا ذره‌های نور را تکان دهید'}
      </p>
      <span className="sr-only">در حال آماده‌سازی...</span>
    </div>
  )
}
