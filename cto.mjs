import { withFees } from './fee-instructions.mjs'
import { verifyFees } from './fee-policy.js'
import {
  scheduledAmount,
  windowStart,
  interval,
  dueHolders,
} from './cto-policy.mjs'
import { TransactionMessage, VersionedMessage } from '@solana/web3.js'
import {
  PublicKey,
  TransactionInstruction,
  SystemProgram,
} from '@solana/web3.js'
import { TOKEN_2022_PROGRAM_ID } from '@solana/spl-token'
import { pk, u, hash } from './engine.mjs'
import fs from 'node:fs'
import { join } from 'node:path'

const tag = Buffer.from('BDGCTO03')
export const ctoAddress = (program, mint) =>
  PublicKey.findProgramAddressSync(
    [Buffer.from('cto'), pk(mint).toBuffer()],
    pk(program),
  )[0]
const meta = (key, isWritable = false, isSigner = false) => ({
  pubkey: pk(key),
  isWritable,
  isSigner,
})
const num = (d, i) => {
  const n = Number(d.readBigUInt64LE(i))
  if (!Number.isSafeInteger(n)) throw Error('Unsafe CTO amount')
  return n
}
export function decodeReserve(program, mint, account, creator) {
  const address = String(ctoAddress(program, mint))
  if (
    !account ||
    (account.owner.equals(SystemProgram.programId) && !account.data.length)
  )
    return { address, active: false, credited: 0, paid: 0 }
  const d = account.data
  if (
    !account.owner.equals(pk(program)) ||
    account.executable ||
    d.length !== 208 ||
    !d.subarray(0, 8).equals(tag) ||
    !d.subarray(8, 40).equals(pk(mint).toBuffer()) ||
    !d.subarray(40, 72).equals(pk(creator).toBuffer())
  )
    throw Error('Invalid CTO reserve')
  const x = {
    address,
    active: true,
    head: d.subarray(152, 184).toString('hex'),
  }
  ;[
    'credited',
    'paid',
    'firstSlot',
    'round',
    'slot',
    'amount',
    'weight',
    'cursor',
    'consumed',
    'count',
  ].forEach((k, i) => (x[k] = num(d, 72 + 8 * i)))
  x.window = num(d, 184)
  x.cutoff = num(d, 192)
  x.settled = num(d, 200)
  if (
    x.window % interval ||
    x.settled % interval ||
    x.settled > x.window ||
    x.cutoff > x.credited ||
    x.paid > x.cutoff ||
    x.credited < x.paid ||
    x.credited - x.paid > account.lamports ||
    x.cursor > x.count ||
    x.consumed > x.weight
  )
    throw Error('Invalid CTO accounting')
  return x
}
export function buildSnapshot(mint, creator, slot, accounts) {
  const seen = new Set(),
    grouped = new Map()
  for (const { pubkey, account } of accounts) {
    const d = account.data
    if (
      seen.has(String(pubkey)) ||
      !account.owner.equals(TOKEN_2022_PROGRAM_ID) ||
      account.executable ||
      d.length < 165 ||
      !d.subarray(0, 32).equals(pk(mint).toBuffer()) ||
      ![1, 2].includes(d[108]) ||
      (d.length > 165 && d[165] !== 2)
    )
      throw Error('Invalid or duplicate token account in CTO snapshot')
    seen.add(String(pubkey))
    const wallet = pk(d.subarray(32, 64)),
      owner = String(wallet),
      qty = num(d, 64)
    if (
      !qty ||
      owner === creator ||
      wallet.equals(SystemProgram.programId) ||
      !PublicKey.isOnCurve(wallet.toBytes())
    )
      continue
    grouped.set(owner, (grouped.get(owner) || 0) + qty)
  }
  return {
    mint,
    creator,
    slot,
    rows: [...grouped].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  }
}
export async function snapshotFromRPC(conn, p, minContextSlot, start) {
  const scan = await conn.getProgramAccounts(TOKEN_2022_PROGRAM_ID, {
    commitment: 'finalized',
    withContext: true,
    minContextSlot,
    filters: [{ memcmp: { offset: 0, bytes: p.mint } }],
  })
  const time = await conn.getBlockTime(scan.context.slot)
  if (
    !Number.isSafeInteger(time) ||
    time < start ||
    windowStart(time) !== start
  )
    throw Error('Awaiting a finalized slot in the CTO window')
  return buildSnapshot(p.mint, p.owner, scan.context.slot, scan.value)
}
export function seal(snapshot, amount, round, window = snapshot.window) {
  const { mint, creator, slot, rows } = snapshot
  if (
    window % interval !== 0 ||
    ![window, amount, round, slot].every(
      (v) => Number.isSafeInteger(v) && v > 0,
    ) ||
    !rows.length
  )
    throw Error('No eligible balances or invalid CTO round')
  const tails = new Array(rows.length + 1)
  tails[rows.length] = Buffer.alloc(32)
  let weight = 0
  for (let i = rows.length - 1; i >= 0; i--) {
    const [owner, qty] = rows[i],
      key = pk(owner)
    if (
      (i && rows[i - 1][0] >= owner) ||
      owner === creator ||
      String(key) !== owner ||
      key.equals(SystemProgram.programId) ||
      !PublicKey.isOnCurve(key.toBytes()) ||
      !Number.isSafeInteger(qty) ||
      qty <= 0
    )
      throw Error('Invalid CTO holder record')
    weight += qty
    tails[i] = Buffer.from(
      hash(
        Buffer.concat([
          Buffer.from('BDG-HOLDER-1'),
          pk(mint).toBuffer(),
          key.toBuffer(),
          u(qty),
          tails[i + 1],
        ]),
      ),
      'hex',
    )
  }
  if (!Number.isSafeInteger(weight)) throw Error('Invalid CTO supply')
  const manifest = {
    mint,
    creator,
    slot,
    rows,
    amount,
    round,
    window,
    weight,
    root: tails[0].toString('hex'),
  }
  return { manifest, tails }
}
export function commit(program, payer, attestors, { manifest: m, tails }) {
  if (
    attestors.length !== 2 ||
    new Set([payer, ...attestors, m.creator].map(String)).size !== 4
  )
    throw Error('Two independent snapshot signatures required')
  return new TransactionInstruction({
    programId: pk(program),
    keys: [
      meta(payer, true, true),
      meta(ctoAddress(program, m.mint), true),
      ...attestors.map((k) => meta(k, false, true)),
    ],
    data: Buffer.concat([
      tag,
      Buffer.of(0),
      u(m.round),
      u(m.slot),
      u(m.amount),
      u(m.weight),
      u(m.rows.length),
      u(m.window),
      tails[0],
    ]),
  })
}
export function payout(
  program,
  payer,
  { manifest: m, tails },
  cursor,
  size = 16,
) {
  if (
    !Number.isInteger(cursor) ||
    cursor < 0 ||
    cursor >= m.rows.length ||
    size <= 0 ||
    size > 16
  )
    throw Error('Invalid holder payout page')
  const page = m.rows.slice(cursor, cursor + size)
  return new TransactionInstruction({
    programId: pk(program),
    keys: [
      meta(payer, true, true),
      meta(ctoAddress(program, m.mint), true),
      ...page.map(([key]) => meta(key, true)),
    ],
    data: Buffer.concat([
      tag,
      Buffer.of(1),
      u(m.round),
      u(cursor),
      tails[cursor + page.length],
      ...page.map(([, qty]) => u(qty)),
    ]),
  })
}
export const manifestPath = (folder, mint, round, slot) =>
  join(
    folder,
    'v3-' +
      String(pk(mint)) +
      '-' +
      Number(round) +
      '-' +
      Number(slot) +
      '.json',
  )
