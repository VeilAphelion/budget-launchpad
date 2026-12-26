'use strict'
// Unsigned, fixed-width layouts used by @solana/buffer-layout-utils.
// Reject truncation. Never load a native addon.
function width(n) {
  if (!Number.isInteger(n) || n < 1 || n > 32)
    throw new RangeError('Unsupported layout width')
}
function encode(value, n, le) {
  width(n)
  if (typeof value !== 'bigint' || value < 0n || value >= 1n << BigInt(n * 8))
    throw new RangeError('Unsigned layout overflow')
  const out = Buffer.alloc(n)
  for (let i = 0; i < n; i++) {
    out[le ? i : n - i - 1] = Number(value & 255n)
    value >>= 8n
  }
  return out
}
function decode(buf, le) {
  if (!(buf instanceof Uint8Array)) throw new TypeError('Byte array required')
  width(buf.length)
  let n = 0n
  for (let i = 0; i < buf.length; i++)
    n = (n << 8n) + BigInt(buf[le ? buf.length - 1 - i : i])
  return n
}
exports.toBigIntLE = (b) => decode(b, true)
exports.toBigIntBE = (b) => decode(b, false)
exports.toBufferLE = (v, n) => encode(v, n, true)
exports.toBufferBE = (v, n) => encode(v, n, false)
