import { flare, orbitLayers } from './orbit-render.js'
import { motionClock } from './motion-clock.js'

const lifetime = 2350
// Subdivide the broadest two glows so the halo softens into the sky.
const layers = orbitLayers().flatMap(([width, color, alpha, lane]) =>
  width < 12
    ? [[width, color, alpha, lane]]
    : [0.55, 0.76, 1, 1.25].map((s) => [width * s, color, alpha * 0.25, lane]),
)

// Paint a whole tapered ribbon per light layer. The curve passes through
// the midpoints between samples, so joins never get a second additive pass.
function curve(ctx, edge) {
  for (let i = 1; i < edge.length; i++) {
    const a = edge[i - 1],
      b = edge[i]
    ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2)
  }
  const end = edge.at(-1)
  ctx.lineTo(end.x, end.y)
}
function stroke(ctx, track, now) {
  if (track.length < 2) return
  const tailAge = Math.max(0, (now - track.at(-1).t) / lifetime)
  const brightness = (1 - tailAge) ** 2
  let length = 0
  const spine = track.map((p, i) => {
    const before = track[Math.max(0, i - 1)],
      after = track[Math.min(track.length - 1, i + 1)]
    const dx = after.x - before.x,
      dy = after.y - before.y
    const d = Math.hypot(dx, dy) || 1
    const age = Math.max(0, Math.min(1, (now - p.t) / lifetime))
    length += Math.hypot(p.x - before.x, p.y - before.y)
    const fade = (1 - age + tailAge) ** 1.4 * Math.min(1, length / 80)
    return {
      x: p.x,
      y: p.y,
      length,
      nx: -dy / d,
      ny: dx / d,
      w: 0.32 * fade,
      spread: 1.04 * Math.sin(age * 2.4 + 0.15) * Math.sqrt(fade),
    }
  })
  for (const p of spine) {
    const taper = 0.42 + 0.58 * Math.exp((p.length - length) / 230)
    p.w *= taper
    p.spread *= Math.sqrt(taper) * 1.4
  }
  for (const [width, color, alpha, lane] of layers) {
    const left = [],
      right = []
    for (const p of spine) {
      const bias = lane * p.spread
      const l = bias + width * p.w,
        r = bias - width * p.w
      left.push({ x: p.x + p.nx * l, y: p.y + p.ny * l })
      right.push({ x: p.x + p.nx * r, y: p.y + p.ny * r })
    }
    ctx.fillStyle = color
    ctx.globalAlpha = alpha * brightness
    ctx.beginPath()
    ctx.moveTo(left[0].x, left[0].y)
    curve(ctx, left)
    right.reverse()
    ctx.lineTo(right[0].x, right[0].y)
    curve(ctx, right)
    ctx.closePath()
    ctx.fill()
  }
}

export function followPointer() {
  const sheet = document.createElement('canvas')
  sheet.id = 'starTrail'
  sheet.setAttribute('aria-hidden', 'true')
  const ink = sheet.getContext('2d')
  if (!ink) return
  const clock = motionClock(),
    root = document.documentElement,
    points = []
  let raf = 0,
    prev,
    density,
    last
  const muted = () =>
    root.matches('.still,.sleeping,.arriving') || document.hidden
  function clear() {
    cancelAnimationFrame(raf)
    raf = 0
    last = prev = null
    points.length = 0
    sheet.remove()
  }
  function draw(now) {
    raf = 0
    if (muted()) return clear()
    if (clock(now) === null) {
      raf = requestAnimationFrame(draw)
      return
    }
    while (points.length && now - points[0].t > lifetime) points.shift()
    if (!points.length) return clear()
    if (prev) ink.clearRect(...prev)
    let l = last.x,
      r = l,
      t = last.y,
      b = t
    ink.globalCompositeOperation = 'lighter'
    let start = 0
    for (let i = 0; i < points.length; i++) {
      const p = points[i]
      l = Math.min(l, p.x)
      r = Math.max(r, p.x)
      t = Math.min(t, p.y)
      b = Math.max(b, p.y)
      if (!points[i + 1] || points[i + 1].t - p.t > 160) {
        stroke(ink, points.slice(start, i + 1), now)
        start = i + 1
      }
    }
    prev = [Math.floor(l) - 32, Math.floor(t) - 32, r - l + 66, b - t + 66]
    const fade = Math.min(1, (lifetime - (now - last.t)) / 500)
    ink.save()
    flare(ink, last.x, last.y, (7.8 + 0.64 * Math.sin(now * 0.006)) * fade)
    ink.restore()
    raf = requestAnimationFrame(draw)
  }
  function record(e) {
    const p = { x: e.clientX + 9, y: e.clientY + 12, t: e.timeStamp }
    if (last && p.t - last.t < 160) {
      const a = points.at(-2)
      if (a && last.t - a.t < 160 && Math.hypot(p.x - a.x, p.y - a.y) < 3)
        points.pop()
    }
    points.push(p)
    last = p
  }
  addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse' || muted()) return
      if (!sheet.isConnected || density !== devicePixelRatio) {
        density = devicePixelRatio
        // Supersample normal displays, always render at least at native DPI.
        const scale = Math.max(
          density,
          Math.min(2.5, Math.sqrt(9600000 / (innerWidth * innerHeight))),
        )
        sheet.width = Math.ceil(innerWidth * scale)
        sheet.height = Math.ceil(innerHeight * scale)
        document.body.append(sheet)
        ink.setTransform(
          sheet.width / innerWidth,
          0,
          0,
          sheet.height / innerHeight,
          0,
          0,
        )
      }
      const samples = e.getCoalescedEvents?.()
      if (samples?.length) {
        for (const p of samples) record(p)
      } else record(e)
      if (!raf) raf = requestAnimationFrame(draw)
    },
    { passive: true },
  )
  for (const name of ['blur', 'resize', 'pagehide', 'hashchange'])
    addEventListener(name, clear)
  document.documentElement.addEventListener('pointerleave', clear)
  new MutationObserver(() => {
    if (muted()) clear()
  }).observe(root, { attributes: true, attributeFilter: ['class'] })
}
