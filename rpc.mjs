import { readFileSync, existsSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { Connection } from '@solana/web3.js'

const local = new URL('./.env.local', import.meta.url)
const file = existsSync(local) ? parseEnv(readFileSync(local, 'utf8')) : {}
const key = process.env.HELIUS_KEY ?? file.HELIUS_KEY
const host = 'https://mainnet.helius-rpc.com/'
const vision = process.env.VISION_RPC_URL ?? file.VISION_RPC_URL
const stream = process.env.VISION_WS_URL ?? file.VISION_WS_URL
export const visionGrpc = process.env.VISION_GRPC_URL ?? file.VISION_GRPC_URL
export const visionAuthority =
  process.env.VISION_GRPC_AUTHORITY ?? file.VISION_GRPC_AUTHORITY
function endpoint(value, socket = false) {
  const url = new URL(value)
  if (
    url.username ||
    url.password ||
    url.hash ||
    (url.protocol !== (socket ? 'wss:' : 'https:') &&
      !(
        url.protocol === (socket ? 'ws:' : 'http:') &&
        ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
      ))
  )
    throw Error('Use an encrypted Vision endpoint or a loopback tunnel.')
  return url
}
export const configuredRPC = Boolean(vision || key)
const provider = vision ? 'Vision' : 'Helius'
function helius() {
  if (!key) throw Error('No Solana endpoint configured for this service.')
  const url = new URL(host)
  url.searchParams.set('api-key', key)
  return url
}
export function redact(message) {
  let text = String(message)
  for (const value of [key, vision, stream])
    if (value) text = text.replaceAll(value, '[RPC]')
  return text.replace(/api-key=[^&\s"]+/gi, 'api-key=[hidden]')
}
// Use a single private endpoint. Keep credentials out of web3.js errors and browser responses.
export async function readRPC(options, request = fetch) {
  const body = JSON.parse(options.body)
  if (
    ![body]
      .flat()
      .every((r) =>
        /^(get[A-Z]|isBlockhashValid$|simulateTransaction$|minimumLedgerSlot$)/.test(
          r.method,
        ),
      )
  )
    throw Error('Read RPC cannot submit transactions')
  const url = vision ? endpoint(vision) : helius()
  try {
    const response = await request(url, {
      ...options,
      redirect: 'error',
      signal: AbortSignal.timeout(9000),
    })
    if (response.ok) return response
    await response.body?.cancel()
    if (response.status === 429) throw Error(provider + ' rate limit reached.')
  } catch (err) {
    if (err.message === provider + ' rate limit reached.') throw err
  }
  throw Error(provider + ' unavailable. Try again shortly.')
}
export function readConnection(market = false) {
  return new Connection(vision ? endpoint(vision).origin : host, {
    commitment: market ? 'confirmed' : 'finalized',
    disableRetryOnRateLimit: true,
    fetch: (_, options) => readRPC(options),
  })
}
export function marketSocket() {
  if (stream) return endpoint(stream, true)
  const url = helius()
  url.protocol = 'wss:'
  return url
}
