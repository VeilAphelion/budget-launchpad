import { verifyFees } from './fee-policy.js'
import { randomUUID, verify } from 'node:crypto'
import bs58 from 'bs58'
import { VersionedTransaction } from '@solana/web3.js'
import { mainnet } from './authority.mjs'

export const regions = Object.freeze([
  'amsterdam',
  'dublin',
  'frankfurt',
  'london',
  'ny',
  'slc',
  'singapore',
  'tokyo',
])
const decode = (raw) => {
  if (typeof raw !== 'string' || raw.length > 1644)
    throw Error('Invalid transaction')
  const bytes = Buffer.from(raw, 'base64')
  if (bytes.length > 1232 || bytes.toString('base64') !== raw)
    throw Error('Invalid encoding')
  const tx = VersionedTransaction.deserialize(bytes)
  if (tx.version !== 0 || !bytes.equals(tx.serialize()))
    throw Error('Expected canonical v0 transaction')
  verifyFees(tx.message)
  return tx
}
function checkedSignature(tx) {
  const bytes = tx.message.serialize()
  const required = tx.message.header.numRequiredSignatures
  if (!required || required !== tx.signatures.length)
    throw Error('Missing signature')
  for (let i = 0; i < required; i++) {
    const key = Buffer.concat([
      Buffer.from('302a300506032b6570032100', 'hex'),
      tx.message.staticAccountKeys[i].toBuffer(),
    ])
    if (
      !verify(
        null,
        bytes,
        { key, format: 'der', type: 'spki' },
        tx.signatures[i],
      )
    )
      throw Error('Invalid signature')
  }
  return bs58.encode(tx.signatures[0])
}
// Submit the same signed bytes concurrently. Never re-sign, retry via RPC or change the fee.
export async function sendJito(raw, network, request = fetch) {
  if (network !== mainnet) throw Error('Jito transport requires Solana mainnet')
  const signature = checkedSignature(decode(raw))
  const body = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'sendTransaction',
    params: [raw, { encoding: 'base64' }],
  })
  try {
    return await Promise.any(
      regions.map(async (region) => {
        const response = await request(
          'https://' +
            region +
            '.mainnet.block-engine.jito.wtf/api/v1/transactions',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            redirect: 'error',
            body,
            signal: AbortSignal.timeout(6500),
          },
        )
        if (!response.ok) throw Error('Jito unavailable')
        const reply = await response.json()
        if (reply.error || reply.result !== signature)
          throw Error('Signature mismatch')
        return signature
      }),
    )
  } catch {
    throw Error(
      'No Jito acknowledgement. Check ' + signature + ' before retrying.',
    )
  }
}

// The relay accepts only short-lived, server-prepared messages, once per ticket.
export function createRelay(send = sendJito) {
  const tickets = new Map()
  return {
    issue(prepared, network, beforeSubmit) {
      if (network !== mainnet)
        throw Error('Jito transport requires Solana mainnet')
      const now = Date.now()
      for (const [key, v] of tickets) if (v.end <= now) tickets.delete(key)
      if (tickets.size >= 1024) throw Error('Too many pending signatures')
      const ticket = randomUUID()
      tickets.set(ticket, {
        beforeSubmit,
        end: Math.min(now + 60000, prepared.expires ?? Infinity),
        message: Buffer.from(decode(prepared.raw).message.serialize()),
        network,
      })
      return { ...prepared, ticket }
    },
    async submit({ ticket, raw }) {
      const t = tickets.get(ticket)
      if (!t || t.end <= Date.now())
        throw Error('Expired or used transaction. Check wallet activity first.')
      const tx = decode(raw)
      if (!t.message.equals(tx.message.serialize()))
        throw Error('Prepared transaction changed')
      const signature = checkedSignature(tx)
      tickets.delete(ticket)
      if (t.beforeSubmit) await t.beforeSubmit(signature, tx.message)
      return { signature: await send(raw, t.network) }
    },
  }
}
