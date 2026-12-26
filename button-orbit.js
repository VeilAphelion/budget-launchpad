import { orbitRenderer } from './orbit-render.js'
import { motionClock } from './motion-clock.js'

// The two transparent canvases sit on opposite sides of the button lettering.
// Only visible controls run, and unmounting a route also detaches the observers.
class ButtonOrbit extends HTMLElement {
  connectedCallback() {
    const canvases = ['farArc', 'nearArc'].map((name) => {
      const layer = document.createElement('canvas')
      layer.className = name
      this.append(layer)
      return layer
    })
    const contexts = canvases.map((c) => c.getContext('2d'))
    if (contexts.some((c) => !c)) return
    const paint = orbitRenderer(...contexts)
    const tick = motionClock()
    let visible = false,
      raf,
      clock = 1000
    const draw = () => {
      for (const ctx of contexts) ctx.clearRect(0, 0, 612, 290)
      paint(clock / 8000)
    }
    const resize = () => {
      const width = canvases[0].clientWidth,
        height = canvases[0].clientHeight
      if (!width || !height) return
      const density = Math.max(2.5, devicePixelRatio * 1.5)
      for (const ctx of contexts) {
        const c = ctx.canvas
        c.width = Math.ceil(width * density)
        c.height = Math.ceil(height * density)
        ctx.setTransform(c.width / 612, 0, 0, c.height / 290, 0, 0)
      }
      draw()
    }
    const frame = (now) => {
      const dt = tick(now)
      if (dt !== null) {
        clock = (clock + dt) % 8000
        draw()
      }
      raf = requestAnimationFrame(frame)
    }
    const sync = () => {
      cancelAnimationFrame(raf)
      if (
        visible &&
        !document.hidden &&
        !document.documentElement.matches('.still,.sleeping,.arriving')
      )
        raf = requestAnimationFrame(frame)
    }
    const viewport = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      sync()
    })
    const sizing = new ResizeObserver(resize)
    const motion = new MutationObserver(sync)
    viewport.observe(canvases[0])
    sizing.observe(canvases[0])
    motion.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    })
    document.addEventListener('visibilitychange', sync)
    this.clean = () => {
      viewport.disconnect()
      sizing.disconnect()
      motion.disconnect()
      document.removeEventListener('visibilitychange', sync)
      cancelAnimationFrame(raf)
      this.replaceChildren()
    }
  }
  disconnectedCallback() {
    this.clean?.()
  }
}
customElements.define('budget-orbit', ButtonOrbit)
