/**
 * Light-mode premium loader: a peaceful spring-morning scene, deliberately
 * unrelated to the winter canvas. Warm ivory sky, a low sun with slowly
 * breathing light rays, drifting golden pollen, falling leaves, soft green
 * hills — and around the logo, a ring of golden particles that continuously
 * gathers and orbits like a halo of first light. That orbiting ring plus the
 * halo pulse behind the lettering is the loading indicator.
 *
 * Pointer movement stirs the pollen (gentle repulsion + a small sparkle
 * trail), so the scene still feels alive on touch devices without requiring
 * interaction. Single canvas behind the HTML logo; no React state is touched.
 */

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

interface Pollen {
  x: number
  y: number
  r: number
  phase: number
  speedY: number
  swayAmp: number
  swayFreq: number
  gold: boolean
  kickX: number
  kickY: number
}

interface Leaf {
  x: number
  y: number
  size: number
  rot: number
  vrot: number
  vy: number
  phase: number
  swayAmp: number
  hue: number
}

interface Sparkle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  r: number
}

function makeGlowSprite(size: number, inner: string, mid: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    gradient.addColorStop(0, inner)
    gradient.addColorStop(0.4, mid)
    gradient.addColorStop(1, 'rgba(255,220,150,0)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, size, size)
  }
  return canvas
}

export class MorningScene {
  #canvas: HTMLCanvasElement
  #logo: HTMLElement
  #ctx: CanvasRenderingContext2D | null
  #coarse: boolean

  #raf = 0
  #lastTime = 0
  #destroyed = false
  #width = 0
  #height = 0
  #dpr = 1
  #background: HTMLCanvasElement | null = null
  #goldSprite: HTMLCanvasElement
  #softSprite: HTMLCanvasElement

  #pollen: Pollen[] = []
  #leaves: Leaf[] = []
  #sparkles: Sparkle[] = []
  #logoBox = { left: 0, top: 0, width: 0, height: 0 }
  #sunX = 0
  #sunY = 0
  #pointer = { x: -999, y: -999 }

  #resizeObserver: ResizeObserver | null = null
  #measureTimer: ReturnType<typeof setTimeout> | undefined

  constructor(canvas: HTMLCanvasElement, logo: HTMLElement, coarse: boolean) {
    this.#canvas = canvas
    this.#logo = logo
    this.#coarse = coarse
    this.#ctx = canvas.getContext('2d')
    this.#goldSprite = makeGlowSprite(64, 'rgba(255,214,120,0.95)', 'rgba(255,190,90,0.35)')
    this.#softSprite = makeGlowSprite(128, 'rgba(255,240,200,0.9)', 'rgba(255,214,140,0.28)')
  }