const emptySnapshots = new Map()
export function holderWorkDue(x, time) {
  return (
    dueHolders(x, time) &&
    (x.cursor < x.count || emptySnapshots.get(x.address) !== windowStart(time))
  )
}
export async function holderRound({
  now,
  program,
  p,
  payer,
  reserve: x,
  attestors,
  folder,
  scan,
  submit,
}) {
  if (!x?.active || x.credited === x.paid) return 'idle'
  if (x.address !== String(ctoAddress(program, p.mint)))
    throw Error('Wrong CTO reserve')
  if (x.cursor === x.count) {
    const amount = scheduledAmount(x, now)
    if (!amount) return 'waiting'
    const start = windowStart(now)
    if (emptySnapshots.get(x.address) === start) return 'no eligible holders'
    const snapshot = await scan(Math.max(x.firstSlot, x.slot + 1), start)
    if (
      snapshot.mint !== p.mint ||
      snapshot.creator !== p.owner ||
      snapshot.slot < Math.max(x.firstSlot, x.slot + 1)
    )
      throw Error('Invalid snapshot context')
    if (!snapshot.rows.length) {
      emptySnapshots.set(x.address, start)
      return 'no eligible holders'
    }
    emptySnapshots.delete(x.address)
    const plan = seal(snapshot, amount, x.round + 1, start)
    const path = manifestPath(
      folder,
      p.mint,
      plan.manifest.round,
      snapshot.slot,
    )
    fs.mkdirSync(folder, { recursive: true })
    const data = JSON.stringify(plan.manifest)
    if (!fs.existsSync(path))
      fs.writeFileSync(path, data, { flag: 'wx', flush: true })
    if (fs.readFileSync(path, 'utf8') !== data)
      throw Error('Conflicting snapshot at the same slot')
    await submit(
      commit(program, payer, attestors, plan),
      'ctoCommit',
      plan.manifest,
    )
    return 'committed'
  }
  const m = JSON.parse(
    fs.readFileSync(manifestPath(folder, p.mint, x.round, x.slot), 'utf8'),
  )
  const plan = seal(m, x.amount, x.round)
  if (
    m.mint !== p.mint ||
    m.creator !== p.owner ||
    m.window !== x.settled ||
    m.slot !== x.slot ||
    m.round !== x.round ||
    m.amount !== x.amount ||
    plan.manifest.weight !== x.weight ||
    m.rows.length !== x.count ||
    plan.tails[x.cursor]?.toString('hex') !== x.head ||
    plan.manifest.root !== m.root
  )
    throw Error('Snapshot differs from on-chain commitment')
  await submit(payout(program, payer, plan, x.cursor), 'ctoPay', plan.manifest)
  return 'paid'
}

