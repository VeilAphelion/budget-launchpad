import test from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SystemProgram } from '@solana/web3.js'
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { mainnet } from '../authority.mjs'
import { demo, pk } from '../engine.mjs'
import { journal } from '../keeper-state.mjs'
import { dailyBudget, payerCost } from '../operator-budget.mjs'
import { checkBudgetMint } from '../budget-mint.mjs'
import {
  owner,
  platform,
  treasuryTransfer,
  payouts,
  preview,
} from '../treasury.mjs'
import { remote, remoteConfig } from '../ops/remote.mjs'
import { releaseIssues } from '../release-config.mjs'

test('operating budget counts cost across mints, restarts, older journals and a rolling day', (t) => {
  assert.equal(dailyBudget({}), 150000000)
  assert.throws(() => dailyBudget({ KEEPER_DAILY_LAMPORTS: 150000001 }))
  const dir = mkdtempSync(join(tmpdir(), 'budget-ops-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'journal.sqlite')
  const old = new DatabaseSync(file)
  old.exec(
    "CREATE TABLE operations(signature TEXT PRIMARY KEY,mint TEXT,action TEXT,lastHeight INTEGER,sent INTEGER,status TEXT); INSERT INTO operations VALUES('old','old','run',40,1,'finalized');",
  )
  old.close()
  const now = 86400001
  let op = journal(file, 135, 150000000)
  assert.throws(() => op.reserve('a', 'run', 's', 100, now - 1, 1), /budget/)
  op.reserve('a', 'run', 's', 100, now, 149000000)
  op.close()
  op = journal(file, 135, 150000000)
  try {
    assert.throws(() => op.reserve('b', 'deliver', 't', 101, now + 1), /cost/)
    assert.throws(
      () => op.reserve('b', 'deliver', 't', 101, now + 1, 1000001),
      /budget/,
    )
    op.reserve('b', 'deliver', 't', 101, now + 1, 1000000)
    assert.deepEqual(op.usage(now + 1), {
      spent: 150000000,
      sent: 2,
      remaining: 0,
      transactionsLeft: 133,
    })
    assert.throws(
      () => op.reserve('c', 'repurchase', 'u', 102, now + 86399999, 1),
      /budget/,
    )
    op.reserve('c', 'repurchase', 'u', 102, now + 86400000, 149000000)
  } finally {
    op.close()
  }
})
test('unsigned simulation includes rent with a fee and tip floor, missing values stop submission', async () => {
  const run = (patch) =>
    payerCost('tx', async (req) => {
      const { method, params } = JSON.parse(req.body)
      assert.equal(method, 'simulateTransaction')
      assert.equal(params[1].sigVerify, false)
      return Response.json({
        result: {
          value: {
            fee: 105000,
            err: null,
            preBalances: [5000000],
            postBalances: [2000000],
            ...patch,
          },
        },
      })
    })
  assert.equal(await run({}), 3000000)
  assert.equal(await run({ postBalances: [6000000] }), 1105000)
  for (const patch of [{ fee: null }, { preBalances: [] }, { err: 'failed' }])
    await assert.rejects(run(patch))
})
test('treasury only debits the derived platform SOL account and requires the owner', async () => {
  const row = { address: demo('recipient'), sol: '0.001' }
  const rows = [row, { address: demo('alternate'), sol: '0.002' }]
  const tx = treasuryTransfer(rows, demo('hash'))
  const msg = tx.compileMessage()
  assert.equal(msg.header.numRequiredSignatures, 1)
  assert.equal(String(msg.accountKeys[0]), owner)
  assert.equal(tx.instructions.length, 2)
  for (const ix of tx.instructions) {
    assert.equal(String(ix.keys[0].pubkey), platform)
    assert.equal(String(ix.keys[1].pubkey), owner)
    assert.ok(ix.keys[1].isSigner)
  }
  assert.throws(() => treasuryTransfer(rows, demo('hash'), row.address))
  for (const batch of [
    [row, row],
    [],
    [{ ...row, address: platform }],
    [{ ...row, sol: '0.0000000001' }],
  ])
    assert.throws(() => payouts(batch))
  const account = {
    lamports: 5000000,
    data: Buffer.alloc(0),
    owner: SystemProgram.programId,
  }
  const rpc = {
    getGenesisHash: async () => mainnet,
    getAccountInfo: async () => account,
    getMinimumBalanceForRentExemption: async () => 330000,
    getMultipleAccountsInfo: async () => [null, null],
    getLatestBlockhash: async () => ({ blockhash: demo('hash') }),
    getFeeForMessage: async () => ({ value: 5000 }),
    simulateTransaction: async () => ({ value: { err: null } }),
  }
  assert.equal((await preview(rpc, rows)).left, 2000000)
  account.lamports = 3000000
  await assert.rejects(preview(rpc, rows), /treasury reserve/)
})
test('Holders validates the finalized mint against collateral rules', async () => {
  const data = Buffer.alloc(170)
  data[44] = 6
  data[45] = 1
  data[165] = 1
  data[166] = 18
  data.writeBigUInt64LE(100n, 36)
  const account = { owner: TOKEN_2022_PROGRAM_ID, data }
  const check = () =>
    checkBudgetMint(
      {
        getAccountInfo: async (_, commitment) => {
          assert.equal(commitment, 'finalized')
          return account
        },
      },
      demo('mint'),
    )
  assert.equal((await check()).supplyRaw, '100')
  for (const i of [44, 45, 46, 165, 166, 168]) {
    const before = data[i]
    data[i] = 7
    await assert.rejects(check())
    data[i] = before
  }
  account.owner = TOKEN_PROGRAM_ID
  await assert.rejects(check())
  account.data = data.subarray(0, 82)
  assert.equal((await check()).decimals, 6)
  assert.ok(
    releaseIssues({ REQUIRE_HOLDERS: 'yes' }, Buffer.alloc(0)).includes(
      'Holders needs BUDGET_MINT',
    ),
  )
})
test('remote signatures bind exact bytes, actor and witness slot without accepting keeper-supplied balances', async () => {
  const pair = await webcrypto.subtle.generateKey('Ed25519', false, [
    'sign',
    'verify',
  ])
  const actor = String(
    pk(new Uint8Array(await webcrypto.subtle.exportKey('raw', pair.publicKey))),
  )
  const mint = demo('mint'),
    program = demo('program')
  const env = { CTO_SNAPSHOT_A: actor, PROGRAM_ID: program }
  const bytes = Buffer.from('offline test')
  const signature = Buffer.from(
    await webcrypto.subtle.sign('Ed25519', pair.privateKey, bytes),
  ).toString('base64')
  const attest = remote(
    'CTO_A',
    env,
    { origins: ['', 'https://a.invalid'] },
    async (url, tls, payload) => {
      assert.equal(url, 'https://a.invalid/attest')
      assert.deepEqual(payload.manifest, { mint, slot: 13 })
      return { signature }
    },
  )
  const context = {
    actor,
    mint,
    program,
    network: mainnet,
    manifest: { mint, slot: 13, rows: [] },
  }
  assert.equal((await attest(bytes, context)).length, 64)
  await assert.rejects(attest(Buffer.from('changed'), context), /signature/)
  await assert.rejects(attest(bytes, { ...context, actor: mint }), /context/)
  assert.throws(
    () =>
      remoteConfig({
        SIGNER_ORIGIN: 'https://a.invalid',
        CTO_A_ORIGIN: 'https://a.invalid',
        CTO_B_ORIGIN: 'https://a.invalid',
      }),
    /distinct/,
  )
})
