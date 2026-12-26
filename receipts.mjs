import { hash } from './engine.mjs'
export function remember(p, packet, signature, message) {
  if (
    String(message.staticAccountKeys[0]) !== p.owner ||
    !(packet.alt || packet.launch)
  )
    throw Error('Invalid launch request')
  if (p.pendingIssue)
    throw Error('Check the previous launch transaction first.')
  const digest = hash(Buffer.from(message.serialize()))
  if (packet.launch && !p.launchDigests?.includes(digest))
    throw Error('Unknown launch packet')
  p.pendingIssue = {
    signature,
    digest,
    alt: packet.alt || null,
    height: packet.lastValidBlockHeight,
  }
}
// Signature only. Never persist signed bytes or replay a transaction.
export async function recoverIssue(conn, p, save) {
  const op = p.pendingIssue
  if (!op) return 'idle'
  const status = async () =>
    (
      await conn.getSignatureStatuses([op.signature], {
        searchTransactionHistory: true,
      })
    ).value[0]
  let result = await status()
  if (
    !result &&
    Number.isSafeInteger(op.height) &&
    (await conn.getBlockHeight('finalized')) > op.height
  ) {
    result = await status()
    if (!result) {
      delete p.pendingIssue
      save()
      return 'expired'
    }
  }
  if (result?.confirmationStatus !== 'finalized') return 'pending'
  if (result.err) {
    delete p.pendingIssue
    save()
    return 'failed'
  }
  const tx = await conn.getTransaction(op.signature, {
    commitment: 'finalized',
    maxSupportedTransactionVersion: 0,
  })
  if (!tx) return 'pending'
  const message = tx.transaction.message
  if (
    tx.meta?.err !== null ||
    hash(Buffer.from(message.serialize())) !== op.digest ||
    String(message.staticAccountKeys[0]) !== p.owner
  )
    throw Error('Receipt mismatch')
  if (op.alt) {
    if (!message.staticAccountKeys.some((k) => String(k) === op.alt))
      throw Error('Wrong lookup table')
    p.alt = op.alt
    p.altSlot = tx.slot
  } else {
    p.messageHash = op.digest
    p.launchSignature = op.signature
  }
  delete p.pendingIssue
  save()
  return 'finalized'
}