// Run inside each independent attestor. The caller supplies its own historical
// account scan, not the list the fee payer asked it to approve.
export function checkCommitMessage(
  message,
  {
    program,
    payer,
    creator,
    mint,
    attestors,
    reserve,
    scan,
    now,
    snapshotTime,
  },
) {
  const txMessage = VersionedMessage.deserialize(message)
  const recipient = verifyFees(txMessage)
  const m = TransactionMessage.decompile(txMessage)
  if (
    !m.payerKey.equals(pk(payer)) ||
    m.instructions.length !== 4 ||
    scan.creator !== creator ||
    scan.mint !== mint ||
    !reserve.active ||
    reserve.address !== String(ctoAddress(program, mint)) ||
    reserve.cursor !== reserve.count ||
    windowStart(snapshotTime) !== windowStart(now) ||
    snapshotTime > now ||
    scan.slot < reserve.firstSlot ||
    scan.slot <= reserve.slot
  )
    throw Error('Unexpected CTO approval context')
  const expected = seal(
    scan,
    scheduledAmount(reserve, now),
    reserve.round + 1,
    windowStart(now),
  )
  const ix = commit(program, payer, attestors, expected)
  const bytes = new TransactionMessage({
    payerKey: pk(payer),
    recentBlockhash: m.recentBlockhash,
    instructions: withFees([ix], payer, recipient),
  })
    .compileToV0Message()
    .serialize()
  if (!Buffer.from(message).equals(Buffer.from(bytes)))
    throw Error('Holder snapshot approval mismatch')
  return expected.manifest
}
