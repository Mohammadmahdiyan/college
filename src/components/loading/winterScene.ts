/**
 * Interactive winter snowfall for the premium dark-mode loader.
 *
 * Two stacked canvases: the back one paints the night sky (prerendered), the
 * falling snow and the accumulating snow ground; the front one paints the snow
 * cap resting on the logo, sparkles, burst particles and any snowball — so a
 * thrown snowball passes *over* the lettering. All particle physics lives here
 * with zero React state: the component only mounts/unmounts this class.
 *
 * Interactions (mouse + touch via Pointer Events, `touch-action: none`):
 * - hovering/dragging near the pointer pushes flakes away,
 * - brushing over the logo's top edge sweeps its snow cap away,
 * - pressing and dragging collects nearby flakes into a snowball,
 * - releasing flicks the snowball with the pointer's velocity (gravity,
 *   wall/ground/logo impacts, particle bursts). A plain tap lobs a small ball.
 *
 * Pure helpers (`brushSnowCap`, `snowballRadiusForCollected`,
 * `clampThrowVelocity`, `windAt`) are exported for unit tests.
 */

const GROUND_STEP = 6
const CAP_STEP = 3
const MAX_GROUND_HEIGHT = 30
const MAX_CAP_THICKNESS = 16
const GRAVITY = 980 // px/s² for a thrown snowball

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Time-varying wind in px/s: slow swells plus occasional gusts. */
export function windAt(timeMs: number): number {
  const swell = Math.sin(timeMs * 0.00021) * 16 + Math.sin(timeMs * 0.00007 + 1.7) * 22
  const gust = Math.pow(Math.max(0, Math.sin(timeMs * 0.000045 + 0.5)), 3) * 46
  return swell + gust
}

/** Snowball radius (css px) grown from the amount of snow collected. */
export function snowballRadiusForCollected(collected: number): number {
  if (!Number.isFinite(collected) || collected <= 0) return 0
  return clamp(6 + Math.sqrt(collected) * 1.5, 6, 30)
}

/** Clamps a throw velocity to a sane magnitude, preserving direction. */
export function clampThrowVelocity(vx: number, vy: number, maxSpeed = 1750): { vx: number; vy: number } {
  const speed = Math.hypot(vx, vy)
  if (!Number.isFinite(speed) || speed === 0 || speed <= maxSpeed) return { vx, vy }
  const scale = maxSpeed / speed
  return { vx: vx * scale, vy: vy * scale }
}

/**
 * Brushes snow off a per-column thickness array around `centerIndex`.
 * Returns how much snow was removed. Mutates `columns` in place.
 */
export function brushSnowCap(
  columns: Float32Array,
  centerIndex: number,
  radiusColumns: number,
  strength: number,
): number {
  let removed = 0
  const from = Math.max(0, Math.floor(centerIndex - radiusColumns))
  const to = Math.min(columns.length - 1, Math.ceil(centerIndex + radiusColumns))
  for (let i = from; i <= to; i += 1) {
    const distance = Math.abs(i - centerIndex) / Math.max(1, radiusColumns)
    const falloff = Math.cos(Math.min(1, distance) * (Math.PI / 2))
    const before = columns[i]
    const after = Math.max(0, before - strength * falloff)
    columns[i] = after
    removed += before - after
  }
  return removed
}

interface Flake {
  x: number
  y: number
  r: number
  vy: number
  phase: number
  swayFreq: number
  swayAmp: number
  alpha: number
  near: boolean
  kickX: number
  kickY: number
  immuneFrames: number
}

interface BurstParticle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  life: number
  maxLife: number
}

interface Snowball {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  collected: number
  flying: boolean
}

interface Sparkle {
  /** 0..1 across the element it decorates. */
  u: number
  phase: number
  size: number
}

function makeFlakeSprite(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(0.35, 'rgba(248,251,255,0.95)')
    gradient.addColorStop(0.7, 'rgba(226,238,252,0.35)')
    gradient.addColorStop(1, 'rgba(226,238,252,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
  }
  return canvas
}

