// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LoadingScreen } from '../src/components/LoadingScreen'

/**
 * The route loader's battery gate, end to end: the simple spinner is what
 * renders first; the premium canvas scenes appear only when the (mocked)
 * Battery Status API reports at least 10%, and never under reduced motion or
 * when the API is unavailable. Canvas 2D is null in jsdom, which the scenes
 * tolerate — these tests assert the DOM the gate produces.
 */

let container: HTMLDivElement
let root: Root
let reducedMotion = false

class FakeBattery {
  level: number
  charging = false
  #listeners = new Set<() => void>()

  constructor(level: number) {
    this.level = level
  }

  addEventListener(_type: string, listener: () => void): void {
    this.#listeners.add(listener)
  }

  removeEventListener(_type: string, listener: () => void): void {
    this.#listeners.delete(listener)
  }
}

function mockBattery(level: number | null): void {
  const nav = navigator as { getBattery?: unknown }
  if (level === null) {
    delete nav.getBattery
    return
  }
  Object.defineProperty(navigator, 'getBattery', {
    configurable: true,
    value: () => Promise.resolve(new FakeBattery(level)),
  })
}

beforeEach(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  reducedMotion = false
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? reducedMotion : false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
      onchange: null,
    }),
  })
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  document.body.replaceChildren()
  document.documentElement.classList.remove('dark')
  delete (navigator as { getBattery?: unknown }).getBattery
  vi.restoreAllMocks()
})

async function renderLoader(): Promise<void> {
  await act(async () => {
    root.render(<LoadingScreen />)
  })
}

it('shows the premium winter scene in dark mode when the battery is at least 10%', async () => {
  document.documentElement.classList.add('dark')
  mockBattery(0.8)
  await renderLoader()
  await vi.waitFor(() => expect(container.querySelector('.premium-loader--dark')).not.toBeNull())
  expect(container.querySelectorAll('canvas').length).toBeGreaterThanOrEqual(2)
  expect(container.textContent).toContain('جزوه رشته کامپیوتر')
})

it('shows the premium morning scene in light mode when the battery is at least 10%', async () => {
  mockBattery(0.42)
  await renderLoader()
  await vi.waitFor(() => expect(container.querySelector('.premium-loader--light')).not.toBeNull())
})

describe('simple loader fallbacks', () => {
  it('stays simple below 10% battery', async () => {
    mockBattery(0.05)
    await renderLoader()
    // Give the battery promise a chance to resolve; the gate must not upgrade.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30))
    })
    expect(container.querySelector('.premium-loader')).toBeNull()
    expect(container.querySelector('.loader-ring')).not.toBeNull()
  })

  it('stays simple when the Battery Status API is unavailable', async () => {
    mockBattery(null)
    await renderLoader()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30))
    })
    expect(container.querySelector('.premium-loader')).toBeNull()
    expect(container.querySelector('.loader-ring')).not.toBeNull()
  })

  it('stays simple under prefers-reduced-motion even with a full battery', async () => {
    reducedMotion = true
    mockBattery(1)
    await renderLoader()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30))
    })
    expect(container.querySelector('.premium-loader')).toBeNull()
    expect(container.querySelector('.loader-ring')).not.toBeNull()
  })
})
