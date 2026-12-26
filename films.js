// Pick the smallest native encode which covers the physical display area.
// The theatrical master is never decoded just to draw a small preview.
export function resolution(width, height) {
  const long = Math.max(width, height),
    short = Math.min(width, height)
  const pixels = Math.max((long * 9) / 16, short) * devicePixelRatio
  return [720, 1080, 1440, 2160].find((size) => size >= pixels) || 2160
}
export function filmSource(name, height, light = false) {
  return (
    '/' +
    name +
    (name === 'wake' && height === 2160 ? '' : '-' + height) +
    (light ? '-light' : '') +
    '.mp4?v=11'
  )
}

// Avoid stretching the original even on a high-DPI screen.
const quality = new URLSearchParams(globalThis.location?.search).get('quality')
export const fullMotion = quality === 'full'
export const lightMotion = quality === 'light' || (!fullMotion && (
  navigator.connection?.saveData ||
  navigator.hardwareConcurrency <= 4 ||
  navigator.deviceMemory <= 2
))
