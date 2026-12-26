export const interval = 6 * 3600
export const minimum = 1_000_000_000
export function windowStart(now) {
  if (!Number.isSafeInteger(now) || now <= 0) throw Error('Missing CTO time')
  return now - (now % interval)
}

// Only deposits booked strictly before this UTC boundary count.
// Outstanding pages keep their original amount and never re-enter this gate.
export function scheduledAmount(x, now) {
  const start = windowStart(now)
  if (
    !x?.active ||
    x.cursor !== x.count ||
    start <= x.settled ||
    start < x.window
  )
    return 0
  const available = (x.window < start ? x.credited : x.cutoff) - x.paid
  return Number.isSafeInteger(available) && available >= minimum ? available : 0
}
export function dueHolders(x, now) {
  return !!x?.active && (x.cursor < x.count || scheduledAmount(x, now) > 0)
}
