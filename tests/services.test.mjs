import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  mkdirSync,
} from 'node:fs'
import { join } from 'node:path'
import { openWallet, registry, backupRegistry } from '../registry.mjs'
import { journal, bounded } from '../keeper-state.mjs'
import { tierTag, tierWords, holderLevels } from '../tiers.mjs'
import { witness } from '../witness.mjs'
import { demo, pk } from '../engine.mjs'
import { TransactionMessage } from '@solana/web3.js'
import { TOKEN_2022_PROGRAM_ID } from '@solana/spl-token'
import { commit, seal, ctoAddress } from '../cto.mjs'
import { withFees } from '../fee-instructions.mjs'
const tmp = (t) => {
  mkdirSync('data', { recursive: true })
  const dir = mkdtempSync('data/test-')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
test('wallet registry migration, concurrent readers, stale writers, rollback and verified recovery', async (t) => {
  const dir = tmp(t),
    file = join(dir, 'wallet.json')
  const one = { mint: 'a', n: 1 }
  writeFileSync(file, JSON.stringify([one]))
  const a = openWallet(file),
    b = openWallet(file)
  const next = [{ mint: 'b' }, one]
  try {
    a.save(next)
    assert.deepEqual(b.list(), next)
    assert.throws(() => b.save([one]), /another process/)
    assert.throws(
      () => a.save([{ mint: 'b', n: 2 }, { mint: 'b' }]),
      /Duplicate/,
    )
    assert.throws(() => a.save([one]), /drop/)
    assert.deepEqual(a.list(), next)
    const pending = journal(join(dir, 'operator.sqlite'), 5)
    pending.reserve('a', 'run', 'pending', 123)
    pending.close()
    await backupRegistry(dir, join(dir, 'backup'))
    const restored = journal(join(dir, 'backup', 'operator.sqlite'), 5)
    try {
      assert.throws(
        () => restored.reserve('a', 'run', 'again', 124),
        /unresolved/,
      )
    } finally {
      restored.close()
    }
    const copy = registry(join(dir, 'backup', 'wallet.sqlite'), null, {
      readOnly: true,
    })
    try {
      assert.deepEqual(copy.list(), next)
    } finally {
      copy.close()
    }
    assert.deepEqual(JSON.parse(readFileSync(file)), [one])
  } finally {
    a.close()
    b.close()
  }
})
test('keeper restarts without resubmission during RPC loss, expiry, and finalization races', async (t) => {
  const file = join(tmp(t), 'tx.sqlite')
  let op = journal(file, 3)
  op.reserve('a', 'deliver', 'sig', 123)
  op.close()
  op = journal(file, 3)
  try {
    const rpc = {
      getSignatureStatuses: async () => {
        throw Error('offline')
      },
      getBlockHeight: async () => 123,
    }
    await assert.rejects(op.reconcile(rpc, 'a'), /offline/)
    assert.throws(() => op.reserve('a', 'deliver', 'sig2', 124), /unresolved/)
    rpc.getSignatureStatuses = async () => ({ value: [null] })
    assert.equal(await op.reconcile(rpc, 'a'), 'pending')
    rpc.getBlockHeight = async () => 125
    assert.equal(await op.reconcile(rpc, 'a'), 'expired')
    op.reserve('a', 'deliver', 'sig2', 124)
    let count = 0
    rpc.getSignatureStatuses = async () => ({
      value: [count++ ? { confirmationStatus: 'finalized' } : null],
    })
    assert.equal(await op.reconcile(rpc, 'a'), 'finalized')
    op.reserve('a', 'deliver', 'sig3', 127)
    rpc.getSignatureStatuses = async () => ({
      value: [{ confirmationStatus: 'finalized', err: { failed: true } }],
    })
    assert.equal(await op.reconcile(rpc, 'a'), 'failed')
    assert.throws(() => op.reserve('b', 'run', 'sig4', 220), /limit/)
  } finally {
    op.close()
  }
})
test('keeper bounds concurrent RPC workloads', async () => {
  let n = 0,
    max = 0,
    count = 0
  await bounded(Array.from({ length: 40 }), 2, async () => {
    max = Math.max(max, ++n)
    await Promise.resolve()
    n--
    count++
  })
  assert.equal(count, 40)
  assert.equal(max, 2)
})
test('holder terms round trip without rounding loss', () => {
  const levels = [
    [1, 0.001],
    [50000, 0.275],
    [1000000000, 500],
  ]
  const [s1, s2, s3, s4] = tierWords(levels)
  assert.deepEqual(holderLevels({ commit: tierTag, s1, s2, s3, s4 }), levels)
  for (const invalid of [
    [],
    [[0, 1]],
    [[1, 0.0001]],
    [
      [1, 1],
      [2, 1],
    ],
    [
      [2, 1],
      [1, 2],
    ],
    [[1, 501]],
  ])
    assert.throws(() => tierWords(invalid))
})
test('CTO witness independently reconstructs balances and fails closed on missing, stale or altered data', async () => {
  const [program, payer, mint, creator, a, b, alice, bob] = [
    'program',
    'payer',
    'mint',
    'creator',
    'a',
    'b',
    'alice',
    'bob',
  ].map(demo)
  const attestors = [a, b],
    network = 'local',
    slot = 125,
    now = 43225
  const rows = [
    [alice, 1],
    [bob, 3],
  ].sort(([x], [y]) => (x < y ? -1 : 1))
  const plan = seal({ rows, mint, creator, slot }, 1e9, 1, 43200)
  const bytes = new TransactionMessage({
    payerKey: pk(payer),
    recentBlockhash: demo('block'),
    instructions: withFees([commit(program, payer, attestors, plan)], payer),
  })
    .compileToV0Message()
    .serialize()
  const data = Buffer.alloc(208)
  data.write('BDGCTO03')
  pk(mint).toBuffer().copy(data, 8)
  pk(creator).toBuffer().copy(data, 40)
  data.writeBigUInt64LE(1000000000n, 72)
  data.writeBigUInt64LE(100n, 88)
  data.writeBigUInt64LE(21600n, 184)
  const rpc = {
    getGenesisHash: async () => network,
    getSlot: async () => 130,
    getBlockTime: async (n) => (n === slot ? 43210 : now),
    isBlockhashValid: async () => ({ value: true }),
    getAccountInfo: async () => ({ owner: pk(program), lamports: 1e9, data }),
  }
  const record = {
    slot,
    mint,
    network,
    complete: true,
    mintAccount: { owner: TOKEN_2022_PROGRAM_ID, data: Buffer.alloc(82) },
    accounts: rows.map(([owner, qty]) => {
      const d = Buffer.alloc(165)
      pk(mint).toBuffer().copy(d)
      pk(owner).toBuffer().copy(d, 32)
      d.writeBigUInt64LE(BigInt(qty), 64)
      d[108] = 1
      return {
        pubkey: pk(demo('ata' + owner)),
        account: { data: d, owner: TOKEN_2022_PROGRAM_ID },
      }
    }),
  }
  record.mintAccount.data.writeBigUInt64LE(4n, 36)
  record.mintAccount.data[45] = 1
  let signed = 0
  const check = async (actor) =>
    witness({
      rpc,
      network,
      program,
      payer,
      attestors,
      actor,
      archive: async () => record,
      verifyProgram: async () => true,
      sign: () => ++signed,
    }).attest(bytes, { actor, program, mint, network, manifest: plan.manifest })
  await check(a)
  await check(b)
  record.slot++
  await assert.rejects(check(a))
  record.slot--
  record.accounts[0].account.data.writeBigUInt64LE(0n, 64)
  await assert.rejects(check(b))
  record.accounts.pop()
  await assert.rejects(check(a))
  assert.equal(signed, 2)
})

import { remember, recoverIssue } from '../receipts.mjs'
import { hash } from '../engine.mjs'
import { releaseIssues, checkIdentity } from '../release-config.mjs'
test('launch receipt survives a browser exit and requires finality, exact message and mint context', async () => {
  const owner = demo('author'),
    alt = demo('table'),
    message = {
      staticAccountKeys: [owner, alt],
      serialize: () => Buffer.from('issue'),
    }
  const p = { owner, launchDigests: [hash(message.serialize())] }
  const rpc = {
    getBlockHeight: async () => 5,
    getSignatureStatuses: async () => ({ value: [null] }),
  }
  const save = () => {}
  remember(p, { alt, lastValidBlockHeight: 10 }, 'setup', message)
  assert.throws(() => remember(p, { alt }, 'again', message))
  assert.equal(await recoverIssue(rpc, p, save), 'pending')
  rpc.getSignatureStatuses = async () => ({
    value: [{ confirmationStatus: 'finalized' }],
  })
  rpc.getTransaction = async () => ({
    transaction: { message },
    slot: 142,
    meta: { err: null },
  })
  assert.equal(await recoverIssue(rpc, p, save), 'finalized')
  assert.equal(p.alt, alt)
  remember(p, { launch: true, lastValidBlockHeight: 15 }, 'mint', message)
  const q = structuredClone(p)
  const receipt = await rpc.getTransaction()
  rpc.getTransaction = async () => ({
    ...receipt,
    transaction: {
      message: { ...message, serialize: () => Buffer.from('other') },
    },
  })
  await assert.rejects(recoverIssue(rpc, q, save), /mismatch/)
  assert.equal(q.launchSignature, undefined)
  rpc.getTransaction = async () => receipt
  assert.equal(await recoverIssue(rpc, q, save), 'finalized')
  assert.equal(q.launchSignature, 'mint')
  assert.equal(await recoverIssue(rpc, q, save), 'idle')
})
test('production gate pins executable and authority and blocks missing operator setup', () => {
  const issues = releaseIssues({}, Buffer.alloc(0), { operator: true })
  assert.ok(issues.some((x) => x.includes('SIGNER_MODULE')))
  assert.ok(issues.some((x) => x.includes('CTO_SNAPSHOT_A')))
  const e = { RELEASE_SHA256: 'known', UPGRADE_AUTHORITY: 'immutable' }
  const identity = { verified: true, hash: 'known', upgradeAuthority: null }
  assert.ok(checkIdentity(identity, e))
  assert.ok(!checkIdentity({ ...identity, upgradeAuthority: 'unexpected' }, e))
  assert.ok(!checkIdentity({ ...identity, hash: 'other' }, e))
})