/** Soft round particle sprite (snowball body / sparkles). */
function makeGlowSprite(size: number, inner: string, outer: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const gradient = ctx.createRadialGradient(size * 0.38, size * 0.36, 0, size / 2, size / 2, size / 2)
    gradient.addColorStop(0, inner)
    gradient.addColorStop(0.55, outer)
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
  }
  return canvas
}

export class WinterScene {
  #back: HTMLCanvasElement
  #front: HTMLCanvasElement
  #logo: HTMLElement
  #backCtx: CanvasRenderingContext2D | null
  #frontCtx: CanvasRenderingContext2D | null
  #coarse: boolean

  #raf = 0
  #lastTime = 0
  #destroyed = false
  #width = 0
  #height = 0
  #dpr = 1
  #background: HTMLCanvasElement | null = null
  #sprites: HTMLCanvasElement[] = []
  #ballSprite: HTMLCanvasElement | null = null

  #flakes: Flake[] = []
  #bursts: BurstParticle[] = []
  #ground = new Float32Array(0)
  #groundSparkles: Sparkle[] = []
  #cap = new Float32Array(0)
  #capSparkles: Sparkle[] = []
  #logoBox = { left: 0, top: 0, width: 0, height: 0 }

  #ball: Snowball | null = null
  #pointer = { x: -999, y: -999, vx: 0, vy: 0, down: false, inside: false, lastX: 0, lastY: 0, lastTime: 0 }
  #samples: { x: number; y: number; t: number }[] = []
  #moonX = 0
  #moonY = 0

  #resizeObserver: ResizeObserver | null = null
  #measureTimer: ReturnType<typeof setTimeout> | undefined

  constructor(back: HTMLCanvasElement, front: HTMLCanvasElement, logo: HTMLElement, coarse: boolean) {
    this.#back = back
    this.#front = front
    this.#logo = logo
    this.#coarse = coarse
    this.#backCtx = back.getContext('2d')
    this.#frontCtx = front.getContext('2d')
    this.#sprites = [makeFlakeSprite(24), makeFlakeSprite(48), makeFlakeSprite(96)]
    this.#ballSprite = makeGlowSprite(96, 'rgba(255,255,255,1)', 'rgba(203,225,250,0.55)')
  }

