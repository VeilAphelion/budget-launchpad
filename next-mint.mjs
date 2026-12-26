import { readFileSync } from 'node:fs'
import bs58 from 'bs58'
import { PublicKey } from '@solana/web3.js'
import { canonicalAddress } from './authority.mjs'

const pump = JSON.parse(
  readFileSync(new URL('./idl/pump.json', import.meta.url)),
)
const creates = pump.instructions.filter((ix) =>
  ['create', 'create_v2'].includes(ix.name),
)

// A wallet appearing in account keys, buying, or being named as creator by
// somebody else does not count. Require both the user signature and creator.
export function createdBy(tx, owner) {
  if (!tx?.meta || tx.meta.err !== null) return []
  const msg = tx.transaction.message
  if (!msg.accountKeys.some((k) => k.signer && String(k.pubkey) === owner))
    return []
  const inner = new Map(
    (tx.meta.innerInstructions || []).map((i) => [i.index, i.instructions]),
  )
  const result = []
  for (const [index, top] of msg.instructions.entries()) {
    for (const ix of [top, ...(inner.get(index) || [])]) {
      if (String(ix.programId) !== pump.address || !ix.data) continue
      const data = Buffer.from(bs58.decode(ix.data))
      const def = creates.find((item) =>
        data.subarray(0, 8).equals(Buffer.from(item.discriminator)),
      )
      if (!def) continue
      const account = (name) =>
        ix.accounts[def.accounts.findIndex((a) => a.name === name)]
      if (String(account('user')) !== owner) continue
      let cursor = 8
      const strings = []
      for (let i = 0; i < 3; i++) {
        const n = data.readUInt32LE(cursor)
        cursor += 4
        if (cursor + n > data.length)
          throw Error('Incomplete Pump creation data')
        strings.push(data.toString('utf8', cursor, cursor + n))
        cursor += n
      }
      if (cursor + 32 > data.length) throw Error('Missing creator')
      if (
        new PublicKey(data.subarray(cursor, cursor + 32)).toBase58() !== owner
      )
        continue
      result.push({
        mint: new PublicKey(account('mint')).toBase58(),
        instruction: def.name,
        name: strings[0],
        symbol: strings[1],
      })
    }
  }
  return result
}

// Never take the newest token as a substitute for the first. Bound work on
// busy addresses and refuse to step across holes in the finalized history.
export async function nextMint(rpc, owner, since) {
  const wallet = new PublicKey(canonicalAddress(owner))
  if (!Number.isSafeInteger(since) || since < 1)
    throw Error('Missing initial slot')
  const through = await rpc.getSlot('finalized')
  if (through <= since) return { through: since }
  if ((await rpc.getFirstAvailableBlock()) > since)
    throw Error('Need archival history for the initial slot')
  const signatures = []
  let before
  for (let page = 0; ; page++) {
    if (page === 10)
      throw Error('Wallet history too long to select automatically')
    const rows = await rpc.getSignaturesForAddress(
      wallet,
      { before, limit: 100, minContextSlot: through },
      'finalized',
    )
    for (const row of rows) {
      if (row.slot > since && row.slot <= through && !row.err)
        signatures.push(row)
    }
    if (rows.length < 100 || rows.at(-1).slot <= since) break
    before = rows.at(-1).signature
  }
  let first
  for (const { slot, signature } of signatures.reverse()) {
    if (first && first.slot !== slot) break
    const tx = await rpc.getParsedTransaction(signature, {
      commitment: 'finalized',
      maxSupportedTransactionVersion: 0,
    })
    if (
      !tx?.meta ||
      tx.meta.err !== null ||
      tx.slot !== slot ||
      tx.transaction.signatures[0] !== signature
    )
      throw Error('Missing finalized transaction ' + signature)
    for (const token of createdBy(tx, owner)) {
      if (first && token.mint !== first.mint)
        throw Error(
          'Multiple tokens created in the same slot. Verify the mint manually.',
        )
      first = { ...token, owner, signature, slot }
    }
  }
  return { through, first }
}
