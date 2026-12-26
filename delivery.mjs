import { pk } from './engine.mjs'
import { conn, unsigned } from './chain.mjs'
import { campaignIx, locations, readPlan } from './deployment.mjs'

// Discovery is only a hint. The program checks the receipt PDA, token account,
// signer-independent destination, remaining supply, lock and consumed flag.
export function due(p, g, now) {
  return !!(
    g?.match &&
    g.launched &&
    [1, 2].includes(p.deployment?.mode) &&
    now >= g.launched + p.deployment.lock &&
    g.distributed < g.received - g.devTokens
  )
}

async function scan(c, p) {
  return conn.getProgramAccounts(pk(c.program), {
    commitment: 'finalized',
    filters: [
      { dataSize: 192 },
      { memcmp: { offset: 32, bytes: p.mint } },
      { memcmp: { offset: 160, bytes: '11111111' } },
    ],
  })
}

export async function deliverRound(
  c,
  p,
  payer,
  send,
  now = Math.floor(Date.now() / 1000),
  discover = scan,
) {
  const g = await readPlan(c, p)
  if (!due(p, g, now)) return 0
  const rows = await discover(c, p)
  let sent = 0
  const seen = new Set()
  for (const { account, pubkey } of rows) {
    if (
      !account ||
      !account.owner.equals(pk(c.program)) ||
      account.executable ||
      account.data.length !== 192
    )
      continue
    const d = account.data,
      recipient = String(pk(d.subarray(0, 32)))
    if (
      !d.subarray(32, 64).equals(pk(p.mint).toBuffer()) ||
      !locations(c, p.mint, recipient).seat.equals(pubkey) ||
      !d.readBigUInt64LE(128) ||
      d.readBigUInt64LE(152) ||
      d.readBigUInt64LE(160) ||
      seen.has(recipient)
    )
      continue
    seen.add(recipient)
    const ix = await campaignIx(c, p, payer, 'deliver', { recipient })
    let packet
    try {
      packet = await unsigned(ix, payer, [], 'deliver')
    } catch (e) {
      // Concurrent self-claim or unavailable destination must not block others.
      if (!e.message.startsWith('Simulation blocked')) throw e
      console.warn('Delivery skipped', p.mint, recipient, e.message)
      continue
    }
    await send(packet, payer, 'deliver', p.mint)
    if (++sent === 5) break
  }
  return sent
}
