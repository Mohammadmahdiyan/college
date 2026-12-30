import { lazy, Suspense, useEffect, useState } from 'react'
import { useTheme } from '../lib/theme'
import { usePremiumLoaderGate } from '../lib/usePremiumLoaderGate'

// The canvas scenes are the heaviest part of the loader; keep them out of the
// initial bundle and only fetch the chunk when the battery gate allows it.
const PremiumLoader = lazy(() => import('./loading/PremiumLoader').then((module) => ({ default: module.PremiumLoader })))

/**
 * Resolved dark/light for the premium scene, derived from the existing theme
 * state: an explicit choice comes from `ThemeContext`; `system` (and the
 * pre-React inline script) is already reflected by the `.dark` class on
 * `<html>`, which we observe so a mid-load theme switch rebuilds the scene.
 */
function useResolvedDark(): boolean {
  const { theme } = useTheme()
  const [systemDark, setSystemDark] = useState(() => document.documentElement.classList.contains('dark'))

  useEffect(() => {
    if (theme !== 'system') return
    const update = () => setSystemDark(document.documentElement.classList.contains('dark'))
    const observer = new MutationObserver(update)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [theme])

  if (theme === 'dark') return true
  if (theme === 'light') return false
  return systemDark
}

/** The lightweight loader: shown instantly at first paint, and whenever the
 *  battery gate (low/unsupported battery, reduced motion) says so. */
function SimpleLoadingScreen() {
  return (
    <main role="status" aria-busy="true" className="grid min-h-[55vh] place-items-center px-4 py-12 text-[var(--text)]">
      <div className="grid justify-items-center gap-4">
        <div className="relative size-14">
          <div className="loader-ring" />
          <span aria-hidden="true" className="loader-dot" />
        </div>
        <span className="text-sm text-[var(--text-secondary)]">در حال آماده‌سازی...</span>
      </div>
    </main>
  )
}

/**
 * Route-level loading screen (the Suspense fallback in App.tsx).
 * Renders the simple loader immediately — battery detection never delays the
 * first paint — then upgrades in place to the premium canvas experience when
 * the battery gate confirms it is allowed (see `usePremiumLoaderGate`).
 */
export function LoadingScreen() {
  const gate = usePremiumLoaderGate()
  const dark = useResolvedDark()

  if (gate !== 'premium') return <SimpleLoadingScreen />

  return (
    <Suspense fallback={<SimpleLoadingScreen />}>
      <PremiumLoader dark={dark} />
    </Suspense>
  )
}
