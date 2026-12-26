// Local VM only. Exercise the exact public treasury addresses with simulation,
// then test signed execution on a throwaway pair using the same seed.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { Keypair, PublicKey, SystemProgram, Transaction } from '@solana/web3.js'
import { owner, platform, seed, treasuryTransfer } from '../treasury.mjs'
import { readFileSync } from 'node:fs'
const python = process.env.VM_PYTHON
if (!python) throw Error('VM_PYTHON required')
const vm = spawn(python, ['-u', 'vm.py'], {
  cwd: import.meta.dirname,
  stdio: ['pipe', 'pipe', 'inherit'],
  windowsHide: true,
})
const lines = createInterface({ input: vm.stdout })[Symbol.asyncIterator]()
async function call(op, data = {}) {
  vm.stdin.write(JSON.stringify({ op, ...data }) + '\n')
  const reply = JSON.parse((await lines.next()).value)
  if (reply?.exception) throw Error(reply.exception)
  return reply
}
try {
  const tester = Keypair.generate(),
    dest = Keypair.generate().publicKey
  const source = await PublicKey.createWithSeed(
    tester.publicKey,
    seed,
    SystemProgram.programId,
  )
  const rate = JSON.parse(
    readFileSync(new URL('./snapshot.json', import.meta.url)),
  ).rate
  await call('init', {
    rate,
    slot: 100,
    program: 'HCVekNLcSj651gxBtWFN3mfT7EVF1qwqx6f7b82hV7LX',
    binary: 'budget.so',
    fund: {
      [owner]: 10000000,
      [tester.publicKey]: 10000000,
      [platform]: 12000000,
      [source]: 12000000,
    },
  })
  const hash = await call('hash')
  const tx = treasuryTransfer([{ address: String(dest), sol: '0.002' }], hash)
  const raw = tx.serialize({ requireAllSignatures: false }).toString('base64')
  const sim = await call('simulate', {
    tx: raw,
    post: [platform, String(dest)],
    time: 1800000000,
  })
  assert.deepEqual(
    sim.accounts?.map((a) => a[0]),
    [10000000, 2000000],
    JSON.stringify(sim),
  )
  const missing = await call('send', { tx: raw, time: 1800000001 })
  assert.match(missing.error, /SignatureFailure/)
  const signed = new Transaction({
    feePayer: tester.publicKey,
    recentBlockhash: await call('hash'),
  })
  signed.add(
    SystemProgram.transfer({
      fromPubkey: source,
      basePubkey: tester.publicKey,
      seed,
      programId: SystemProgram.programId,
      toPubkey: dest,
      lamports: 2000000,
    }),
  )
  signed.sign(tester)
  const result = await call('send', {
    tx: signed.serialize().toString('base64'),
    time: 1800000002,
  })
  assert.equal(result.error, undefined)
  const accounts = await call('get', {
    keys: [platform, String(source), String(dest)],
  })
  assert.deepEqual(
    accounts.map((a) => a[0]),
    [12000000, 10000000, 2000000],
  )
  console.log(
    'PASS treasury simulation, missing signature rejection, isolated signed SOL payout',
  )
} finally {
  vm.stdin.end()
}
