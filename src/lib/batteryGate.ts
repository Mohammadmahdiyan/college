/**
 * Battery gate for the premium (canvas) loading experience.
 *
 * Policy (by design): the elaborate animated loaders are a battery cost, so they
 * may only run when the Battery Status API is available *and* reports a charge
 * level of at least 10%. Unsupported browsers, API errors, missing/invalid
 * readings and levels below 10% all fall back to the simple CSS loader. The
 * check is asynchronous and must never delay the first paint of the simple
 * loader — callers render the simple loader immediately and upgrade in place.
 *
 * The pure helpers and the {@link BatteryGate} controller are intentionally
 * free of React and DOM globals (the battery provider is injected), so they
 * can be unit-tested with a fake battery. `usePremiumLoaderGate` is the thin
 * React wrapper.
 */

/** The slice of the Battery Status API (`navigator.getBattery()`) we rely on. */
export interface BatteryLike {
  /** Charge level, 0–1. */
  level: number
  charging: boolean
  addEventListener(type: 'levelchange' | 'chargingchange', listener: () => void): void
  removeEventListener(type: 'levelchange' | 'chargingchange', listener: () => void): void
}

export type BatteryProvider = () => Promise<BatteryLike>

export type PremiumGateState = 'simple' | 'premium'

/** Below this charge level (exclusive) the simple loader is used. */
export const PREMIUM_MIN_BATTERY_LEVEL = 0.1

/** True only for a finite, plausible level at or above the 10% threshold. */
export function isPremiumBatteryLevel(level: unknown): boolean {
  return typeof level === 'number' && Number.isFinite(level) && level >= PREMIUM_MIN_BATTERY_LEVEL && level <= 1
}

/**
 * Resolves whether the premium loader may run, asking the (injected) battery
 * provider exactly once. Any failure — no provider, rejection, malformed
 * reading — resolves to `false` (simple loader). Never rejects.
 */
export async function detectPremiumAllowed(getBattery: BatteryProvider | undefined): Promise<boolean> {
  if (typeof getBattery !== 'function') return false
  try {
    const battery = await getBattery()
    return isPremiumBatteryLevel(battery?.level)
  } catch {
    return false
  }
}

/**
 * The browser's battery provider, or `undefined` when the Battery Status API
 * is unavailable (e.g. Safari) or `navigator.getBattery` is not callable.
 * Reading this property needs no permission prompt.
 */
export function getBatteryProvider(): BatteryProvider | undefined {
  if (typeof navigator === 'undefined') return undefined
  const candidate = (navigator as { getBattery?: unknown }).getBattery
  if (typeof candidate !== 'function') return undefined
  return () => (candidate as () => Promise<BatteryLike>).call(navigator)
}

/**
 * Stateful gate: starts in `simple`, asks the provider once, upgrades to
 * `premium` only when the level allows it, and downgrades immediately if a
 * `levelchange` event later drops the battery below the threshold.
 * `stop()` unsubscribes and makes any late resolution a no-op.
 */
export class BatteryGate {
  #provider: BatteryProvider | undefined
  #onChange: (state: PremiumGateState) => void
  #battery: BatteryLike | null = null
  #stopped = false
  #onLevelChange = () => {
    if (this.#stopped || !this.#battery) return
    this.#onChange(isPremiumBatteryLevel(this.#battery.level) ? 'premium' : 'simple')
  }

  constructor(provider: BatteryProvider | undefined, onChange: (state: PremiumGateState) => void) {
    this.#provider = provider
    this.#onChange = onChange
  }

  start(): void {
    this.#stopped = false
    if (!this.#provider) {
      this.#onChange('simple')
      return
    }
    void this.#provider().then(
      (battery) => {
        if (this.#stopped) return
        this.#battery = battery
        // Guard against a malformed object that resolved anyway.
        if (!battery || typeof battery.addEventListener !== 'function') {
          this.#onChange('simple')
          return
        }
        battery.addEventListener('levelchange', this.#onLevelChange)
        this.#onChange(isPremiumBatteryLevel(battery.level) ? 'premium' : 'simple')
      },
      () => {
        if (!this.#stopped) this.#onChange('simple')
      },
    )
  }

  stop(): void {
    this.#stopped = true
    if (this.#battery && typeof this.#battery.removeEventListener === 'function') {
      this.#battery.removeEventListener('levelchange', this.#onLevelChange)
    }
    this.#battery = null
  }
}
