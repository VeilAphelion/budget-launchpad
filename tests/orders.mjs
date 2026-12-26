import { verifyFees } from '../fee-policy.js'
// Offline only. No live wallet, RPC or submission.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { dirname, resolve } from 'node:path'
import * as W from '@solana/web3.js'
import * as P from '@pump-fun/pump-sdk'
import {
  TOKEN_2022_PROGRAM_ID as t,
  NATIVE_MINT as sol,
  TOKEN_PROGRAM_ID as spl,
} from '@solana/spl-token'
import BN from 'bn.js'
import { readMarket, prepareOrder } from '../live-chain.mjs'
import { compile } from '../chain.mjs'
import { review } from '../order-review.js'
import { ticks } from '../live-stream.mjs'
const vm = spawn(
  process.env.VM_PYTHON ||
    resolve(dirname(process.execPath), '../../python/python.exe'),
  ['-u', 'vm.py'],
  {
    cwd: 'bank',
    windowsHide: true,
    env: {
      ...process.env,
      PYTHONPATH:
        process.env.VM_PACKAGES ||
        resolve('../outputs/halving-v1/sbf-tools/py'),
    },
    stdio: ['pipe', 'pipe', 'inherit'],
  },
)
const lines = createInterface({ input: vm.stdout })[Symbol.asyncIterator]()
async function call(op, x = {}) {
  vm.stdin.write(JSON.stringify({ op, ...x }) + '\n')
  const a = JSON.parse((await lines.next()).value)
  if (a?.exception) throw Error(a.exception)
  return a
}
const snap = JSON.parse(readFileSync('bank/snapshot.json'))
const [trader, issuer, token, prog] = Array.from({ length: 4 }, () =>
  W.Keypair.generate(),
)
const [user, creator, mint, program] = [trader, issuer, token, prog].map(
  (k) => k.publicKey,
)
const many = async (keys) =>
  (await call('get', { keys: keys.map(String) })).map(
    (a) =>
      a && {
        lamports: a[0],
        owner: new W.PublicKey(a[1]),
        data: Buffer.from(a[2], 'base64'),
        executable: a[3],
      },
  )
let slot = snap.slot
const now = () => Math.floor(Date.now() / 1000)
const client = {
  getMultipleAccountsInfo: many,
  getAccountInfo: async (k) => (await many([k]))[0],
  getMinimumBalanceForRentExemption: (n) => (128 + n) * snap.rate,
  getMultipleAccountsInfoAndContext: async (keys) => ({
    value: await many(keys),
    context: { slot },
  }),
  getLatestBlockhash: async () => ({ blockhash: await call('hash') }),
  getFeeForMessage: async () => ({ value: 105000 }),
  simulateTransaction: async (tx, params) => {
    const r = await call('simulate', {
      tx: Buffer.from(tx.serialize()).toString('base64'),
      post: params.accounts.addresses,
    })
    if (r.error) console.log(r.logs.slice(-5))
    client.logs = r.logs
    return {
      value: {
        err: r.error,
        accounts: r.accounts?.map(
          (a) => a && { lamports: a[0], data: [a[2], 'base64'] },
        ),
      },
    }
  },
}
async function send(tx, signers = [trader]) {
  tx.sign(signers)
  const r = await call('send', {
    tx: Buffer.from(tx.serialize()).toString('base64'),
    time: now(),
  })
  if (r.error) throw Error(r.error + ' ' + r.logs.slice(-5).join(' '))
  await call('advance', { slot: ++slot, lab: true })
}
const fixtures = []
async function test(amm, side) {
  const pair = String(
    amm ? P.canonicalPumpPoolPda(mint) : P.bondingCurvePda(mint),
  )
  const s = await readMarket(client, String(mint), pair, String(user))
  const req = {
    actor: String(user),
    pair,
    side,
    input: side === 'buy' ? '0.01' : '1000',
    tolerance: '1.25',
    mint: String(mint),
    venue: s.info.venue,
    tokenProgram: String(t),
  }
  const q = await prepareOrder(client, s, req)
  const tx = review(q, req, W)
  const receiver = new W.PublicKey(verifyFees(tx.message))
  const beforeTip = (await many([receiver]))[0]?.lamports ?? 0
  assert.equal(q.priority, 100000)
  assert.equal(q.tip, 1000000)
  assert.throws(() => review({ ...q, tip: 0 }, req, W))
  assert.throws(() => review(q, { ...req, input: '2' }, W))
  assert.throws(() => review({ ...q, expires: 0 }, req, W))
  assert.throws(() => review({ ...q, minimum: '1' }, req, W))
  const events = ticks(client.logs, 'local', s.info)
  assert.equal(events.at(-1)?.side, side)
  assert(events.at(-1).cap > 0)
  fixtures.push({ req, q, asset: s.info })
  await send(tx)
  assert.equal((await many([receiver]))[0].lamports - beforeTip, 1000000)
  const after = await readMarket(client, String(mint), pair, String(user))
  assert.equal(
    BigInt(after.info.tokens) - BigInt(s.info.tokens),
    BigInt(q.tokenDelta),
  )
  assert.equal(BigInt(after.info.sol) - BigInt(s.info.sol), BigInt(q.solDelta))
  console.log(
    req.venue,
    side,
    tx.serialize().length,
    'bytes',
    q.solDelta,
    q.tokenDelta,
  )
}
try {
  await call('init', {
    lab: true,
    slot,
    rate: snap.rate,
    binary: 'budget.so',
    program: String(program),
    fund: { [user]: 1000e9, [creator]: 1000e9 },
  })
  await call('load', { accounts: snap.accounts })
  await call('clock', { time: now() })
  const sdk = P.PUMP_SDK
  const global = sdk.decodeGlobal(await client.getAccountInfo(P.GLOBAL_PDA))
  const accounts = Object.fromEntries(
    [
      ...global.feeRecipients,
      ...global.buybackFeeRecipients,
      global.feeRecipient,
    ]
      .filter((k) => !k.equals(W.PublicKey.default))
      .map((k) => [k, [1e9, String(W.PublicKey.default), '']]),
  )
  await call('load', { accounts })
  const creation = await sdk.createV2Instruction({
    mint,
    user: creator,
    creator,
    quoteMint: sol,
    quoteTokenProgram: spl,
    name: 'Local',
    symbol: 'TEST',
    uri: 'https://example.invalid/m',
    mayhemMode: false,
  })
  await send(compile([creation], creator, await client.getLatestBlockhash()), [
    issuer,
    token,
  ])
  await test(false, 'buy')
  await test(false, 'sell')
  const curve = sdk.decodeBondingCurve(
    await client.getAccountInfo(P.bondingCurvePda(mint)),
  )
  const buy = await sdk.getBuyV3InstructionRaw({
    user,
    mint,
    amount: curve.realTokenReserves,
    quoteAmount: new BN(500e9),
  })
  await send(compile([buy], user, await client.getLatestBlockhash()))
  const migrate = await sdk.migrateV2Instruction({
    withdrawAuthority: global.withdrawAuthority,
    mint,
    user,
    quoteMint: sol,
    baseTokenProgram: t,
  })
  await send(compile([migrate], user, await client.getLatestBlockhash()))
  await test(true, 'buy')
  await test(true, 'sell')
} finally {
  vm.stdin.end()
}
export { fixtures }
