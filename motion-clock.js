// Keep the fractional remainder across vsync callbacks. A per-frame cutoff
// would halve the frame rate on a 60 Hz display at 16.6 ms vs 16.67 ms.
export function motionClock() {
  const period = 1000 / 60
  let next, last
  return (now) => {
    if (last == null || now - last > 150) {
      next = now + period
      last = now
      return 0
    }
    if (now + 0.6 < next) return null
    next += period * (1 + Math.floor((now + 0.6 - next) / period))
    const elapsed = Math.min(65, now - last)
    last = now
    return elapsed
  }
}
