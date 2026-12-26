import {motionClock} from './motion-clock.js'
// The poster mark is drawn on a 900 × 290 grid. Its six letters expand
// together to fill the vertical rail, independent of the font load.
export const mark = `<svg viewBox="0 0 900 290" preserveAspectRatio="none" aria-hidden="true">
<path fill="currentColor" fill-rule="evenodd" d="
M0 2H78Q134 2 134 59V97Q134 131 105 140Q139 148 139 187V230Q139 288 79 288H0Z
M60 52V116H67Q77 116 77 104V65Q77 52 67 52Z M60 167V238H68Q79 238 79 225V180Q79 167 68 167Z
M150 2H211V225Q211 240 220 240Q229 240 229 225V2H290V224Q290 290 220 290Q150 290 150 225Z
M304 2H376Q445 2 445 72V218Q445 288 376 288H304Z M365 53V237H371Q383 237 383 222V68Q383 53 371 53Z
M603 112H541V66Q541 51 531 51Q521 51 521 66V226Q521 240 531 240Q542 240 542 226V181H529V132H603V288H570L563 267Q549 290 517 290Q459 290 459 225V69Q459 0 531 0Q603 0 603 69Z
M618 2H744V57H680V112H739V167H680V233H744V288H618Z
M755 2H900V57H859V288H797V57H755Z"/></svg>`

export const landscape = (
  sun = false,
) => `<div aria-hidden="true" class="land ${sun ? 'sun' : 'dunes'}"><div class="aura"></div><i class="meteor"></i><i class="limb"></i><i class="glint"></i><svg class="crest" viewBox="0 0 1400 1120" preserveAspectRatio="none">
<defs><linearGradient id="ray-${sun}" x1="0" x2="1"><stop stop-color="#ff3211" stop-opacity="0"/><stop offset=".38" stop-color="#ff6b16"/><stop offset=".5" stop-color="#ffe5a4"/><stop offset=".75" stop-color="#ff3b09"/><stop offset="1" stop-color="#ff2e03" stop-opacity="0"/></linearGradient></defs>
<path id="trail-${sun}" d="${sun ? 'M0 784 Q100 820 209 800 C432 763 617 720 769 724 S1100 755 1400 847' : 'M0 823 Q135 859 230 831 C405 798 628 754 770 759 S1160 810 1400 874'}" fill="none" pathLength="100" stroke="url(#ray-${sun})"/>
<use href="#trail-${sun}" />
</svg><canvas class="wind"></canvas></div>`

export const proofSeal = `<svg class="seal" viewBox="0 0 200 200" aria-hidden="true">
<circle cx="100" cy="100" r="98" fill="#fa230e"/>
<circle cx="100" cy="100" r="90" stroke="currentColor" stroke-width="4" stroke-dasharray="1 4" fill="none"/>
<path fill="currentColor" d="M45 80L63 62H155L137 80ZM45 91H137L155 109H63ZM45 138L63 120H155L137 138Z"/></svg>`

const root = document.documentElement
const preference = matchMedia('(prefers-reduced-motion: reduce)')
let paused = preference.matches,
  cleanup = () => {},
  open = true
