import { filmSource, resolution, lightMotion } from './films.js'
import { motionClock } from './motion-clock.js'
// Each control has its own small moving part, on the same grid as the B mark.
const glyphs = {
  invite: '<path d="M2 5h20v14H2zM2 5l10 8L22 5M2 19l7-8m6 0 7 8"/>',
  find: '<circle cx="10" cy="10" r="7"/><path class="lens" d="M15 15l6 6" stroke-width="2.4"/><path d="M6 10a4 4 0 0 1 4-4"/>',
  star: '<path d="M12 2l3.1 6.4 7 1-5 5 1.1 7L12 18l-6.2 3.4 1.1-7-5-5 7-1Z"/>',
  wallet:
    '<path d="M17 7V3L5 5Q3 5 3 8v11q0 2 2 2h15V7H4"/><path class="clasp" d="M21 11h-6l-2 3 2 3h6ZM16 14h1"/>',
  reload:
    '<path d="M20 10a8.2 8.2 0 0 0-14-4L3 9m0-6v6h6M4 14a8.2 8.2 0 0 0 14 4l3-3m0 6v-6h-6"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  prev: '<path d="M15 5l-7 7 7 7"/>',
  trend:
    '<g class="trendRise"><path d="M2 18l7-8 4 4 8-10m-7 0h7v7"/><path class="trendPulse" pathLength="100" d="M2 18l7-8 4 4 8-10"/></g><path class="baseline" d="M3 21h18"/>',
  index:
    '<circle cx="12" cy="12" r="8.7"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/><g class="rotor"><path d="M16 8l-2 6-6 2 2-6Z"/><path fill="currentColor" d="M16 8l-2 6-4-4Z"/></g>',
  create:
    '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/><path class="rotor" d="M12 6v12M6 12h12" stroke-width="2"/>',
  dashboard:
    '<path d="M2 15l10 5 10-5"/><path class="sheet" d="M2 11l10 5 10-5"/><path class="sheet top" d="M2 7l10 5 10-5-10-5Z"/>',
  faq: '<path d="M3 4h18v13h-9l-5 4v-4H3Z"/><path class="query" d="M9.5 9a2.5 2.3 0 1 1 3.5 2l-1 .6v.8M12 14v.3" stroke-width="1.8"/>',
  docs: '<path d="M5 3h10l4 4v14H5Z M14 3v5h5"/><path class="ink" d="M8 11h8M8 14h8M8 17h5"/>',
  arrow: '<path d="M3 12h16M13 5l7 7-7 7"/>',
}
export const symbolFor = (key) =>
  `<svg class="signalGlyph" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyphs[key]}</svg>`
