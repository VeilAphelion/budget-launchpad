import { withFees } from '../fee-instructions.mjs'
import {
  interval,
  minimum,
  windowStart,
  scheduledAmount,
  dueHolders,
} from '../cto-policy.mjs'
import { settleSimulation } from '../sandbox.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demo, pk } from '../engine.mjs'
import {
  ctoAddress,
  buildSnapshot,
  seal,
  commit,
  payout,
  checkCommitMessage,
  decodeReserve,
} from '../cto.mjs'
import { TOKEN_2022_PROGRAM_ID } from '@solana/spl-token'
import { TransactionMessage } from '@solana/web3.js'
const [program, payer, mint, creator, a, b] = [
  'program',
  'delivery',
  'mint',
  'owner',
  'a',
  'b',
].map(demo)
const attestors = [demo('cto-a'), demo('cto-b')]
const reserve = {
  active: true,
  address: String(ctoAddress(program, mint)),
  credited: minimum,
  window: interval,
  cutoff: 0,
  settled: 0,
  paid: 0,
  cursor: 0,
  count: 0,
  round: 0,
  slot: 0,
  firstSlot: 100,
}
const account = (owner, n, key = owner) => {
  const data = Buffer.alloc(165)
  pk(mint).toBuffer().copy(data)
  pk(owner).toBuffer().copy(data, 32)
  data.writeBigUInt64LE(BigInt(n), 64)
  data[108] = 1
  return {
    pubkey: pk(demo(key)),
    account: { data, owner: TOKEN_2022_PROGRAM_ID },
  }
}
test('CTO merges accounts, ignores the creator, empty balances and PDAs, and rejects duplicate records', () => {
  const rows = [
    account(a, 1),
    account(b, 3),
    account(a, 8, 'a2'),
    account(creator, 1e9),
    account(reserve.address, 5),
    account(demo('empty'), 0),
  ]
  const x = buildSnapshot(mint, creator, 120, rows)
  assert.deepEqual(Object.fromEntries(x.rows), { [a]: 9, [b]: 3 })
  assert.equal(
    seal(x, 101, 1, interval * 2).manifest.root,
    seal(
      buildSnapshot(mint, creator, 120, [...rows].reverse()),
      101,
      1,
      interval * 2,
    ).manifest.root,
  )
  assert.throws(() => buildSnapshot(mint, creator, 120, [...rows, rows[0]]))
  assert.throws(() => buildSnapshot(b, creator, 120, rows))
  assert.notEqual(String(ctoAddress(program, b)), reserve.address)
})
test('a witness independently rebuilds the exact transaction, including all recipients, terms and budget', () => {
  const opts = {
    program,
    payer,
    creator,
    mint,
    attestors,
    reserve,
    now: interval * 2 + 25,
    snapshotTime: interval * 2 + 10,
    scan: buildSnapshot(mint, creator, 120, [account(a, 3), account(b, 4)]),
  }
  const plan = seal(opts.scan, minimum, 1, interval * 2)
  const encode = (ix) =>
    new TransactionMessage({
      payerKey: pk(payer),
      recentBlockhash: demo('block'),
      instructions: withFees([ix], payer),
    })
      .compileToV0Message()
      .serialize()
  const bytes = encode(commit(program, payer, attestors, plan))
  assert.deepEqual(checkCommitMessage(bytes, opts), plan.manifest)
  assert.throws(() =>
    checkCommitMessage(bytes, { ...opts, snapshotTime: interval * 2 - 1 }),
  )
  assert.throws(() =>
    checkCommitMessage(bytes, {
      ...opts,
      now: interval * 3,
      snapshotTime: interval * 3,
    }),
  )
  assert.throws(() =>
    checkCommitMessage(bytes, {
      ...opts,
      reserve: { ...reserve, settled: interval * 2 },
    }),
  )
  assert.throws(() =>
    checkCommitMessage(bytes, {
      ...opts,
      scan: { ...opts.scan, rows: [[a, 7]] },
    }),
  )
  assert.throws(() =>
    checkCommitMessage(bytes, {
      ...opts,
      reserve: { ...reserve, credited: 200 },
    }),
  )
  assert.throws(() =>
    checkCommitMessage(bytes, { ...opts, scan: { ...opts.scan, slot: 121 } }),
  )
  assert.throws(() =>
    checkCommitMessage(encode(payout(program, payer, plan, 0)), opts),
  )
})
test('CTO snapshots paginate without losing wallets and reject a reserve from another mint', () => {
  const plan = seal(
    buildSnapshot(
      mint,
      creator,
      120,
      Array.from({ length: 51 }, (_, i) => account(demo('holder-' + i), i + 1)),
    ),
    9999999,
    1,
    interval * 2,
  )
  const pages = [0, 16, 32, 48].map((i) => payout(program, payer, plan, i))
  assert.deepEqual(
    pages.flatMap((x) => x.keys.slice(2).map((k) => String(k.pubkey))),
    plan.manifest.rows.map(([wallet]) => wallet),
  )
  assert.throws(() => payout(program, payer, plan, 51))
  const data = Buffer.alloc(208)
  data.write('BDGCTO03')
  pk(mint).toBuffer().copy(data, 8)
  pk(creator).toBuffer().copy(data, 40)
  const vault = { owner: pk(program), data, lamports: 2000000 }
  assert.equal(decodeReserve(program, mint, vault, creator).active, true)
  assert.throws(() => decodeReserve(program, b, vault, creator))
})

