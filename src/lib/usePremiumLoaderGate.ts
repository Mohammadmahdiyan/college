import { useEffect, useState } from 'react'
import { BatteryGate, getBatteryProvider, type PremiumGateState } from './batteryGate.ts'
import { useMediaQuery } from './useMediaQuery.ts'

/**
 * Decides which loader the route-level `LoadingScreen` shows:
 *
 * - Always starts at `'simple'` so a loader is on screen immediately — battery
 *   detection never delays the first paint.
 * - Upgrades to `'premium'` only when the Battery Status API confirms a level
 *   of at least 10% (see `batteryGate.ts`); unsupported/error/low → stays simple.
 * - `prefers-reduced-motion` always forces the simple loader.
 * - If the battery drops below 10% while the loader is visible, the gate
 *   switches back to `'simple'` immediately (via `levelchange`).
 */
export function usePremiumLoaderGate(): PremiumGateState {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [state, setState] = useState<PremiumGateState>('simple')

  useEffect(() => {
    // Reduced motion: stay simple (derived below) and don't even ask the battery.
    if (reducedMotion) return
    const gate = new BatteryGate(getBatteryProvider(), setState)
    gate.start()
    return () => gate.stop()
  }, [reducedMotion])

  return reducedMotion ? 'simple' : state
}
