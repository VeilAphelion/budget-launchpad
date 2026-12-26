import { creatorTimeout, HOLDER_TERMS, SHARED_FEES, SHARED_HOLDERS, SHARED_RETAIN } from './compatibility.mjs'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { PublicKey, Keypair } from '@solana/web3.js'
export const hash = (s) => createHash('sha256').update(s).digest('hex')
export const pk = (s) => new PublicKey(s)
export const demo = (s) =>
  Keypair.fromSeed(
    Buffer.from(hash('local-only:' + s), 'hex'),
  ).publicKey.toString()
export const fields =
  'platformBps devBps salary period cap timeout job deadline quorum age minimum start target liquidity sustain burnRate second firstBps'.split(
    ' ',
  )
export const live =
  'born nonce paid periodId spent beat paused reserved jobStatus approvals proposed since last stage carry devCarry burn total sampling rentPaid priceTime'.split(
    ' ',
  )
export const keys =
  'mint owner community platform reviewer worker oracle v1 v2 v3 v4 v5'.split(
    ' ',
  )
export const actions =
  'init run heartbeat pause accept cancel approve observe burn'.split(' ')
export const u = (n) => {
  let b = Buffer.alloc(8)
  b.writeBigUInt64LE(BigInt(n))
  return b
}
export function num(v, scale = 0) {
  const s = String(v ?? 0)
  if (!/^\d+(\.\d+)?$/.test(s) || (s.split('.')[1]?.length || 0) > scale)
    throw Error('Invalid amount or precision')
  const n = BigInt(s.split('.')[0] + (s.split('.')[1] || '').padEnd(scale, '0'))
  if (n > 9007199254740991n) throw Error('Value too large')
  return Number(n)
}
export const modes = [
  'Milestone Fees',
  'Dev Salary',
  'Dev Cap',
  'Dead Man’s Switch',
  'Work Escrow',
  'Multisig',
  'Dynamic Fees',
  'Zero Dev',
  'Static Split',
]
export function rules(f, c) {
  if (!modes.includes(f.mode)) throw Error('Unknown policy')
  let community = f.community
  const holders = f.holderFees === '1'
  const shared = c.sharedTreasury && [modes[0],modes[2],modes[6],modes[7]].includes(f.mode)
    && !f.terms && !+f.futureBps && !+f.salary && !+f.takeover && !+f.burnRate && !+f.job && !+f.quorum
  const retain = f.retainFees === '1'
  if (retain && (!shared || f.mode !== modes[7] || holders || +f.buyback || community || +f.devBps))
    throw Error('Treasury accumulation requires no payout recipients')
  if (
    holders &&
    (![modes[0], modes[2], modes[6], modes[7]].includes(f.mode) ||
      +f.buyback ||
      community ||
      f.terms ||
      +f.burnRate ||
      (f.mode === modes[7] ? +f.devBps : !(+f.devBps > 0)))
  )
    throw Error('Conflicting holder fee route')
  if ((holders || +f.buyback || retain || (shared && [modes[0], modes[2]].includes(f.mode) && +f.devBps === 10000)) && !community) {
    if (+f.job || +f.futureBps || +f.takeover || f.mode === 'Static Split')
      throw Error('This rule requires a separate payout wallet.')
    // The plan format requires a nonzero treasury key even for a zero transfer.
    // No account is created here. makePlan binds actual fees to the launch PDA.
    community = PublicKey.findProgramAddressSync(
      [Buffer.from('no-payout'), pk(f.mint).toBuffer()],
      pk(c.program),
    )[0].toString()
  }
  if (!community) throw Error('Enter a payout wallet address.')
  const r = {
    mint: f.mint,
    owner: f.owner,
    community,
    platform: c.platform,
    worker: f.worker || community,
    reviewer: f.reviewer || f.owner,
    oracle: c.oracle || community,
    terms: shared ? (retain ? SHARED_RETAIN : holders ? SHARED_HOLDERS : SHARED_FEES)
      : holders ? HOLDER_TERMS : hash(f.terms || ''),
    platformBps: c.platformBps,
  }
  const voters = (f.voters || '').split(/[\s,]+/).filter(Boolean)
  if (voters.length > 5) throw Error('At most five signers')
  for (let i = 1; i <= 5; i++)
    r['v' + i] = voters[i - 1] || PublicKey.default.toString()
  for (let k of keys)
    if (pk(r[k]).toString() !== r[k]) throw Error('Invalid ' + k)
  for (let k of fields.slice(1))
    r[k] = num(
      f[k] || 0,
      ['salary', 'cap', 'job', 'minimum'].includes(k)
        ? 9
        : k === 'burnRate'
          ? 6
          : 0,
    )
  if (f.mode !== 'Static Split' && f.timeout == null)
    r.timeout = creatorTimeout(r)
  if (r.job && !f.terms?.trim()) throw Error('Specify acceptance criteria')
  if (r.target && !c.oracle) throw Error('No independent oracle configured')
  if (
    r.devBps > 10000 ||
    r.platformBps >= 10000 ||
    r.owner === r.platform ||
    r.owner === r.community
  )
    throw Error('Invalid split or conflicting recipients')
  const required = [
    r.target,
    r.salary,
    r.cap,
    r.timeout,
    r.job,
    r.quorum,
    1,
    +!r.devBps,
    1,
  ]
  if (!required[modes.indexOf(f.mode)]) throw Error('Missing rule threshold')
  if (f.mode === 'Static Split' && fields.slice(2).some((k) => r[k]))
    throw Error('Static shares cannot enforce conditions')
  return r
}
export function encode(r) {
  return Buffer.concat([
    ...keys.map((k) => pk(r[k]).toBuffer()),
    Buffer.from(r.terms, 'hex'),
    ...fields.map((k) => u(r[k])),
  ])
}
export function decode(b) {
  if (b.length !== 728) throw Error('Unexpected registry size')
  const r = {}
  let i = 0
  for (let k of keys) {
    r[k] = pk(b.subarray(i, i + 32)).toString()
    i += 32
  }
  r.terms = b.subarray(i, i + 32).toString('hex')
  i += 32
  for (let k of [...fields, ...live]) {
    r[k] = Number(b.readBigUInt64LE(i))
    if (!Number.isSafeInteger(r[k])) throw Error('Unsafe integer')
    i += 8
  }
  return r
}
export function payload(action, r, args = []) {
  const op = actions.indexOf(action)
  if (op < 0) throw Error('Unknown action')
  return Buffer.concat([
    Buffer.from([op]),
    action === 'init' ? encode(r) : Buffer.concat(args.map(u)),
  ])
}
export function step(action, r, actor, time, balance, args = []) {
  const x = spawnSync(
    process.platform === 'win32' ? './budget.exe' : './target/debug/budget',
    [
      String(time),
      String(balance),
      pk(actor).toBuffer().toString('hex'),
      payload(action, r, args).toString('hex'),
      action === 'init'
        ? ''
        : Buffer.concat([encode(r), ...live.map((k) => u(r[k] ?? 0))]).toString(
            'hex',
          ),
    ],
    { cwd: import.meta.dirname, encoding: 'utf8', windowsHide: true },
  )
  if (x.error) throw x.error
  if (x.status !== 0)
    throw Error(
      action === 'init'
        ? 'Invalid policy. Check thresholds, recipients and signers.'
        : 'Blocked by policy. Check balance, time, signer and prior approvals.',
    )
  const b = Buffer.from(x.stdout, 'hex'),
    state = decode(b.subarray(0, -48))
  const out = Object.fromEntries(
    ['platform', 'dev', 'community', 'worker', 'offer', 'burned'].map(
      (k, i) => [k, Number(b.readBigUInt64LE(b.length - 48 + 8 * i))],
    ),
  )
  return { state, out }
}
export function shares(r, vault, flat) {
  if (!flat) return [{ address: pk(vault), shareBps: 10000 }]
  const map = new Map(),
    dev = Math.floor(((10000 - r.platformBps) * r.devBps) / 10000)
  for (let [k, n] of [
    [r.platform, r.platformBps],
    [r.owner, dev],
    [r.community, 10000 - dev - r.platformBps],
  ])
    if (n) map.set(k, (map.get(k) || 0) + n)
  return [...map].map(([k, shareBps]) => ({ address: pk(k), shareBps }))
}
