import { randomBytes, webcrypto } from 'node:crypto'
import { PublicKey } from '@solana/web3.js'
import { hash, pk } from './engine.mjs'
export const mainnet = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
export function canonicalAddress(value) {
  if (
    typeof value !== 'string' ||
    String(pk(value)) !== value ||
    !PublicKey.isOnCurve(pk(value).toBytes())
  )
    throw Error('Expected a wallet address')
  return value
}
export async function verifiedSignature(wallet, text, signature) {
  canonicalAddress(wallet)
  if (typeof signature !== 'string' || signature.length !== 88) return false
  const k = await webcrypto.subtle.importKey(
    'raw',
    pk(wallet).toBytes(),
    'Ed25519',
    false,
    ['verify'],
  )
  const bytes = Buffer.from(signature, 'base64')
  return (
    bytes.length === 64 &&
    bytes.toString('base64') === signature &&
    (await webcrypto.subtle.verify('Ed25519', k, bytes, Buffer.from(text)))
  )
}
export function authorizations(base, c, now = () => Date.now()) {
  const challenges = new Map()
  function begin({ owner, mint, digest }) {
    canonicalAddress(owner)
    if (String(pk(mint)) !== mint || !/^[0-9a-f]{64}$/.test(digest))
      throw Error('Invalid draft')
    for (const [id, v] of challenges)
      if (v.expires <= now()) challenges.delete(id)
    if (challenges.size >= 500) throw Error('Too many pending challenges')
    const nonce = randomBytes(24).toString('hex'),
      expires = now() + 180000
    const text = [
      'BUDGET / Create one launch draft / v2',
      base,
      'Network ' + c.genesis,
      'Program ' + c.program,
      'Owner ' + owner,
      'Mint ' + mint,
      'Terms SHA256 ' + digest,
      'After 7 days without a signed check-in, creator pay ends permanently and net fees go to the holder vault.',
      'Platform ' + c.platform + ' / ' + c.platformBps / 100 + '%',
      'Optional fee mint ' +
        (c.budgetMint || 'none') +
        ' / ' +
        c.priceRaw +
        ' raw units for programmable launches',
      'Expires ' + new Date(expires).toISOString(),
      'Nonce ' + nonce,
      'No transfer or delegation.',
    ].join('\n')
    challenges.set(nonce, { owner, mint, digest, text, expires })
    return { text, nonce }
  }
  async function consume(body) {
    const { authorization, ...draft } = body
    const nonce = authorization?.nonce
    const v = challenges.get(nonce)
    if (
      !v ||
      v.expires <= now() ||
      v.owner !== draft.owner ||
      v.mint !== draft.mint ||
      hash(JSON.stringify(draft)) !== v.digest
    )
      throw Error('Missing, changed or expired signed draft')
    challenges.delete(nonce)
    if (!(await verifiedSignature(v.owner, v.text, authorization.signature)))
      throw Error('Creator signature required')
    return {
      text: v.text,
      signature: authorization.signature,
      digest: v.digest,
    }
  }
  return { begin, consume }
}
export async function assertNetwork(connection, expected = mainnet) {
  const genesis = await connection.getGenesisHash()
  if (genesis !== expected) throw Error('Solana network mismatch')
  return genesis
}
export function validEvidence(p, now = Date.now()) {
  const c = p.chain
  return !!(
    c &&
    c.checkedAt &&
    c.checkedAt <= now &&
    now - c.checkedAt <= 90000
  )
}
