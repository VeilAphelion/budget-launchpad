import { resolution, filmSource, lightMotion, fullMotion } from './films.js'
const root = document.documentElement
const still = () => root.classList.contains('still')

// Keep the sky, navigation and cursor alive while the page content changes.
// An async route may not replace #app until its data arrives.
let previous
export function changePage(route) {
  previous?.()
  if (still()) return route()
  const app = document.querySelector('#app')
  const outgoing = app.animate([{ opacity: 1 }, { opacity: 0.64 }], {
    duration: 135,
    fill: 'forwards',
  })
  let incoming
  const swap = new MutationObserver(() => {
    swap.disconnect()
    outgoing.cancel()
    if (!still())
      incoming = app.animate(
        [
          { opacity: 0.12, translate: '0 11px' },
          { opacity: 1, translate: '0 0' },
        ],
        { duration: 390, easing: 'cubic-bezier(.2,.72,.18,1)' },
      )
  })
  swap.observe(app, { childList: true })
  const stop = () => {
    swap.disconnect()
    outgoing.cancel()
    incoming?.cancel()
  }
  previous = stop
  // Recover if a network error leaves the current page untouched.
  return route().finally(() => {
    if (previous === stop) {
      swap.disconnect()
      outgoing.cancel()
    }
  })
}

export function entrance() {
  if ((location.hash && location.hash !== '#home') || still()) return
  const key = 'budget:arrival'
  try {
    if (
      sessionStorage.getItem(key) &&
      new URLSearchParams(location.search).get('intro') !== '1'
    )
      return
  } catch {}
  const desktop = document.querySelector('#desktop')
  const stage = document.createElement('section')
  stage.id = 'arrival'
  stage.setAttribute('aria-label', 'BUDGET intro')
  stage.innerHTML = `
 <video class="atmosphere" muted playsinline loop aria-hidden="true"></video>
 <video class="impact" muted playsinline preload="none" aria-hidden="true"></video>
 <button class="ignite" type="button"><span>Enter BUDGET</span></button>
 <button type="button" class="pass">Skip intro <span aria-hidden="true">→</span></button>`
  root.classList.add('arriving', 'preImpact')
  desktop.inert = true
  document.body.append(stage)
  const [play, skip] = stage.querySelectorAll('button')
  const [idle, clip] = stage.querySelectorAll('video')
  const ctrl = new AbortController(),
    opts = { signal: ctrl.signal }
  const motion = new MutationObserver(() => {
    if (still()) finish()
  })
  motion.observe(root, { attributes: true, attributeFilter: ['class'] })
  // Idle is one looping video. No frame callbacks, particle engine, WebGL
  // context or second moving background until the user starts the sequence.
  const footprint = () =>
    Math.min(
      (Math.max(innerWidth, innerHeight) * 9) / 16,
      Math.min(innerWidth, innerHeight) * 1.13,
    )
  let light = lightMotion
  const limit = navigator.connection?.saveData || navigator.deviceMemory <= 2 ? 720 : 1080
  const selectTier = () => Math.min(light ? limit : 2160, resolution((footprint() * 16) / 9, footprint()))
  let tier = selectTier()
  let started = false,
    finished = false,
    watchdog,
    raf,
    frame
  function fit() {
    if (!started && selectTier() > tier) {
      tier = selectTier()
      idle.src = filmSource('idle', tier, light)
      resume()
    }
    const h = Math.min(tier / devicePixelRatio, footprint())
    stage.style.setProperty('--movie-height', h + 'px')
    stage.style.setProperty('--movie-width', (h * 16) / 9 + 'px')
  }
  function release(video) {
    video.pause()
    video.removeAttribute('src')
    video.load()
  }
  function finish() {
    if (finished) return
    finished = true
    clearTimeout(watchdog)
    ctrl.abort()
    motion.disconnect()
    cancelAnimationFrame(raf)
    if (frame != null) clip.cancelVideoFrameCallback(frame)
    release(idle)
    release(clip)
    stage.remove()
    desktop.inert = false
    root.classList.remove('arriving', 'preImpact')
    desktop.style.removeProperty('opacity')
    desktop.style.removeProperty('translate')
    try {
      sessionStorage.setItem(key, '1')
    } catch {}
  }
  const ease = (x) => {
    x = Math.min(1, Math.max(0, x))
    return x * x * (3 - 2 * x)
  }
  function progress(now, meta) {
    if (finished) return
    const t = meta?.mediaTime ?? clip.currentTime
    if (t > 0.22 && idle.hasAttribute('src')) release(idle)
    if (t > 2.58 && root.classList.contains('preImpact')) {
      // Reveal the sky poster under the fading dust. Start decoding the sky
      // only once the collision decoder has been released.
      root.classList.remove('preImpact')
    }
    if (t > 2.88) stage.style.opacity = String(1 - ease((t - 2.88) / 2.55))
    if (t > 4.03) {
      const reveal = ease((t - 4.03) / 1.66)
      desktop.style.opacity = String(reveal)
      desktop.style.translate = '0 ' + 16 * (1 - reveal) + 'px'
    }
    if (t > 5.72) return finish()
    if (clip.requestVideoFrameCallback)
      frame = clip.requestVideoFrameCallback(progress)
    else raf = requestAnimationFrame(progress)
  }
  function resume() {
    if (finished) return
    const target = started ? clip : idle
    if (document.hidden) {
      target.pause()
      clearTimeout(watchdog)
      return
    }
    if (target.readyState < 2) guard()
    target.play().catch((err) => {
      if (document.hidden || finished || target !== (started ? clip : idle))
        return
      if (target === idle && err.name === 'NotAllowedError') return
      finish()
    })
  }
  function guard() {
    clearTimeout(watchdog)
    if (!document.hidden) watchdog = setTimeout(finish, 8000)
  }
  fit()
  idle.muted = clip.muted = true
  idle.src = filmSource('idle', tier, light)
  idle.addEventListener(
    'loadeddata',
    () => {
      stage.classList.add('ready')
      if (!started) clearTimeout(watchdog)
    },
    { once: true, ...opts },
  )
  for (const video of [idle, clip]) video.addEventListener('error', () => {
    if (finished || video !== (started ? clip : idle)) return
    if (video.src.includes('-light.mp4')) {
      video.src = filmSource(started ? 'collision' : 'idle', tier)
      resume()
    } else finish()
  }, opts)
  clip.addEventListener('ended', finish, opts)
  clip.addEventListener('waiting', guard, opts)
  clip.addEventListener(
    'playing',
    () => {
      clearTimeout(watchdog)
      if (!stage.classList.contains('playing')) {
        stage.classList.add('playing')
        progress()
      }
    },
    opts,
  )
  play.onclick = () => {
    if (started || finished) return
    started = true
    idle.pause()
    play.disabled = true
    skip.focus({ preventScroll: true })
    const stats = idle.getVideoPlaybackQuality?.()
    if (!fullMotion && stats?.totalVideoFrames >= 90 &&
        stats.droppedVideoFrames / stats.totalVideoFrames > 0.05) light = true
    // Keep the same framing on the transition, even after falling behind.
    clip.src = filmSource('collision', tier, light)
    guard()
    resume()
  }
  skip.onclick = finish
  play.focus({ preventScroll: true })
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') finish()
    },
    opts,
  )
  document.addEventListener('visibilitychange', resume, opts)
  window.addEventListener('hashchange', finish, opts)
  window.addEventListener('pagehide', finish, opts)
  window.addEventListener('resize', fit, opts)
  guard()
  resume()
}
