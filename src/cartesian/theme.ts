/**
 * Theme-aware colour resolution for the coordinate plane.
 *
 * The saved model keeps plain colour strings, but it also understands the sentinel `'auto'`, which means «follow the
 * site theme». Defaults written by earlier versions of the tool (`#ffffff` background, `#94a3b8` grid, `#1f2937`
 * axes) are migrated to `'auto'` when the data is normalised, so existing charts become theme-aware on their own.
 * A colour the user explicitly picked is stored as-is and survives every theme switch — `'auto'` is only produced
 * for the built-in defaults or by the user choosing «پیروی از تم» in the panel.
 *
 * Resolution happens at render time inside the shared renderer, so the very same chart follows the site theme on the
 * public page and in the editor, and it reacts to a theme switch without a reload (a MutationObserver watches the
 * `dark` class on `<html>`).
 */

import { useEffect, useState } from 'react'
import { AUTO_COLOR } from './model'

export { AUTO_COLOR }

export interface ChartTheme {
  /** Chart surface behind grid, axes and curves. */
  background: string
  /** Container border around the chart. */
  border: string
  grid: string
  axis: string
  /** Tick numbers and axis names. */
  text: string
  /** Quadrant numerals (I, II, III, IV). */
  quadrant: string
  legendBackground: string
  legendBorder: string
  /** Stroke painted around point markers so they read on any fill. */
  pointStroke: string
  /** Floating cursor readout. */
  readoutBackground: string
  readoutText: string
  /** Backdrop behind the context menu. */
  menuBackground: string
  /** Snap indicator. */
  snap: string
}

export const lightChartTheme: ChartTheme = {
  background: '#ffffff',
  border: '#d8dee9',
  grid: '#94a3b8',
  axis: '#1f2937',
  text: '#475569',
  quadrant: '#cbd5e1',
  legendBackground: '#ffffff',
  legendBorder: '#e2e8f0',
  pointStroke: '#ffffff',
  readoutBackground: 'rgba(255, 255, 255, 0.92)',
  readoutText: '#334155',
  menuBackground: '#ffffff',
  snap: '#db2777',
}

export const darkChartTheme: ChartTheme = {
  background: '#1c1c1c',
  border: '#3a3a3a',
  grid: '#4b5563',
  axis: '#e5e7eb',
  text: '#c4c4c4',
  quadrant: '#3f4756',
  legendBackground: '#242424',
  legendBorder: '#3a3a3a',
  pointStroke: '#1c1c1c',
  readoutBackground: 'rgba(28, 28, 28, 0.92)',
  readoutText: '#f0f0f0',
  menuBackground: '#242424',
  snap: '#f472b6',
}

/** True while the site is in dark mode. Reacts to the `dark` class on <html> the moment it flips (no reload). */
export function useEffectiveDark(): boolean {
  const [dark, setDark] = useState(() => (typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false))

  useEffect(() => {
    const root = document.documentElement
    const update = () => setDark(root.classList.contains('dark'))
    update()
    const observer = new MutationObserver(update)
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })
    const media = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null
    media?.addEventListener('change', update)
    return () => {
      observer.disconnect()
      media?.removeEventListener('change', update)
    }
  }, [])

  return dark
}

/** Resolves a stored colour against the theme. `'auto'` (case-insensitive) means «use the theme colour». */
export function resolveChartColor(value: string | undefined, fallback: string): string {
  if (!value) return fallback
  return value.trim().toLowerCase() === AUTO_COLOR ? fallback : value
}

export function isAutoColor(value: string | undefined): boolean {
  return !!value && value.trim().toLowerCase() === AUTO_COLOR
}