open = !document.hidden
function setMotion() {
  root.classList.toggle('still', paused)
}
preference.addEventListener('change', () => {
  paused = preference.matches
  setMotion()
  animateScene()
})
setMotion()
document.addEventListener('visibilitychange', () => {
  open = !document.hidden
  root.classList.toggle('sleeping', !open)
  animateScene()
})
// Render only the lower strip of the landscape. Dust runs along each ridge
// in shallow arcs, with an independent wind speed per depth layer.
export function animateScene() {
  cleanup()
  cleanup = () => {}
  if (paused || !open) return
  const canvases = [...document.querySelectorAll('canvas.wind')]
  if (!canvases.length) return
  let frame,
    update = motionClock(),
    time = 0,
    dx = 0,
    target = 0
  const scenes = canvases.map((c) => {
    const ctx = c.getContext('2d')
    const sun = c.parentElement.classList.contains('sun')
    const dust = Array.from({ length: 146 }, () => [
      Math.random(),
      Math.random(),
      Math.random(),
      Math.random(),
    ])
    function resize() {
      c.width = Math.min(1450, Math.ceil(c.clientWidth * 1.15))
      c.height = Math.min(670, Math.ceil(c.clientHeight * 1.15))
    }
    const observer = new ResizeObserver(resize)
    observer.observe(c)
    return {
      c,
      ctx,
      sun,
      dust,
      observer,
      glint: c.parentElement.querySelector('.glint'),
      visible: false,
    }
  })
  const targets = scenes
  let alive = true
  const io = new IntersectionObserver((entries) => {
    if (!alive) return
    for (const entry of entries) {
      targets.find((s) => s.c === entry.target).visible = entry.isIntersecting
      const layer = entry.target.closest('.land') || entry.target
      layer.classList.toggle('offscreen', !entry.isIntersecting)
    }
    if (!frame) frame = requestAnimationFrame(tick)
  })
  targets.forEach((s) => io.observe(s.c))
  function tick(ms) {
    frame = 0
    if (!alive || !targets.some((s) => s.visible)) return
    frame = requestAnimationFrame(tick)
    const elapsed = update(ms)
    if (elapsed === null) return
    time += elapsed / 1000
    dx += (target - dx) * (1 - Math.exp(-elapsed / 310))
    for (const { c, ctx: g, sun, dust, glint, visible } of scenes) {
      if (!visible) continue
      const w = c.width,
        h = c.height
      g.clearRect(0, 0, w, h)
      const light = 0.53 + 0.36 * dx + 0.18 * Math.sin(time * 0.62)
      const yLight = crestHeight(light, sun, false)
      glint.style.transform =
        'translate(' +
        ((light - 0.11) / 0.22) * 100 +
        '%, ' +
        (yLight * 12.5 * 100 - 50) +
        '%) rotate(' +
        (light - 0.55) * 48 +
        'deg)'
      glint.style.opacity = String(
        0.46 + 0.22 * Math.sin(time * 2) + Math.abs(target - dx) * 0.4,
      )
      // Thin curved ribbons of wind. Track the two independently lit dune ridges.
      g.lineWidth = 1
      for (let j = 0; j < 11; j++) {
        const t = (time * (0.046 + j * 0.0016) + j * 0.376 + dx * 0.06) % 1
        const x = 1.3 * t - 0.15
        const y0 =
          crestHeight(x, sun, j % 2) -
          0.025 * (j % 3) -
          0.05 * Math.sin(t * Math.PI)
        g.strokeStyle = j % 2 ? '#ffa749' : '#ff5025'
        g.globalAlpha =
          (0.14 + 0.14 * Math.sin(time * 1.65 + j)) * Math.sin(t * Math.PI)
        g.beginPath()
        for (let k = 0; k <= 16; k++) {
          const u = k / 16,
            px = x - u * (0.035 + j * 0.003)
          const py =
            y0 +
            (crestHeight(px, sun, j % 2) - crestHeight(x, sun, j % 2)) +
            0.018 * Math.sin(u * 4 + j + time) * u
          g.lineTo(px * w, py * h)
        }
        g.stroke()
      }
      for (const [a, b, z, q] of dust) {
        const x = (a + time * (0.007 + z * 0.024) + 1 + dx * 0.018 * z) % 1
        const ridge = crestHeight(x, sun, q > 0.54)
        const lift = Math.sin(time * (0.7 + z) + a * 59)
        const y = ridge - 0.22 * b * b - 0.04 * lift + z * 0.025
        g.fillStyle = q < 0.52 ? '#ff4d15' : '#ffbe79'
        g.globalAlpha =
          (0.12 + 0.57 * z) *
          (0.5 + 0.5 * lift) *
          Math.min(1, x * 10, (1 - x) * 10)
        g.fillRect(w * x, h * y, 1 + q * q * 2, 0.5 + z)
      }
    }
  }
  const point = (ev) => {
    target = ev.clientX / innerWidth - 0.5
  }
  addEventListener('pointermove', point, { passive: true })
  cleanup = () => {
    alive = false
    io.disconnect()
    cancelAnimationFrame(frame)
    removeEventListener('pointermove', point)
    scenes.forEach((s) => {
      s.observer.disconnect()
      s.ctx.clearRect(0, 0, s.c.width, s.c.height)
    })
  }
}

export function chartInteraction(values, format) {
  const svg = document.querySelector('.graph')
  if (!svg || values.length < 2) return
  const plot = svg.parentNode,
    tip = plot.querySelector('output')
  const coordinates = svg.querySelector('polyline').points
  let i = values.length - 1
  function show(index) {
    i = Math.min(values.length - 1, Math.max(0, index))
    const pt = coordinates.getItem(i)
    plot.style.setProperty('--x', (pt.x / 560) * 100 + '%')
    plot.style.setProperty('--y', (pt.y / 155) * 100 + '%')
    tip.textContent = format(values[i])
    plot.classList.add('tracking')
  }
  plot.onpointermove = (event) => {
    const rect = svg.getBoundingClientRect()
    show(
      Math.round(
        ((event.clientX - rect.left) / rect.width) * (values.length - 1),
      ),
    )
  }
  plot.onpointerleave = plot.onblur = () => plot.classList.remove('tracking')
  plot.onfocus = () => show(i)
  plot.onkeydown = (event) => {
    if (['ArrowRight', 'ArrowLeft'].includes(event.key)) {
      event.preventDefault()
      show(i + (event.key === 'ArrowRight' ? 1 : -1))
    }
  }
}

// Normalized heights within the lower half of the artboard.
function crestHeight(x, sun, far) {
  const mid = far ? 0.8 : 0.55
  return (
    (sun ? 0 : 0.058) +
    (far ? 0.042 : 0.296) +
    (far ? 1.01 : 1.03) * (x - mid) ** 2
  )
}
