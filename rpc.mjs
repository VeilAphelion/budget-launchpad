import { readFileSync, existsSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { Connection } from '@solana/web3.js'

const local = new URL('./.env.local', import.meta.url)
const file = existsSync(local) ? parseEnv(readFileSync(local, 'utf8')) : {}
const key = process.env.HELIUS_KEY ?? file.HELIUS_KEY
const host = 'https://mainnet.helius-rpc.com/'
export const configuredRPC = Boolean(key)
function address() {
  if (!key) throw Error('Set HELIUS_KEY on the server to enable Solana reads.')
  const url = new URL(host)
  url.searchParams.set('api-key', key)
  return url
}
export function redact(message) {
  let text = String(message)
  if (key) text = text.replaceAll(key, '[RPC]')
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
  const url = address()
  try {
    const response = await request(url, {
      ...options,
      redirect: 'error',
      signal: AbortSignal.timeout(9000),
    })
    if (response.ok) return response
    await response.body?.cancel()
    if (response.status === 429) throw Error('Helius rate limit reached.')
  } catch (err) {
    if (err.message === 'Helius rate limit reached.') throw err
  }
  throw Error('Helius unavailable. Try again shortly.')
}
export function readConnection(market = false) {
  return new Connection(host, {
    commitment: market ? 'confirmed' : 'finalized',
    disableRetryOnRateLimit: true,
    fetch: (_, options) => readRPC(options),
  })
}
export function marketSocket() {
  const url = address()
  url.protocol = 'wss:'
  return url
}