  start(): void {
    if (!this.#backCtx || !this.#frontCtx) return
    this.#front.style.touchAction = 'none'
    this.#front.style.cursor = 'grab'
    this.#resize()
    this.#measureLogo()

    if (typeof ResizeObserver !== 'undefined') {
      this.#resizeObserver = new ResizeObserver(() => {
        this.#resize()
        this.#measureLogo()
      })
      if (this.#back.parentElement) this.#resizeObserver.observe(this.#back.parentElement)
      this.#resizeObserver.observe(this.#logo)
    } else {
      window.addEventListener('resize', this.#onWindowResize)
    }

    this.#front.addEventListener('pointerdown', this.#onPointerDown)
    this.#front.addEventListener('pointermove', this.#onPointerMove)
    this.#front.addEventListener('pointerup', this.#onPointerUp)
    this.#front.addEventListener('pointercancel', this.#onPointerUp)
    this.#front.addEventListener('pointerleave', this.#onPointerLeave)

    // Re-measure once webfonts settle (the logo box can change when Vazir loads).
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
    if (fonts && typeof fonts.ready.then === 'function') {
      void fonts.ready.then(() => {
        if (!this.#destroyed) this.#measureLogo()
      })
    }
    this.#measureTimer = setTimeout(() => this.#measureLogo(), 350)

    this.#lastTime = performance.now()
    const loop = (time: number) => {
      if (this.#destroyed) return
      const dt = clamp((time - this.#lastTime) / 1000, 0, 0.05)
      this.#lastTime = time
      this.#update(dt, time)
      this.#draw(time)
      this.#raf = requestAnimationFrame(loop)
    }
    this.#raf = requestAnimationFrame(loop)
  }

  destroy(): void {
    this.#destroyed = true
    cancelAnimationFrame(this.#raf)
    this.#resizeObserver?.disconnect()
    window.removeEventListener('resize', this.#onWindowResize)
    if (this.#measureTimer) clearTimeout(this.#measureTimer)
    this.#front.removeEventListener('pointerdown', this.#onPointerDown)
    this.#front.removeEventListener('pointermove', this.#onPointerMove)
    this.#front.removeEventListener('pointerup', this.#onPointerUp)
    this.#front.removeEventListener('pointercancel', this.#onPointerUp)
    this.#front.removeEventListener('pointerleave', this.#onPointerLeave)
  }

  #onWindowResize = () => {
    this.#resize()
    this.#measureLogo()
  }

  #resize(): void {
    const parent = this.#back.parentElement
    const width = parent?.clientWidth ?? window.innerWidth
    const height = parent?.clientHeight ?? window.innerHeight
    if (!width || !height) return
    // Cap resolution harder on coarse (mobile) pointers to save battery/GPU.
    this.#dpr = Math.min(window.devicePixelRatio || 1, this.#coarse ? 1.5 : 2)
    this.#width = width
    this.#height = height
    for (const canvas of [this.#back, this.#front]) {
      canvas.width = Math.round(width * this.#dpr)
      canvas.height = Math.round(height * this.#dpr)
    }
    this.#moonX = width * 0.84
    this.#moonY = Math.min(120, height * 0.16)

    const groundCount = Math.ceil(width / GROUND_STEP) + 1
    if (this.#ground.length !== groundCount) {
      const next = new Float32Array(groundCount)
      const copyLength = Math.min(next.length, this.#ground.length)
      next.set(this.#ground.subarray(0, copyLength))
      this.#ground = next
    }
    if (this.#groundSparkles.length === 0) {
      this.#groundSparkles = Array.from({ length: 42 }, () => ({
        u: Math.random(),
        phase: Math.random() * Math.PI * 2,
        size: 0.8 + Math.random() * 1.4,
      }))
    }
    this.#buildBackground()
    this.#seedFlakes()
  }

  #measureLogo(): void {
    const containerRect = this.#back.getBoundingClientRect()
    const rect = this.#logo.getBoundingClientRect()
    if (!rect.width || !containerRect.width) return
    this.#logoBox = {
      left: rect.left - containerRect.left,
      top: rect.top - containerRect.top,
      width: rect.width,
      height: rect.height,
    }
    const count = Math.max(2, Math.ceil(rect.width / CAP_STEP) + 1)
    if (this.#cap.length !== count) {
      const next = new Float32Array(count)
      const copyLength = Math.min(next.length, this.#cap.length)
      next.set(this.#cap.subarray(0, copyLength))
      this.#cap = next
    }
    if (this.#capSparkles.length === 0) {
      this.#capSparkles = Array.from({ length: 16 }, () => ({
        u: Math.random(),
        phase: Math.random() * Math.PI * 2,
        size: 0.7 + Math.random() * 1.1,
      }))
    }
  }

  #buildBackground(): void {
    const w = this.#width
    const h = this.#height
    const dpr = this.#dpr
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w * dpr))
    canvas.height = Math.max(1, Math.round(h * dpr))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(dpr, dpr)

    const sky = ctx.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, '#0a1120')
    sky.addColorStop(0.45, '#111a2d')
    sky.addColorStop(0.78, '#1a2639')
    sky.addColorStop(1, '#24334c')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)

    // Atmospheric moonlight wash from the moon's corner.
    const wash = ctx.createRadialGradient(this.#moonX, this.#moonY, 0, this.#moonX, this.#moonY, Math.max(w, h) * 0.75)
    wash.addColorStop(0, 'rgba(191,219,254,0.16)')
    wash.addColorStop(0.5, 'rgba(147,197,253,0.05)')
    wash.addColorStop(1, 'rgba(147,197,253,0)')
    ctx.fillStyle = wash
    ctx.fillRect(0, 0, w, h)

    // Stars (static layer; twinkle is faked by the falling snow's variety).
    for (let i = 0; i < 110; i += 1) {
      const x = Math.random() * w
      const y = Math.random() * h * 0.62
      const r = Math.random() * (Math.random() < 0.12 ? 1.6 : 0.9) + 0.3
      ctx.globalAlpha = 0.15 + Math.random() * 0.55
      ctx.fillStyle = '#e2e8f0'
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1

    // Moon with halo and faint craters.
    const halo = ctx.createRadialGradient(this.#moonX, this.#moonY, 10, this.#moonX, this.#moonY, 90)
    halo.addColorStop(0, 'rgba(226,238,252,0.5)')
    halo.addColorStop(1, 'rgba(226,238,252,0)')
    ctx.fillStyle = halo
    ctx.beginPath()
    ctx.arc(this.#moonX, this.#moonY, 90, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#eef3fb'
    ctx.beginPath()
    ctx.arc(this.#moonX, this.#moonY, 30, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(148,163,184,0.25)'
    for (const crater of [
      [12, -8, 5],
      [-10, 6, 4],
      [4, 14, 3],
    ]) {
      ctx.beginPath()
      ctx.arc(this.#moonX + crater[0], this.#moonY + crater[1], crater[2], 0, Math.PI * 2)
      ctx.fill()
    }

    // Distant mountain ridges.
    const ridge = (baseY: number, amp: number, color: string, seed: number) => {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.moveTo(0, h)
      for (let x = 0; x <= w; x += 46) {
        const y = baseY + Math.sin(x * 0.011 + seed) * amp + Math.sin(x * 0.004 + seed * 2.7) * amp * 1.6
        ctx.lineTo(x, y)
      }
      ctx.lineTo(w, h)
      ctx.closePath()
      ctx.fill()
    }
    ridge(h * 0.78, 12, 'rgba(203,224,250,0.07)', 1.3)
    ridge(h * 0.86, 9, 'rgba(203,224,250,0.10)', 4.1)

    this.#background = canvas
  }

  #makeFlake(x?: number, y?: number): Flake {
    const near = Math.random() < 0.32
    return {
      x: x ?? Math.random() * this.#width,
      y: y ?? -12 - Math.random() * 30,
      r: near ? 1.9 + Math.random() * 1.5 : 0.8 + Math.random() * 1.3,
      vy: near ? 68 + Math.random() * 55 : 34 + Math.random() * 40,
      phase: Math.random() * Math.PI * 2,
      swayFreq: 0.6 + Math.random() * 1.1,
      swayAmp: 9 + Math.random() * 18,
      alpha: near ? 0.75 + Math.random() * 0.25 : 0.3 + Math.random() * 0.45,
      near,
      kickX: 0,
      kickY: 0,
      immuneFrames: 0,
    }
  }

  #seedFlakes(): void {
    const areaFactor = this.#coarse ? 21000 : 14000
    const target = Math.round(clamp((this.#width * this.#height) / areaFactor, 70, 230))
    while (this.#flakes.length < target) {
      this.#flakes.push(this.#makeFlake(undefined, Math.random() * this.#height))
    }
    this.#flakes.length = target
  }

  #groundTopAt(x: number): number {
    const index = clamp(Math.round(x / GROUND_STEP), 0, this.#ground.length - 1)
    return this.#height - (this.#ground[index] ?? 0)
  }

  #addGround(x: number, amount: number): void {
    const index = clamp(Math.round(x / GROUND_STEP), 0, this.#ground.length - 1)
    for (let d = -1; d <= 1; d += 1) {
      const i = index + d
      if (i < 0 || i >= this.#ground.length) continue
      const add = amounts(amount, d)
      this.#ground[i] = Math.min(MAX_GROUND_HEIGHT, (this.#ground[i] ?? 0) + add)
    }
  }

  #capBaseline(): number {
    return this.#logoBox.top + this.#logoBox.height * 0.16
  }

  #addCapAt(x: number, amount: number): void {
    if (this.#cap.length === 0 || !this.#logoBox.width) return
    const index = Math.round((x - this.#logoBox.left) / CAP_STEP)
    if (index < 0 || index >= this.#cap.length) return
    for (let d = -1; d <= 1; d += 1) {
      const i = index + d
      if (i < 0 || i >= this.#cap.length) continue
      this.#cap[i] = Math.min(MAX_CAP_THICKNESS, (this.#cap[i] ?? 0) + amounts(amount, d))
    }
  }

  #burst(x: number, y: number, count: number, power: number): void {
    for (let i = 0; i < count; i += 1) {
      if (this.#bursts.length > 260) return
      const angle = Math.random() * Math.PI * 2
      const speed = (0.25 + Math.random() * 0.75) * power
      this.#bursts.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - power * 0.35,
        r: 0.8 + Math.random() * 2.2,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.55,
      })
    }
  }

  #relativePoint(event: PointerEvent): { x: number; y: number } {
    const rect = this.#front.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  #pushSamples(x: number, y: number, t: number): void {
    this.#samples.push({ x, y, t })
    while (this.#samples.length > 2 && t - this.#samples[0].t > 140) this.#samples.shift()
  }

  #throwVelocity(): { vx: number; vy: number } {
    const first = this.#samples[0]
    const last = this.#samples[this.#samples.length - 1]
    if (first && last && last.t > first.t) {
      const seconds = (last.t - first.t) / 1000
      const vx = ((last.x - first.x) / seconds) * 0.85
      const vy = ((last.y - first.y) / seconds) * 0.85
      if (Math.hypot(vx, vy) >= 170) return clampThrowVelocity(vx, vy)
    }
    // A tap / slow release lobs the ball gently upward.
    return { vx: (Math.random() - 0.5) * 220, vy: -460 - Math.random() * 120 }
  }

  #onPointerDown = (event: PointerEvent) => {
    if (this.#ball?.flying) return
    try {
      this.#front.setPointerCapture(event.pointerId)
    } catch {
      // Capture is a progressive enhancement only.
    }
    const { x, y } = this.#relativePoint(event)
    this.#pointer = { x, y, vx: 0, vy: 0, down: true, inside: true, lastX: x, lastY: y, lastTime: event.timeStamp }
    this.#samples = [{ x, y, t: event.timeStamp }]
    this.#front.style.cursor = 'grabbing'
    if (!this.#ball) this.#ball = { x, y, vx: 0, vy: 0, r: 6, collected: 0, flying: false }
    this.#ball.x = x
    this.#ball.y = y
    this.#ball.flying = false
  }

  #onPointerMove = (event: PointerEvent) => {
    const { x, y } = this.#relativePoint(event)
    const pointer = this.#pointer
    const dtMs = Math.max(1, event.timeStamp - pointer.lastTime)
    const vx = ((x - pointer.lastX) / dtMs) * 1000
    const vy = ((y - pointer.lastY) / dtMs) * 1000
    const moved = Math.hypot(x - pointer.lastX, y - pointer.lastY)
    pointer.x = x
    pointer.y = y
    pointer.vx = vx
    pointer.vy = vy
    pointer.inside = true
    pointer.lastX = x
    pointer.lastY = y
    pointer.lastTime = event.timeStamp
    if (pointer.down) this.#pushSamples(x, y, event.timeStamp)

    // Push nearby flakes away (hover or drag).
    for (const flake of this.#flakes) {
      const dx = flake.x - x
      const dy = flake.y - y
      const distance = Math.hypot(dx, dy)
      const radius = 105
      if (distance < radius && distance > 0.01) {
        const force = (1 - distance / radius) * 260
        flake.kickX += (dx / distance) * force + vx * 0.12 * (1 - distance / radius)
        flake.kickY += (dy / distance) * force * 0.7 + vy * 0.08 * (1 - distance / radius)
      }
    }

    // Brush snow off the logo cap when the pointer passes over its top edge.
    const box = this.#logoBox
    if (box.width > 0 && x >= box.left - 14 && x <= box.left + box.width + 14) {
      const baseline = this.#capBaseline()
      const nearTop = y >= baseline - 30 && y <= baseline + Math.max(18, box.height * 0.35)
      if (nearTop && moved > 0) {
        const centerIndex = Math.round((x - box.left) / CAP_STEP)
        const strength = clamp(moved * 0.16, 0.35, 3.2)
        const removed = brushSnowCap(this.#cap, centerIndex, 7, strength)
        if (removed > 0.4) this.#burst(x, baseline - 2, 2, 60)
      }
    }

    // While dragging, nearby flakes are collected into the snowball.
    if (pointer.down && this.#ball && !this.#ball.flying) {
      const ball = this.#ball
      ball.x = x
      ball.y = y
      const collectRadius = ball.r + 34
      for (const flake of this.#flakes) {
        if (flake.immuneFrames > 0) continue
        const dx = x - flake.x
        const dy = y - flake.y
        if (dx * dx + dy * dy < collectRadius * collectRadius) {
          ball.collected += flake.r * flake.r * 6
          ball.r = snowballRadiusForCollected(ball.collected) || 6
          const fresh = this.#makeFlake()
          fresh.immuneFrames = 50
          Object.assign(flake, fresh)
        }
      }
    }
  }

  #onPointerUp = () => {
    const pointer = this.#pointer
    pointer.down = false
    pointer.vx = 0
    pointer.vy = 0
    this.#front.style.cursor = 'grab'
    const ball = this.#ball
    if (!ball || ball.flying) return
    const velocity = this.#throwVelocity()
    ball.vx = velocity.vx
    ball.vy = velocity.vy
    ball.flying = true
  }

  #onPointerLeave = () => {
    this.#pointer.inside = false
    this.#pointer.x = -999
    this.#pointer.y = -999
  }

  #update(dt: number, time: number): void {
    const wind = windAt(time)
    const capBaseline = this.#capBaseline()
    const box = this.#logoBox

    for (const flake of this.#flakes) {
      if (flake.immuneFrames > 0) flake.immuneFrames -= 1
      const sway = Math.sin(time * 0.001 * flake.swayFreq + flake.phase) * flake.swayAmp
      flake.x += (wind + sway + flake.kickX) * dt
      flake.y += (flake.vy + flake.kickY) * dt
      const decay = Math.exp(-dt * 3.2)
      flake.kickX *= decay
      flake.kickY *= decay

      if (flake.x < -16) flake.x = this.#width + 12
      if (flake.x > this.#width + 16) flake.x = -12

      // Landing on the logo contributes to its snow cap (bigger flakes mostly).
      const overLogo =
        box.width > 0 && flake.x >= box.left && flake.x <= box.left + box.width && flake.y >= capBaseline - flake.r
      if (overLogo && flake.r > 1.5 && Math.random() < 0.55) {
        this.#addCapAt(flake.x, flake.r * 0.22)
        Object.assign(flake, this.#makeFlake())
        continue
      }

      const groundTop = this.#groundTopAt(flake.x)
      if (flake.y >= groundTop - flake.r) {
        this.#addGround(flake.x, flake.r * 0.3)
        Object.assign(flake, this.#makeFlake())
      }
    }

    // Ambient cap growth: a few flakes settle even between landings.
    if (box.width > 0 && Math.random() < 0.12) {
      this.#addCapAt(box.left + Math.random() * box.width, 0.14)
    }

    // Held snowball follows the pointer; a flying one obeys gravity.
    const ball = this.#ball
    if (ball) {
      if (!ball.flying && this.#pointer.down) {
        ball.x = this.#pointer.x
        ball.y = this.#pointer.y
      } else if (ball.flying) {
        ball.vy += GRAVITY * dt
        ball.x += ball.vx * dt
        ball.y += ball.vy * dt
        if (Math.random() < 0.35) this.#burst(ball.x, ball.y + ball.r * 0.4, 1, 26)
        const groundTop = this.#groundTopAt(ball.x)
        const hitGround = ball.y + ball.r >= groundTop
        const hitLogo =
          box.width > 0 &&
          ball.x >= box.left - ball.r &&
          ball.x <= box.left + box.width + ball.r &&
          ball.y + ball.r >= capBaseline &&
          ball.y - ball.r <= box.top + box.height
        if (hitGround || hitLogo) {
          const impactY = hitGround ? groundTop : capBaseline
          this.#burst(ball.x, impactY, 18, 190)
          if (hitGround) this.#addGround(ball.x, ball.r * 0.35)
          else this.#addCapAt(ball.x, ball.r * 0.3)
          this.#ball = null
        } else {
          if (ball.x < ball.r) {
            ball.x = ball.r
            ball.vx = Math.abs(ball.vx) * 0.55
          }
          if (ball.x > this.#width - ball.r) {
            ball.x = this.#width - ball.r
            ball.vx = -Math.abs(ball.vx) * 0.55
          }
          if (ball.y < ball.r) {
            ball.y = ball.r
            ball.vy = Math.abs(ball.vy) * 0.4
          }
        }
      }
    }

    for (let i = this.#bursts.length - 1; i >= 0; i -= 1) {
      const particle = this.#bursts[i]
      particle.life += dt
      if (particle.life >= particle.maxLife) {
        this.#bursts.splice(i, 1)
        continue
      }
      particle.vy += 520 * dt
      particle.x += particle.vx * dt
      particle.y += particle.vy * dt
    }
  }

  #draw(time: number): void {
    const back = this.#backCtx
    const front = this.#frontCtx
    if (!back || !front) return
    back.setTransform(this.#dpr, 0, 0, this.#dpr, 0, 0)
    front.setTransform(this.#dpr, 0, 0, this.#dpr, 0, 0)
    back.clearRect(0, 0, this.#width, this.#height)
    front.clearRect(0, 0, this.#width, this.#height)

    if (this.#background) back.drawImage(this.#background, 0, 0, this.#width, this.#height)

    // Falling snow, far layer first so near flakes pass over them.
    for (const nearPass of [false, true]) {
      for (const flake of this.#flakes) {
        if (flake.near !== nearPass) continue
        const sprite = this.#sprites[flake.r > 2.4 ? 2 : flake.r > 1.5 ? 1 : 0]
        const size = flake.r * (flake.near ? 5 : 4.2)
        back.globalAlpha = flake.alpha
        back.drawImage(sprite, flake.x - size / 2, flake.y - size / 2, size, size)
      }
    }
    back.globalAlpha = 1

    this.#drawGround(back, time)
    this.#drawCap(front, time)

    // Burst particles (impact spray).
    for (const particle of this.#bursts) {
      const t = 1 - particle.life / particle.maxLife
      front.globalAlpha = t * 0.95
      front.fillStyle = '#f8fbff'
      front.beginPath()
      front.arc(particle.x, particle.y, particle.r * (0.5 + t * 0.5), 0, Math.PI * 2)
      front.fill()
    }
    front.globalAlpha = 1

    // Snowball (held or flying) rides the front canvas, over the logo.
    const ball = this.#ball
    if (ball && this.#ballSprite) {
      const size = ball.r * 2.6
      front.drawImage(this.#ballSprite, ball.x - size / 2, ball.y - size / 2, size, size)
      front.fillStyle = 'rgba(255,255,255,0.95)'
      front.beginPath()
      front.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2)
      front.fill()
      front.fillStyle = 'rgba(148,197,255,0.35)'
      front.beginPath()
      front.arc(ball.x - ball.r * 0.25, ball.y - ball.r * 0.3, ball.r * 0.45, 0, Math.PI * 2)
      front.fill()
    }
  }

  #drawGround(ctx: CanvasRenderingContext2D, time: number): void {
    if (this.#ground.length === 0) return
    const gradient = ctx.createLinearGradient(0, this.#height - MAX_GROUND_HEIGHT - 6, 0, this.#height)
    gradient.addColorStop(0, '#f4f9ff')
    gradient.addColorStop(1, '#c9dcf2')
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.moveTo(-4, this.#height)
    for (let i = 0; i < this.#ground.length; i += 1) {
      ctx.lineTo(i * GROUND_STEP, this.#height - (this.#ground[i] ?? 0))
    }
    ctx.lineTo(this.#width + 4, this.#height)
    ctx.closePath()
    ctx.fill()

    // Twinkling ice sparkles resting on the snowfield.
    ctx.fillStyle = '#ffffff'
    for (const sparkle of this.#groundSparkles) {
      const x = sparkle.u * this.#width
      const top = this.#groundTopAt(x)
      if (top < this.#height - 34) continue
      const twinkle = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(time * 0.002 + sparkle.phase), 3)
      ctx.globalAlpha = twinkle * 0.8
      ctx.beginPath()
      ctx.arc(x, top + 3 + (sparkle.phase % 1) * 8, sparkle.size, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  #drawCap(ctx: CanvasRenderingContext2D, time: number): void {
    const box = this.#logoBox
    if (box.width <= 0 || this.#cap.length === 0) return
    const baseline = this.#capBaseline()
    const maxThickness = Math.max(0, ...this.#cap)
    if (maxThickness < 0.4) return

    const gradient = ctx.createLinearGradient(0, baseline - MAX_CAP_THICKNESS, 0, baseline + 4)
    gradient.addColorStop(0, '#ffffff')
    gradient.addColorStop(1, '#d7e7f8')
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.moveTo(box.left, baseline + 3)
    for (let i = 0; i < this.#cap.length; i += 1) {
      const x = box.left + i * CAP_STEP
      ctx.lineTo(x, baseline - (this.#cap[i] ?? 0))
    }
    ctx.lineTo(box.left + (this.#cap.length - 1) * CAP_STEP, baseline + 3)
    ctx.closePath()
    ctx.fill()

    // Rounded clumps where the snow piled deepest.
    ctx.fillStyle = '#ffffff'
    for (let i = 1; i < this.#cap.length - 1; i += 1) {
      const thickness = this.#cap[i] ?? 0
      if (thickness > 5 && thickness >= (this.#cap[i - 1] ?? 0) && thickness >= (this.#cap[i + 1] ?? 0)) {
        ctx.beginPath()
        ctx.arc(box.left + i * CAP_STEP, baseline - thickness, thickness * 0.42, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Soft mounds gathered at the logo's bottom corners ("around its edges").
    const edgeSnow = Math.min(1, maxThickness / MAX_CAP_THICKNESS)
    if (edgeSnow > 0.05) {
      ctx.fillStyle = 'rgba(248,251,255,0.9)'
      for (const cornerX of [box.left + 4, box.left + box.width - 4]) {
        ctx.beginPath()
        ctx.ellipse(cornerX, box.top + box.height - 2, 16 * edgeSnow + 3, 7 * edgeSnow + 1.5, 0, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // Ice sparkles on the cap.
    ctx.fillStyle = '#ffffff'
    for (const sparkle of this.#capSparkles) {
      const column = Math.min(this.#cap.length - 1, Math.floor(sparkle.u * this.#cap.length))
      const thickness = this.#cap[column] ?? 0
      if (thickness < 1.5) continue
      const twinkle = Math.pow(0.5 + 0.5 * Math.sin(time * 0.003 + sparkle.phase), 4)
      ctx.globalAlpha = twinkle
      const x = box.left + column * CAP_STEP
      ctx.beginPath()
      ctx.arc(x, baseline - thickness + 1, sparkle.size * (0.6 + twinkle), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }
}

function amounts(amount: number, distance: number): number {
  return distance === 0 ? amount : amount * 0.45
}
