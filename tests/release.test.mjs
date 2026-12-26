import test from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { createRequire } from 'node:module'
import { authorizations, assertNetwork } from '../authority.mjs'
import { hash, pk, demo } from '../engine.mjs'
import { launch, settings } from '../sandbox.mjs'
import { bindIssue, makePlan, planBytes } from '../deployment.mjs'
import { readSolUsd, PYTH_RECEIVER } from '../chain.mjs'
import { passport } from '../passport.mjs'

test('single-use wallet consent binds network, mint and exact draft to creator', async () => {
  const k = await webcrypto.subtle.generateKey('Ed25519', false, [
    'sign',
    'verify',
  ])
  const owner = String(
    pk(new Uint8Array(await webcrypto.subtle.exportKey('raw', k.publicKey))),
  )
  const mint = demo('asset'),
    b = { owner, mint, name: 'Test', devBps: 50 }
  let now = 500000
  const auth = authorizations(
    'https://example.invalid',
    { ...settings, genesis: 'local', priceRaw: 0 },
    () => now,
  )
  const sign = async () => {
    const { nonce, text } = auth.begin({
      owner,
      mint,
      digest: hash(JSON.stringify(b)),
    })
    return {
      nonce,
      signature: Buffer.from(
        await webcrypto.subtle.sign('Ed25519', k.privateKey, Buffer.from(text)),
      ).toString('base64'),
    }
  }
  const authorization = await sign()
  await assert.rejects(auth.consume({ ...b, devBps: 100, authorization }))
  assert.equal(
    (await auth.consume({ ...b, authorization })).digest,
    hash(JSON.stringify(b)),
  )
  await assert.rejects(auth.consume({ ...b, authorization }))
  const expired = await sign()
  now += 181000
  await assert.rejects(auth.consume({ ...b, authorization: expired }))
  await assert.rejects(assertNetwork({ getGenesisHash: async () => 'local' }))
})
test('on-chain SOL/USD decoder requires exact feed, verification, age, exponent and confidence', () => {
  const data = Buffer.alloc(134)
  Buffer.from('22f123639d7ef4cd', 'hex').copy(data)
  data[40] = 1
  Buffer.from(
    'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d',
    'hex',
  ).copy(data, 41)
  data.writeBigInt64LE(15000000000n, 73)
  data.writeBigUInt64LE(1000000n, 81)
  data.writeInt32LE(-8, 89)
  data.writeBigInt64LE(1000n, 93)
  const a = { data, owner: PYTH_RECEIVER }
  assert.equal(readSolUsd(a, 1030).usd, 149.99)
  assert.equal(readSolUsd(a, 1061), null)
  assert.equal(readSolUsd(a, 994), null)
  for (const index of [0, 40, 41, 89]) {
    const copy = Buffer.from(data)
    copy[index] ^= 1
    assert.equal(readSolUsd({ ...a, data: copy }, 1030), null)
  }
  data.writeBigUInt64LE(300000000n, 81)
  assert.equal(readSolUsd(a, 1001), null)
})
const draft = {
  mint: demo('mint'),
  owner: settings.owner,
  community: settings.community,
  name: 'Alpha',
  symbol: 'AL',
  mode: 'Dev Cap',
  devBps: 6000,
  cap: 1,
  uri: 'https://example.invalid/metadata',
}
test('registration fixes issue data and program policy', async () => {
  const p = launch(draft, settings)
  p.deployment = makePlan(settings, p, {
    dev: '0.1',
    rate: 10000,
    duration: 60,
    vest: 0,
    deadlineLaunch: 2000000000,
  })
  await bindIssue(p)
  const before = planBytes(p.deployment)
  assert.equal(before.length, 720)
  p.name = 'Beta'
  await bindIssue(p)
  assert.notDeepEqual(before, planBytes(p.deployment))
})
test('proof does not confirm stale data, changed fee shares, mutable routes or different binaries', () => {
  const p = launch(draft, settings)
  const valid = {
    state: p.state,
    checkedAt: Date.now(),
    full: true,
    vault: p.vault,
    ruleMatch: true,
    identity: { verified: true },
    revoked: true,
    shares: [[p.vault, 10000]],
  }
  const proof = (extra) =>
    passport({ ...p, chain: { ...valid, ...extra } }, true).lines.find(
      (x) => x.name === 'Creator ceiling',
    ).status
  assert.equal(proof({}), 'Confirmed')
  const cto = (extra) =>
    passport({ ...p, chain: { ...valid, ...extra } }, true).lines.find(
      (x) => x.name === 'Automatic CTO',
    )
  assert.equal(cto({}).status, 'Confirmed')
  assert.equal(
    cto({ state: { ...p.state, timeout: 0 } }).status,
    'Not confirmed',
  )
  assert.equal(cto({ revoked: false }).status, 'Not confirmed')
  assert.equal(cto({ shares: [[p.owner, 10000]] }).status, 'Not confirmed')
  for (const patch of [
    { checkedAt: 1 },
    { revoked: false },
    {
      shares: [
        [p.vault, 9900],
        [p.owner, 100],
      ],
    },
    { identity: { verified: false } },
    { vault: p.owner },
    { state: { ...p.state, cap: 0 } },
  ])
    assert.equal(proof(patch), 'Not confirmed')
})
test('all fixed-width SPL codecs round trip at both bounds', () => {
  const require = createRequire(import.meta.url)
  const codec = require(
    require.resolve('bigint-buffer', {
      paths: [require.resolve('@solana/buffer-layout-utils')],
    }),
  )
  for (const width of [8, 16, 24, 32])
    for (const order of ['BE', 'LE']) {
      const max = (1n << BigInt(width * 8)) - 1n
      for (const n of [0n, 1n, 65538n, max])
        assert.equal(
          codec['toBigInt' + order](codec['toBuffer' + order](n, width)),
          n,
        )
      for (const invalid of [-1n, max + 1n])
        assert.throws(() => codec['toBuffer' + order](invalid, width))
    }
})