  start(): void {
    if (!this.#ctx) return
    this.#canvas.style.touchAction = 'none'
    this.#resize()
    this.#measureLogo()

    if (typeof ResizeObserver !== 'undefined') {
      this.#resizeObserver = new ResizeObserver(() => {
        this.#resize()
        this.#measureLogo()
      })
      if (this.#canvas.parentElement) this.#resizeObserver.observe(this.#canvas.parentElement)
      this.#resizeObserver.observe(this.#logo)
    } else {
      window.addEventListener('resize', this.#onWindowResize)
    }
    const target = this.#canvas.parentElement ?? this.#canvas
    target.addEventListener('pointermove', this.#onPointerMove, { passive: true })
    target.addEventListener('pointerdown', this.#onPointerMove, { passive: true })
    target.addEventListener('pointerleave', this.#onPointerLeave)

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
    const target = this.#canvas.parentElement ?? this.#canvas
    target.removeEventListener('pointermove', this.#onPointerMove)
    target.removeEventListener('pointerdown', this.#onPointerMove)
    target.removeEventListener('pointerleave', this.#onPointerLeave)
  }

  #onWindowResize = () => {
    this.#resize()
    this.#measureLogo()
  }

  #resize(): void {
    const parent = this.#canvas.parentElement
    const width = parent?.clientWidth ?? window.innerWidth
    const height = parent?.clientHeight ?? window.innerHeight
    if (!width || !height) return
    this.#dpr = Math.min(window.devicePixelRatio || 1, this.#coarse ? 1.5 : 2)
    this.#width = width
    this.#height = height
    this.#canvas.width = Math.round(width * this.#dpr)
    this.#canvas.height = Math.round(height * this.#dpr)
    this.#sunX = width * 0.14
    this.#sunY = Math.min(120, height * 0.15)
    this.#buildBackground()
    this.#seedParticles()
  }

  #measureLogo(): void {
    const containerRect = this.#canvas.getBoundingClientRect()
    const rect = this.#logo.getBoundingClientRect()
    if (!rect.width || !containerRect.width) return
    this.#logoBox = {
      left: rect.left - containerRect.left,
      top: rect.top - containerRect.top,
      width: rect.width,
      height: rect.height,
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
    sky.addColorStop(0, '#fff7e6')
    sky.addColorStop(0.5, '#fdfbef')
    sky.addColorStop(0.8, '#eef6fb')
    sky.addColorStop(1, '#e7f3e9')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, w, h)

    // Warm dawn wash around the sun.
    const wash = ctx.createRadialGradient(this.#sunX, this.#sunY, 0, this.#sunX, this.#sunY, Math.max(w, h) * 0.8)
    wash.addColorStop(0, 'rgba(255,209,120,0.35)')
    wash.addColorStop(0.45, 'rgba(255,224,160,0.12)')
    wash.addColorStop(1, 'rgba(255,224,160,0)')
    ctx.fillStyle = wash
    ctx.fillRect(0, 0, w, h)

    // Sun disc + halo.
    const halo = ctx.createRadialGradient(this.#sunX, this.#sunY, 6, this.#sunX, this.#sunY, 110)
    halo.addColorStop(0, 'rgba(255,214,120,0.55)')
    halo.addColorStop(1, 'rgba(255,214,120,0)')
    ctx.fillStyle = halo
    ctx.beginPath()
    ctx.arc(this.#sunX, this.#sunY, 110, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#ffdf9e'
    ctx.beginPath()
    ctx.arc(this.#sunX, this.#sunY, 34, 0, Math.PI * 2)
    ctx.fill()

    // Layered spring hills.
    const hill = (baseY: number, amp: number, color: string, seed: number) => {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.moveTo(0, h)
      for (let x = 0; x <= w; x += 40) {
        ctx.lineTo(x, baseY + Math.sin(x * 0.009 + seed) * amp + Math.sin(x * 0.0035 + seed * 2.1) * amp * 1.4)
      }
      ctx.lineTo(w, h)
      ctx.closePath()
      ctx.fill()
    }
    hill(h * 0.84, 10, 'rgba(168,216,150,0.35)', 2.2)
    hill(h * 0.9, 8, 'rgba(130,196,128,0.4)', 5.4)

    this.#background = canvas
  }

  #makePollen(randomY = false): Pollen {
    return {
      x: Math.random() * this.#width,
      y: randomY ? Math.random() * this.#height : this.#height + 10,
      r: 0.8 + Math.random() * 1.9,
      phase: Math.random() * Math.PI * 2,
      speedY: 5 + Math.random() * 14,
      swayAmp: 8 + Math.random() * 20,
      swayFreq: 0.35 + Math.random() * 0.7,
      gold: Math.random() < 0.72,
      kickX: 0,
      kickY: 0,
    }
  }

  #makeLeaf(randomY = false): Leaf {
    return {
      x: Math.random() * this.#width,
      y: randomY ? Math.random() * this.#height : -24,
      size: 9 + Math.random() * 11,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 1.6,
      vy: 16 + Math.random() * 22,
      phase: Math.random() * Math.PI * 2,
      swayAmp: 14 + Math.random() * 26,
      hue: Math.random(),
    }
  }

  #seedParticles(): void {
    const pollenTarget = Math.round(clamp((this.#width * this.#height) / (this.#coarse ? 26000 : 17000), 46, 130))
    while (this.#pollen.length < pollenTarget) this.#pollen.push(this.#makePollen(true))
    this.#pollen.length = pollenTarget

    const leafTarget = this.#coarse ? 9 : 15
    while (this.#leaves.length < leafTarget) this.#leaves.push(this.#makeLeaf(true))
    this.#leaves.length = leafTarget
  }

  #relativePoint(event: PointerEvent): { x: number; y: number } {
    const rect = this.#canvas.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  #onPointerMove = (event: PointerEvent) => {
    const { x, y } = this.#relativePoint(event)
    const previousX = this.#pointer.x
    const previousY = this.#pointer.y
    this.#pointer.x = x
    this.#pointer.y = y

    for (const particle of this.#pollen) {
      const dx = particle.x - x
      const dy = particle.y - y
      const distance = Math.hypot(dx, dy)
      if (distance < 85 && distance > 0.01) {
        const force = (1 - distance / 85) * 90
        particle.kickX += (dx / distance) * force
        particle.kickY += (dy / distance) * force * 0.75
      }
    }

    // A faint trail of light where the pointer travelled.
    if (previousX > -100 && Math.random() < 0.6 && this.#sparkles.length < 90) {
      this.#sparkles.push({
        x: (previousX + x) / 2 + (Math.random() - 0.5) * 14,
        y: (previousY + y) / 2 + (Math.random() - 0.5) * 14,
        vx: (Math.random() - 0.5) * 24,
        vy: -12 - Math.random() * 26,
        life: 0,
        maxLife: 0.6 + Math.random() * 0.7,
        r: 0.9 + Math.random() * 1.7,
      })
    }
  }

  #onPointerLeave = () => {
    this.#pointer.x = -999
    this.#pointer.y = -999
  }

  #update(dt: number, time: number): void {
    for (const particle of this.#pollen) {
      const sway = Math.sin(time * 0.001 * particle.swayFreq + particle.phase) * particle.swayAmp
      particle.x += (sway * 0.55 + particle.kickX) * dt
      particle.y -= particle.speedY * dt
      particle.y += particle.kickY * dt
      particle.kickX *= Math.exp(-dt * 2.6)
      particle.kickY *= Math.exp(-dt * 2.6)
      if (particle.y < -14) Object.assign(particle, this.#makePollen())
      if (particle.x < -16) particle.x = this.#width + 12
      if (particle.x > this.#width + 16) particle.x = -12
    }

    for (const leaf of this.#leaves) {
      leaf.y += leaf.vy * dt
      leaf.x += Math.sin(time * 0.001 * 0.7 + leaf.phase) * leaf.swayAmp * dt
      leaf.rot += leaf.vrot * dt
      if (leaf.y > this.#height + 26) Object.assign(leaf, this.#makeLeaf())
      if (leaf.x < -26) leaf.x = this.#width + 20
      if (leaf.x > this.#width + 26) leaf.x = -20
    }

    for (let i = this.#sparkles.length - 1; i >= 0; i -= 1) {
      const sparkle = this.#sparkles[i]
      sparkle.life += dt
      if (sparkle.life >= sparkle.maxLife) {
        this.#sparkles.splice(i, 1)
        continue
      }
      sparkle.x += sparkle.vx * dt
      sparkle.y += sparkle.vy * dt
    }
  }

  #drawLeaf(ctx: CanvasRenderingContext2D, leaf: Leaf): void {
    const size = leaf.size
    ctx.save()
    ctx.translate(leaf.x, leaf.y)
    ctx.rotate(leaf.rot)
    const color =
      leaf.hue < 0.45
        ? 'rgba(108,178,96,0.75)'
        : leaf.hue < 0.8
          ? 'rgba(146,198,105,0.7)'
          : 'rgba(222,184,92,0.72)'
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, -size / 2)
    ctx.bezierCurveTo(size * 0.55, -size * 0.18, size * 0.5, size * 0.3, 0, size / 2)
    ctx.bezierCurveTo(-size * 0.5, size * 0.3, -size * 0.55, -size * 0.18, 0, -size / 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(70,120,60,0.35)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, -size / 2)
    ctx.lineTo(0, size / 2)
    ctx.stroke()
    ctx.restore()
  }

  #draw(time: number): void {
    const ctx = this.#ctx
    if (!ctx) return
    ctx.setTransform(this.#dpr, 0, 0, this.#dpr, 0, 0)
    ctx.clearRect(0, 0, this.#width, this.#height)
    if (this.#background) ctx.drawImage(this.#background, 0, 0, this.#width, this.#height)

    // Slow-breathing sun rays fanning from the sun.
    const breathe = 0.5 + 0.5 * Math.sin(time * 0.0004)
    ctx.save()
    ctx.translate(this.#sunX, this.#sunY)
    ctx.rotate(Math.sin(time * 0.00005) * 0.035)
    ctx.fillStyle = `rgba(255,206,110,${0.045 + breathe * 0.035})`
    for (let i = 0; i < 5; i += 1) {
      ctx.save()
      ctx.rotate(i * 0.42 + Math.sin(time * 0.0003 + i) * 0.02)
      ctx.beginPath()
      ctx.moveTo(26, -9)
      ctx.lineTo(Math.max(this.#width, this.#height) * 0.85, -34)
      ctx.lineTo(Math.max(this.#width, this.#height) * 0.85, 30)
      ctx.lineTo(26, 12)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }
    ctx.restore()

    // Leaves behind the pollen so the light stays on top.
    for (const leaf of this.#leaves) this.#drawLeaf(ctx, leaf)

    // Golden pollen with a soft glow, twinkling as it drifts upward.
    for (const particle of this.#pollen) {
      const twinkle = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(time * 0.0016 + particle.phase), 2)
      if (particle.gold) {
        const glowSize = particle.r * 7
        ctx.globalAlpha = twinkle * 0.75
        ctx.drawImage(this.#goldSprite, particle.x - glowSize / 2, particle.y - glowSize / 2, glowSize, glowSize)
      }
      ctx.globalAlpha = twinkle
      ctx.fillStyle = particle.gold ? '#e8b64c' : '#9fc98a'
      ctx.beginPath()
      ctx.arc(particle.x, particle.y, particle.r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1

    this.#drawHalo(ctx, time)

    // Pointer sparkle trail.
    for (const sparkle of this.#sparkles) {
      const t = 1 - sparkle.life / sparkle.maxLife
      ctx.globalAlpha = t * 0.9
      ctx.fillStyle = '#f2c14e'
      ctx.beginPath()
      ctx.arc(sparkle.x, sparkle.y, sparkle.r * t + 0.3, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  /** The gathering-ring loading indicator around the logo. */
  #drawHalo(ctx: CanvasRenderingContext2D, time: number): void {
    const box = this.#logoBox
    if (box.width <= 0) return
    const centerX = box.left + box.width / 2
    const centerY = box.top + box.height / 2
    const baseRadiusX = box.width / 2 + 34
    const baseRadiusY = box.height / 2 + 26
    const breathe = Math.sin(time * 0.0011)

    // Warm halo glow behind the lettering, gently pulsing.
    const glowSize = Math.max(baseRadiusX, baseRadiusY) * (2.5 + breathe * 0.18)
    ctx.globalAlpha = 0.5 + breathe * 0.12
    ctx.drawImage(this.#softSprite, centerX - glowSize / 2, centerY - glowSize / 2, glowSize, glowSize * 0.72)
    ctx.globalAlpha = 1

    // Faint gathering guide ring.
    ctx.strokeStyle = 'rgba(210,160,60,0.28)'
    ctx.lineWidth = 1.4
    ctx.setLineDash([2, 9])
    ctx.lineDashOffset = -time * 0.02
    ctx.beginPath()
    ctx.ellipse(centerX, centerY, baseRadiusX + breathe * 5, baseRadiusY + breathe * 4, 0, 0, Math.PI * 2)
    ctx.stroke()
    ctx.setLineDash([])

    // Orbiting golden particles — the ring the eye follows while loading.
    const followers = 22
    for (let i = 0; i < followers; i += 1) {
      const angle = (i / followers) * Math.PI * 2 + time * 0.00042
      const radiusWobble = Math.sin(time * 0.0013 + i * 1.7) * 7
      const x = centerX + Math.cos(angle) * (baseRadiusX + radiusWobble)
      const y = centerY + Math.sin(angle) * (baseRadiusY + radiusWobble * 0.7)
      const size = 5.5 + Math.sin(time * 0.002 + i * 2.3) * 1.6
      ctx.globalAlpha = 0.75
      ctx.drawImage(this.#goldSprite, x - size, y - size, size * 2, size * 2)
      ctx.fillStyle = '#dfa93e'
      ctx.beginPath()
      ctx.arc(x, y, 1.7, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }
}
