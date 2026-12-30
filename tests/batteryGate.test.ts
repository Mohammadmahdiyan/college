import { describe, expect, it, vi } from 'vitest'
import {
  BatteryGate,
  detectPremiumAllowed,
  isPremiumBatteryLevel,
  type BatteryLike,
  type PremiumGateState,
} from '../src/lib/batteryGate.ts'
import {
  brushSnowCap,
  clampThrowVelocity,
  snowballRadiusForCollected,
  windAt,
} from '../src/components/loading/winterScene.ts'

class FakeBattery implements BatteryLike {
  level: number
  charging: boolean
  #listeners = new Set<() => void>()

  constructor(level: number, charging = false) {
    this.level = level
    this.charging = charging
  }

  addEventListener(_type: 'levelchange' | 'chargingchange', listener: () => void): void {
    this.#listeners.add(listener)
  }

  removeEventListener(_type: 'levelchange' | 'chargingchange', listener: () => void): void {
    this.#listeners.delete(listener)
  }

  setLevel(level: number): void {
    this.level = level
    for (const listener of this.#listeners) listener()
  }

  listenerCount(): number {
    return this.#listeners.size
  }
}

describe('isPremiumBatteryLevel', () => {
  it('allows the premium loader at and above 10%', () => {
    expect(isPremiumBatteryLevel(0.1)).toBe(true)
    expect(isPremiumBatteryLevel(0.5)).toBe(true)
    expect(isPremiumBatteryLevel(1)).toBe(true)
  })

  it('refuses below 10% and for implausible readings', () => {
    expect(isPremiumBatteryLevel(0.099)).toBe(false)
    expect(isPremiumBatteryLevel(0)).toBe(false)
    expect(isPremiumBatteryLevel(Number.NaN)).toBe(false)
    expect(isPremiumBatteryLevel(undefined)).toBe(false)
    expect(isPremiumBatteryLevel('0.8')).toBe(false)
    expect(isPremiumBatteryLevel(1.4)).toBe(false)
  })
})

describe('detectPremiumAllowed', () => {
  it('resolves true only when the provider reports a sufficient level', async () => {
    await expect(detectPremiumAllowed(() => Promise.resolve(new FakeBattery(0.4)))).resolves.toBe(true)
    await expect(detectPremiumAllowed(() => Promise.resolve(new FakeBattery(0.05)))).resolves.toBe(false)
  })

  it('resolves false when the API is unavailable or rejects', async () => {
    await expect(detectPremiumAllowed(undefined)).resolves.toBe(false)
    await expect(detectPremiumAllowed(() => Promise.reject(new Error('denied')))).resolves.toBe(false)
  })
})

describe('BatteryGate', () => {
  it('stays simple when no provider exists (unsupported browser)', () => {
    const onChange = vi.fn<(state: PremiumGateState) => void>()
    const gate = new BatteryGate(undefined, onChange)
    gate.start()
    expect(onChange).toHaveBeenCalledWith('simple')
    gate.stop()
  })

  it('upgrades to premium, then downgrades immediately when the level drops below 10%', async () => {
    const battery = new FakeBattery(0.62)
    const states: PremiumGateState[] = []
    const gate = new BatteryGate(() => Promise.resolve(battery), (state) => states.push(state))
    gate.start()
    await vi.waitFor(() => expect(states).toEqual(['premium']))
    expect(battery.listenerCount()).toBe(1)

    battery.setLevel(0.09)
    expect(states).toEqual(['premium', 'simple'])

    battery.setLevel(0.3)
    expect(states).toEqual(['premium', 'simple', 'premium'])

    gate.stop()
    expect(battery.listenerCount()).toBe(0)
    battery.setLevel(0.01)
    expect(states).toEqual(['premium', 'simple', 'premium'])
  })

  it('never upgrades when a late resolution arrives after stop()', async () => {
    let resolveBattery: ((battery: BatteryLike) => void) | undefined
    const provider = () =>
      new Promise<BatteryLike>((resolve) => {
        resolveBattery = resolve
      })
    const onChange = vi.fn<(state: PremiumGateState) => void>()
    const gate = new BatteryGate(provider, onChange)
    gate.start()
    gate.stop()
    resolveBattery?.(new FakeBattery(1))
    await Promise.resolve()
    await Promise.resolve()
    expect(onChange).not.toHaveBeenCalledWith('premium')
  })

  it('falls back to simple when the provider rejects', async () => {
    const onChange = vi.fn<(state: PremiumGateState) => void>()
    const gate = new BatteryGate(() => Promise.reject(new Error('nope')), onChange)
    gate.start()
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith('simple'))
    gate.stop()
  })
})

describe('winter scene helpers', () => {
  it('brushSnowCap thins the cap most at the brush center and reports the removed snow', () => {
    const columns = new Float32Array([10, 10, 10, 10, 10])
    const removed = brushSnowCap(columns, 2, 2, 6)
    expect(columns[2]).toBeCloseTo(4)
    expect(columns[1]).toBeCloseTo(10 - 6 * Math.cos(Math.PI / 4), 5)
    expect(columns[0]).toBe(10)
    expect(removed).toBeGreaterThan(6)
  })

  it('snowball radius grows with collected snow but is clamped', () => {
    expect(snowballRadiusForCollected(0)).toBe(0)
    expect(snowballRadiusForCollected(16)).toBeCloseTo(12)
    expect(snowballRadiusForCollected(100_000)).toBe(30)
  })

  it('clampThrowVelocity preserves direction under the speed cap', () => {
    const clamped = clampThrowVelocity(3000, 4000)
    expect(Math.hypot(clamped.vx, clamped.vy)).toBeCloseTo(1750)
    expect(clamped.vx / clamped.vy).toBeCloseTo(3000 / 4000)
    expect(clampThrowVelocity(10, -20)).toEqual({ vx: 10, vy: -20 })
  })

  it('wind varies over time instead of being constant', () => {
    const samples = [0, 4_000, 9_000, 17_000, 30_000].map(windAt)
    expect(new Set(samples.map((value) => Math.round(value))).size).toBeGreaterThan(2)
    for (const value of samples) expect(Math.abs(value)).toBeLessThan(120)
  })
})