test('only four UTC boundaries, no early scan or duplicate, pending pages resume immediately', async () => {
  assert.equal(interval, 21600)
  assert.equal(minimum, 1e9)
  const start = Date.parse('2026-10-10T06:00:00Z') / 1000
  assert.equal(windowStart(start + interval - 1), start)
  const x = { ...reserve, window: start, cutoff: minimum - 1 }
  assert.equal(dueHolders(x, start + interval - 1), false)
  assert.equal(scheduledAmount(x, start + interval), minimum)
  assert.equal(
    scheduledAmount({ ...x, credited: 3e9, cutoff: minimum }, start),
    minimum,
  )
  assert.equal(
    scheduledAmount({ ...x, settled: start, cutoff: minimum }, start),
    0,
  )
  assert.equal(
    dueHolders(
      { ...x, count: 2, cursor: 1, paid: minimum - 1, settled: start },
      start,
    ),
    true,
  )
  assert.equal(scheduledAmount({ ...x, paid: 1 }, start + interval * 20), 0)
  const { holderRound } = await import('../cto.mjs')
  const args = {
    reserve: x,
    p: { mint, owner: creator },
    program,
    now: start,
    scan: () => assert.fail('No scan below 1 SOL'),
  }
  assert.equal(await holderRound(args), 'waiting')
  let scans = 0
  const empty = {
    ...args,
    now: start + interval,
    scan: () => {
      scans++
      return buildSnapshot(mint, creator, 120, [])
    },
  }
  assert.equal(await holderRound(empty), 'no eligible holders')
  assert.equal(await holderRound(empty), 'no eligible holders')
  assert.equal(scans, 1)
  assert.equal(
    await holderRound({ ...empty, now: empty.now + interval }),
    'no eligible holders',
  )
  assert.equal(scans, 2)
})
test('simulation carries fees forward and pays only the balance at cutoff, without another trade', () => {
  const p = {
    events: [],
    owner: creator,
    simHolders: { [creator]: 100, [a]: 3, [b]: 1 },
    simCto: { ...reserve, balances: {}, cutoff: minimum - 1 },
  }
  assert.equal(settleSimulation(p, interval + 1), false)
  assert.ok(settleSimulation(p, interval * 2))
  assert.deepEqual(p.simCto.balances, { [a]: 750000000, [b]: 250000000 })
  const x = p.simCto
  x.window = interval * 2
  x.cutoff = x.credited
  x.credited += minimum + 1
  assert.equal(settleSimulation(p, interval * 3 - 1), false)
  assert.ok(settleSimulation(p, interval * 3))
  assert.equal(x.paid, x.credited)
  assert.equal(p.events.length, 2)
})
