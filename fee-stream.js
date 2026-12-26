import { motionClock } from './motion-clock.js'

export function feeSample(bps) {
  return `<div class="feeLab">
    <div class="guideLine"><b>Creator fees</b><div role="group" aria-label="Example creator fees in SOL">${[0, 1, 5, 10].map((n) => `<button type="button" data-sol="${n}" aria-pressed="${n === 1}">${n} SOL</button>`).join('')}</div></div>
    <div class="streamStage">
      <div class="streamSource" aria-hidden="true"><span></span><small>SOL</small></div>
      <canvas aria-hidden="true"></canvas>
      <div aria-live="polite" aria-atomic="true" class="labAmounts">
        <div><span>BUDGET · ${bps / 100}%</span><strong></strong></div>
        <div><span>Fee rule · ${(10000 - bps) / 100}%</span><strong></strong></div>
      </div>
    </div>
  </div>`
}

// The static filaments and the moving light use the same paths. Cache the
// former so the per-frame work stays proportional to the number of sparks.
// A preview can reuse the docs renderer without adding its amount controls.
export function mountFeeStream(lab, bps, signal, lanes) {
  const canvas = lab.querySelector('canvas')
  const ctx = canvas.getContext('2d')
  const bed = document.createElement('canvas')
  const ink = bed.getContext('2d')
  const buttons = [...lab.querySelectorAll('[data-sol]')]
  const root = document.documentElement
  const tau = 2 * Math.PI
  const tick = motionClock()
  const colors = lanes ? lanes.map((l) => l.color) : ['#ff874d', '#59f6c2']
  const shares = lanes ? lanes.map((l) => l.weight) : [bps, 10000 - bps]
  let time = 0,
    frame,
    w = 0,
    run = 0,
    h = 0,
    visible = false,
    amount = 1,
    pulse = 0
  const sparks = []
  function rebuild() {
    const res = Math.max(devicePixelRatio, 1.75)
    w = canvas.clientWidth
    run = Math.max(0, w - 16)
    h = canvas.clientHeight
    if (!w || !h) return
    canvas.width = bed.width = Math.round(w * res)
    canvas.height = bed.height = Math.round(h * res)
    for (const c of [ctx, ink]) c.setTransform(res, 0, 0, res, 0, 0)
    sparks.length = 0
    let seed = 6029
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const middle = h * 0.5
    for (const [lane, share] of shares.entries()) {
      if (!share) continue
      const color = colors[lane]
      const weight = Math.sqrt(share / 10000)
      const end = h * (lanes ? lanes[lane].y : lane ? 0.747 : 0.253)
      const routed = lanes && !lanes[lane].incoming
      const steps = 96
      const warp = (x) => x * x * (3 - 2 * x)
      const gradient = ink.createLinearGradient(0, 0, w, 0)
      gradient.addColorStop(0, '#b6fbef')
      gradient.addColorStop(0.45, color)
      gradient.addColorStop(1, color)
      ink.strokeStyle = gradient
      const lines = Math.round(
        (16 + weight * 60) / (lanes ? Math.max(1, lanes.length / 2) : 1),
      )
      for (let j = 0; j < lines; j++) {
        const phase = random() * tau
        const radius =
          (0.12 + random() ** 2) *
          Math.min(h * 0.18, w * 0.18) *
          (0.42 + 0.58 * weight)
        const delay = random() * 0.32
        const path = []
        ink.beginPath()
        for (let k = 0; k <= steps; k++) {
          const t = k / steps
          const y =
            middle +
            (routed
              ? Math.sin(Math.PI * t) *
                Math.sin(7 * t + (j % 3) * 0.64 + lane * 2) *
                radius *
                0.74
              : 0) +
            (end - middle) * warp(Math.max(0, t - delay) / (1 - delay)) +
            Math.sin(t * Math.PI) *
              radius *
              (Math.sin(phase + 6 * t) + 0.3 * Math.cos(t * 11 - phase))
          path.push(y)
          ink.lineTo(run * t, y)
        }
        ink.globalAlpha = amount ? 0.055 + random() * 0.14 : 0.024
        ink.lineWidth = random() * 0.7 + 0.3
        ink.stroke()
        if (j % 6 === 0) {
          ink.lineWidth = 9
          ink.globalAlpha = amount ? 0.035 : 0.005
          ink.stroke()
        }
        sparks.push({
          lane,
          path,
          phase: random(),
          speed: 0.19 + random() * 0.18,
          signal: routed && j % 7 === 0,
          length: random() * 0.035 + 0.006,
        })
      }
      ink.globalAlpha = 1
      const glow = ink.createRadialGradient(run, end, 0, run, end, 16)
      glow.addColorStop(0, color + (amount ? '99' : '16'))
      glow.addColorStop(1, color + '00')
      ink.fillStyle = glow
      ink.fillRect(run - 16, end - 16, 32, 32)
      ink.fillStyle = amount ? color : '#445151'
      ink.beginPath()
      ink.arc(run, end, 3.4, 0, tau)
      ink.fill()
      if (amount) {
        ink.save()
        ink.translate(run, end)
        if (lanes) ink.scale(0.62, 0.62)
        ink.fillStyle = '#fff5dc'
        ink.beginPath()
        ink.moveTo(0, -11)
        for (let i = 0; i < 4; i++) {
          ink.quadraticCurveTo(0.7, -0.7, 11, 0)
          ink.rotate(Math.PI / 2)
        }
        ink.fill()
        ink.restore()
      }
    }
    draw()
  }
  function draw() {
    if (!w || !h || !ctx) return
    ctx.clearRect(0, 0, w, h)
    ctx.drawImage(bed, 0, 0, w, h)
    if (!amount) return
    ctx.globalCompositeOperation = 'lighter'
    for (const s of sparks) {
      const t = s.signal
        ? (time * 0.49 + (1 - s.lane) * 0.42 + s.phase * 0.13) % 1
        : (s.phase + time * s.speed) % 1
      const y = (x) => {
        const step = x * (s.path.length - 1),
          i = Math.floor(step)
        return (
          s.path[i] + ((s.path[i + 1] ?? s.path[i]) - s.path[i]) * (step - i)
        )
      }
      const tail = Math.max(0, t - (s.signal ? 0.16 : s.length))
      const flash = pulse < 1.2 ? Math.max(0, 1 - Math.abs(t - pulse) * 5) : 0
      ctx.strokeStyle = colors[s.lane]
      ctx.globalAlpha = Math.min(
        0.95,
        (0.24 + flash * 0.62 + amount * 0.022) * Math.sin(t * Math.PI) ** 0.42,
      )
      ctx.lineWidth = 0.8 + flash * 0.85
      ctx.beginPath()
      const reverse = lanes?.[s.lane].incoming
      const from = reverse ? 1 - tail : tail,
        to = reverse ? 1 - t : t
      ctx.moveTo(run * from, y(from))
      if (s.signal) {
        ctx.globalAlpha = Math.sin(t * Math.PI) ** 0.55 * 0.8
        ctx.lineWidth = 1.15
        for (let u = from; u < to; u += 0.015) ctx.lineTo(run * u, y(u))
      }
      ctx.lineTo(run * to, y(to))
      ctx.stroke()
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
  }
  function animate(now) {
    const delta = tick(now)
    if (delta != null) {
      time += (delta * (1 + Math.log2(amount) * 0.17)) / 1000
      pulse += delta / 830
      draw()
    }
    frame = requestAnimationFrame(animate)
  }
  function sync() {
    cancelAnimationFrame(frame)
    if (
      visible &&
      amount &&
      !document.hidden &&
      !root.matches('.still,.sleeping,.arriving') &&
      !signal.aborted
    )
      frame = requestAnimationFrame(animate)
  }
  function select(button) {
    amount = Number(button.dataset.sol)
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === button)))
    lab.classList.toggle('dry', !amount)
    lab.querySelector('.streamSource span').textContent = amount
    lab.querySelectorAll('.labAmounts strong').forEach((el, i) => {
      el.textContent = (amount * shares[i]) / 10000 + ' SOL'
    })
    pulse = 0
    if (ctx && ink) {
      rebuild()
      sync()
    }
  }
  buttons.forEach((b) =>
    b.addEventListener('click', () => select(b), { signal }),
  )
  if (!lanes) select(buttons[1])
  if (!ctx || !ink) return
  const size = new ResizeObserver(rebuild)
  size.observe(canvas)
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    sync()
  })
  visibility.observe(lab)
  const motion = new MutationObserver(sync)
  motion.observe(root, { attributes: true, attributeFilter: ['class'] })
  document.addEventListener('visibilitychange', sync, { signal })
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(frame)
      motion.disconnect()
      size.disconnect()
      visibility.disconnect()
    },
    { once: true },
  )
}

class PreviewFlow extends HTMLElement {
  connectedCallback() {
    this.controller = new AbortController()
    this.replaceChildren(document.createElement('canvas'))
    const lanes = JSON.parse(this.dataset.lanes)
    mountFeeStream(this, 0, this.controller.signal, lanes)
  }
  disconnectedCallback() {
    this.controller.abort()
  }
}
customElements.define('preview-flow', PreviewFlow)
export function previewFlow(lanes) {
  return `<preview-flow aria-hidden="true" data-lanes='${JSON.stringify(lanes)}'></preview-flow>`
}