export function highlight(element) {
  element.onpointermove = (e) => {
    if (
      e.pointerType === 'touch' ||
      document.documentElement.classList.contains('still')
    )
      return
    const r = element.getBoundingClientRect()
    element.style.setProperty('--cursorX', e.clientX - r.left + 'px')
    element.style.setProperty('--cursorY', e.clientY - r.top + 'px')
  }
}
// A single canvas, two levels of detail. Draw only the peripheral field on work pages.
export function backdrop() {
  const canvas = document.createElement('canvas')
  canvas.id = 'signalField'
  canvas.setAttribute('aria-hidden', 'true')
  const wake = document.createElement('video')
  wake.id = 'skyFilm'
  wake.setAttribute('aria-hidden', 'true')
  wake.preload = 'none'
  wake.loop = wake.muted = wake.playsInline = true
  let wakeTier = 0
  wake.addEventListener('error', () => {
    if (lightMotion || !wakeTier || wakeTier === 2160) return
    wakeTier = 2160
    wake.src = wake.dataset.src = filmSource('wake', 2160)
    syncFilm(wake, home && !quiet)
  })
  document.body.prepend(wake, canvas)
  let orbit,
    inView = false
  const sight = new IntersectionObserver(([entry]) => {
    if (entry.target !== orbit) return
    inView = entry.isIntersecting
    syncFilm(orbit, inView && !quiet)
  })
  function syncFilm(video, play) {
    if (!video) return
    if (video === orbit && document.documentElement.matches('.arriving'))
      play = false
    if (!play) {
      video.pause()
      return
    }
    if (video === wake && (lightMotion || document.documentElement.matches('.arriving'))) return
    if (!video.src) video.src = video.dataset.src
    video.muted = true
    video.play().catch(() => {})
  }
  function observeFilm() {
    const next = document.querySelector('.orbitFilm')
    if (next === orbit) return
    sight.disconnect()
    orbit?.pause()
    orbit = next
    inView = false
    if (orbit) sight.observe(orbit)
  }
  new MutationObserver(observeFilm).observe(document.querySelector('#app'), {
    childList: true,
  })
  const point = { x: 0.5, y: 0.5, strength: 0, tx: 0.5, ty: 0.5, power: 0 }
  function track(e) {
    if (quiet || document.documentElement.classList.contains('arriving')) return
    point.tx = e.clientX / w
    point.ty = e.clientY / h
    point.power = 1
  }
  addEventListener('pointermove', track, { passive: true })
  addEventListener('pointerdown', track, { passive: true })
  addEventListener('pointerout', (e) => {
    if (!e.relatedTarget) point.power = 0
  })
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  let w,
    h,
    home,
    frame,
    elapsed,
    t = 0,
    gradients,
    bleedX,
    bleedY,
    quiet
  const sin = Math.sin,
    cos = Math.cos
  const lights = Array.from({ length: 96 }, (_, i) => [
    (i * 0.618034) % 1,
    (i * 0.347296) % 1,
    i % 7 === 0,
  ])
  function configure() {
    w = canvas.clientWidth
    h = canvas.clientHeight
    const scale = devicePixelRatio || 1
    // Fit the original film within its decoded pixels, including on HiDPI.
    const portrait = h > w
    const targetWidth = portrait ? h : w
    const targetHeight = portrait ? w : h
    const tier = resolution(targetWidth, targetHeight)
    if (tier > wakeTier) {
      wakeTier = tier
      wake.dataset.src = filmSource('wake', tier)
      if (wake.src) {
        wake.src = wake.dataset.src
        syncFilm(wake, home && !quiet)
      }
    }
    const filmScale = Math.min(
      tier / (2160 * scale),
      Math.max((targetWidth + 40) / 3840, (targetHeight + 40) / 2160),
    )
    bleedX = Math.min(
      18,
      Math.max(0, ((portrait ? 2160 : 3840) * filmScale - w) / 2),
    )
    bleedY = Math.min(
      15,
      Math.max(0, ((portrait ? 3840 : 2160) * filmScale - h) / 2),
    )
    wake.style.width = 3840 * filmScale + 'px'
    wake.style.height = 2160 * filmScale + 'px'
    wake.style.rotate = portrait ? '90deg' : '0deg'
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    home = document.body.dataset.page === 'home'
    gradients = [0, 1].map((band) => {
      const glow = ctx.createLinearGradient(0, 0, w, 0)
      const hue = band ? '111,244,203' : '115,183,212'
      for (const [stop, k] of [
        [0, 1],
        [0.16, 0.65],
        [0.43, 0.18],
        [0.74, 0.43],
        [1, 1],
      ]) {
        const a = home ? k : Math.pow(Math.abs(stop * 2 - 1), 6)
        glow.addColorStop(
          stop,
          'rgba(' + hue + ',' + a * (band ? 0.32 : 0.19) + ')',
        )
      }

      return glow
    })
  }
  function draw() {
    ctx.clearRect(0, 0, w, h)
    point.power *= 0.977
    point.strength += (point.power - point.strength) * 0.095
    point.x += (point.tx - point.x) * 0.09
    point.y += (point.ty - point.y) * 0.09
    const power = quiet ? 0 : point.strength
    const dx = (point.x - 0.5) * power,
      dy = (point.y - 0.5) * power
    const small = w < 761
    if (power > 0.004 && home) {
      const x = point.x * w,
        y = point.y * h,
        r = Math.min(240, w * 0.36)
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r)
      glow.addColorStop(0, '#47edc474')
      glow.addColorStop(1, '#28979800')
      ctx.globalAlpha = power
      ctx.fillStyle = glow
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
    }
    if (!home)
      canvas.style.transform =
        'translate3d(' + dx * 15 + 'px,' + dy * 12 + 'px,0)'
    wake.style.translate =
      'calc(-50% + ' +
      Math.round(dx * bleedX * 2) +
      'px) calc(-50% + ' +
      Math.round(dy * bleedY * 2) +
      'px)'
    if (home) {
      canvas.style.transform = ''
      if (orbit)
        orbit.style.transform =
          'perspective(850px) rotateX(' +
          -dy * 8 +
          'deg) rotateY(' +
          dx * 11 +
          'deg)'
    }
    const near = 1 - 0.74 * Math.min(1, scrollY / Math.max(1, h * 0.75))
    ctx.globalAlpha = home ? near * (small ? 0.62 : 1) : 0.42
    const tick = t * 0.38
    for (const [u, v, warm] of lights) {
      if (!home && u > 0.11 && u < 0.89) continue
      const x = Math.round(u * w + dx * (warm ? 42 : 20)),
        y = Math.round(v * h + dy * (warm ? 42 : 20))
      ctx.fillStyle = warm ? '#ff986e99' : '#93ffdd52'
      const z = 1 + sin(u * 128 + tick * 2)
      if (z > 1.77) {
        ctx.fillRect(x - 3, y, 7, 1)
        ctx.fillRect(x, y - 3, 1, 7)
      } else ctx.fillRect(x, y, z, z)
    }
    const lanes = home ? 3 : 8
    const step = Math.max(8, Math.ceil(w / 94))
    const phase = t * 0.115
    for (let band = 0; band < 2; band++) {
      const glow = gradients[band]
      const at = (x, f) => {
        const u = x / w
        const y =
          (small ? 0.098 : 0.13) +
          0.063 * sin(6.3 * u + phase + 2.3 * f) +
          0.06 * cos(4.7 * u - phase * 1.23 + 3.4 * f) +
          0.105 * (f - 0.5)
        const bend =
          (point.y - 0.5) *
          power *
          90 *
          Math.exp(-((u - point.x) ** 2) * 22) *
          (f + 0.3)
        return (
          bend +
          (band
            ? h * (1 - y - 0.022 * sin(15 * u + phase * 2 + f * 3))
            : h * (y - 0.055))
        )
      }
      ctx.save()
      ctx.lineWidth = 0.75
      ctx.strokeStyle = glow
      ctx.beginPath()
      for (let i = 0; i < lanes; i++) {
        const f = i / (lanes - 1)
        for (let x = 0; x < w + step; x += step) {
          const y = at(x, f)
          if (x === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
      }
      ctx.stroke()
      if (home)
        for (let i = 0; i < lanes; i++) {
          const f = i / (lanes - 1)
          const u =
            (t * (0.043 + i * 0.006) + i * 0.281 + 0.063 + band * 0.28) % 1
          const x = w * (band ? u : 1 - u),
            y = at(x, f),
            rgb = i === 2 ? '253,136,76' : '143,255,222'
          const x0 = x + (band ? -1 : 1) * Math.min(w * 0.13, 140)
          const tail = ctx.createLinearGradient(x0, 0, x, 0)
          tail.addColorStop(0, 'rgba(' + rgb + ',0)')
          tail.addColorStop(1, 'rgba(' + rgb + ',.82)')
          ctx.strokeStyle = tail
          ctx.lineWidth = 1.4
          ctx.beginPath()
          for (let j = 0; j <= 20; j++) {
            let a = x0 + ((x - x0) * j) / 20
            ctx.lineTo(a, at(a, f))
          }
          ctx.stroke()
          const rad = ctx.createRadialGradient(x, y, 0, x, y, 13)
          rad.addColorStop(0, 'rgba(' + rgb + ',.55)')
          rad.addColorStop(1, 'rgba(' + rgb + ',0)')
          ctx.fillStyle = rad
          ctx.fillRect(x - 13, y - 13, 26, 26)
          ctx.fillStyle = 'rgb(' + rgb + ')'
          ctx.fillRect(x - 1.5, y - 1.5, 3, 3)
        }
      ctx.restore()
    }
  }
  function cycle(now) {
    if (quiet || document.documentElement.matches('.arriving')) return
    const dt = elapsed(now)
    if (dt !== null) {
      t += dt / 1000
      draw()
    }
    frame = requestAnimationFrame(cycle)
  }
  function sync() {
    cancelAnimationFrame(frame)
    if (document.documentElement.classList.contains('preImpact')) {
      quiet = true
      return
    }
    if (!wake.poster) wake.poster = __WAKE_POSTER__
    quiet = document.hidden || document.body.hasAttribute('data-edition') ||
      document.documentElement.classList.contains('still')
    elapsed = motionClock()
    if (!document.hidden) {
      configure()
      draw()
    }
    observeFilm()
    syncFilm(wake, !lightMotion && !quiet && home && !document.documentElement.matches('.arriving'))
    syncFilm(orbit, !quiet && inView)
    if (!lightMotion && !quiet && !document.documentElement.matches('.arriving'))
      frame = requestAnimationFrame(cycle)
  }
  const observer = new MutationObserver(sync)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  })
  observer.observe(document.body, {
    attributes: true,
    attributeFilter: ['data-page', 'data-edition'],
  })
  addEventListener('resize', sync)
  document.addEventListener('visibilitychange', sync)
  sync()
}
