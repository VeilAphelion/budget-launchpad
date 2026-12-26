import {
  Transaction,
  Keypair,
  SystemProgram,
  ComputeBudgetProgram,
} from '@solana/web3.js'
import * as P from '@pump-fun/pump-sdk'
import { addresses, instruction, sdk, update, distribute } from '../chain.mjs'
import { demo, rules, shares, pk, decode } from '../engine.mjs'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
const wallet = Keypair.generate(),
  token = Keypair.generate(),
  user = wallet.publicKey,
  mint = token.publicKey,
  program = demo('program')
const a = addresses(mint, program)
const r = rules(
  {
    mode: 'Dev Cap',
    owner: String(user),
    mint: String(mint),
    community: demo('fund'),
    devBps: 10000,
    cap: '0.5',
  },
  { platformBps: 500, platform: demo('platform') },
)
const ws = Buffer.alloc(82)
ws[44] = 9
ws[45] = 1
const tx = [],
  accounts = {
    So11111111111111111111111111111111111111112: {
      owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
      data: [ws.toString('base64')],
      lamports: 1e9,
    },
  }
function push(name, ix, fail = false) {
  if (['buy', 'sell'].includes(name)) {
    const dest = [ix].flat().at(-1).keys[13].pubkey
    accounts[dest] = {
      owner: String(SystemProgram.programId),
      data: [''],
      lamports: 1e9,
    }
  }
  let t = new Transaction({
    feePayer: user,
    recentBlockhash: String(Keypair.generate().publicKey),
  }).add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 800000 }),
    ...[ix].flat(),
  )
  t.sign(wallet, ...(name === 'create' ? [token] : []))
  tx.push([name, t.serialize().toString('base64'), fail])
}
const fund = (lamports) =>
  SystemProgram.transfer({
    fromPubkey: user,
    toPubkey: P.creatorVaultPda(a.config),
    lamports,
  })
for (let wallet of [user, r.community, r.platform])
  accounts[wallet] = {
    owner: String(SystemProgram.programId),
    data: [''],
    lamports: 100e9,
  }
push(
  'create',
  await sdk.createV2Instruction({
    mint,
    user,
    creator: user,
    name: 'Studio',
    symbol: 'TEST',
    uri: 'https://example.org/meta',
    mayhemMode: false,
  }),
)
push('init', instruction(program, user, r, 'init'))
push(
  'open',
  await sdk.createFeeSharingConfig({ creator: user, mint, pool: null }),
)
push('premature', instruction(program, user, r, 'run'), true)
const spl = await import('@solana/spl-token')
const BN = (await import('bn.js')).default
const userAta = spl.getAssociatedTokenAddressSync(
  mint,
  user,
  false,
  spl.TOKEN_2022_PROGRAM_ID,
)
push('buy', [
  spl.createAssociatedTokenAccountIdempotentInstruction(
    user,
    userAta,
    user,
    mint,
    spl.TOKEN_2022_PROGRAM_ID,
  ),
  await sdk.getBuyExactQuoteInV3InstructionRaw({
    user,
    mint,
    spendableQuoteIn: new BN(1000000000),
    minTokensOut: new BN(10000000),
  }),
])
push(
  'sell',
  await sdk.getSellV3InstructionRaw({
    user,
    mint,
    amount: new BN(1000000000),
    quoteAmount: new BN(1),
  }),
)
push(
  'sweep',
  await sdk.sweepCreatorFeeInstruction({
    mint,
    payer: user,
    creator: a.config,
    quoteMint: spl.NATIVE_MINT,
  }),
)
push('pending', fund(100000000))
const next = shares(r, a.vault, false)
push('lock', await update(mint, user, [user], next, false))
push('reconfigure', await update(mint, user, [a.vault], next, false), true)
push('deposit', fund(2000000000))
push('distribute', await distribute(mint, user, { shareholders: next }, false))
push('execute', instruction(program, user, r, 'run'))
push('replay', instruction(program, user, r, 'run'), true)
const {
  getAssociatedTokenAddressSync: ata,
  NATIVE_MINT,
  TOKEN_PROGRAM_ID,
} = await import('@solana/spl-token')
const authority = P.ammCreatorVaultPda(a.config),
  acct = ata(NATIVE_MINT, authority, true)
const bytes = Buffer.alloc(165)
NATIVE_MINT.toBuffer().copy(bytes)
authority.toBuffer().copy(bytes, 32)
bytes.writeBigUInt64LE(1000000000n, 64)
bytes[108] = 1
bytes.writeUInt32LE(1, 109)
bytes.writeBigUInt64LE(2039280n, 113)
accounts[acct] = {
  owner: String(TOKEN_PROGRAM_ID),
  data: [bytes.toString('base64')],
  lamports: 1002039280,
}
const pool = Buffer.alloc(400)
Buffer.from([241, 154, 109, 4, 17, 177, 109, 188]).copy(pool)
P.pumpPoolAuthorityPda(mint).toBuffer().copy(pool, 11)
mint.toBuffer().copy(pool, 43)
NATIVE_MINT.toBuffer().copy(pool, 75)
a.config.toBuffer().copy(pool, 211)
accounts[a.pool] = {
  owner: String(P.PUMP_AMM_PROGRAM_ID),
  data: [pool.toString('base64')],
  lamports: 1e7,
}
push('after', await distribute(mint, user, { shareholders: next }, true))
push('cap reached', instruction(program, user, { ...r, nonce: 1 }, 'run'))
fs.writeFileSync(
  'data/case.json',
  JSON.stringify({
    curve: a.curve,
    program,
    tx,
    accounts,
    watch: [a.vault, a.config, r.community, r.platform],
  }),
)
const run = spawnSync(process.env.TESTVM || './testvm.exe', [], {
  encoding: 'utf8',
  windowsHide: true,
})
console.log(run.stdout, run.stderr)
assert.equal(run.status, 0)
const lines = run.stdout
  .trim()
  .split(/\r?\n/)
  .slice(-4)
  .map((s) => s.split(' '))
const state = decode(Buffer.from(lines[0][2], 'base64'))
assert.equal(state.paid, 500000000)
assert.ok(state.total > 2990000000 && state.total <= 3002039280)
assert.equal(
  +lines[2][1],
  100e9 + state.total - state.paid - Math.floor(state.total / 20),
)
assert.equal(+lines[3][1], 100e9 + Math.floor(state.total / 20))
