import test from 'node:test'
import assert from 'node:assert/strict'
import { buybackSize, eligibleBuybacks } from '../keeper.mjs'
import { hash } from '../engine.mjs'
import { record } from '../sandbox.mjs'

test('keeper mirrors the reserve trigger, real depth, cooldown and maximum order', () => {
  const g = { buyFund: 100_000_000, lastBuyAt: 10 }
  const deep = '1000000000000'
  assert.equal(buybackSize(g, deep, 69), 0)
  assert.equal(buybackSize(g, deep, 70), g.buyFund)
  assert.equal(buybackSize(g, '1000000199', 70), 5_000_000)
  assert.equal(buybackSize(g, null, 70), 0)
  assert.equal(buybackSize({ ...g, buyFund: 99_999_999 }, deep, 70), 0)
  assert.equal(buybackSize({ ...g, buyFund: 5e9 }, deep, 70), 500_000_000)
})

test('automatic coverage skips drafts, wallet-only routes and mismatched deployments', () => {
  const p = {
    owner: 'alice',
    mint: 'A',
    settings: { genesis: 'net', program: 'prog' },
    author: { signature: 'owner' },
    policy: {},
    events: [],
    launchSignature: 'sig',
    messageHash: 'digest',
    launchDigests: ['digest'],
    deployment: { owner: 'alice', mint: 'A', buyback: 3 },
  }
  record(p, 'init', {
    policy: hash('{}'),
    deployment: hash(JSON.stringify(p.deployment)),
  })
  const select = (item) => eligibleBuybacks([item], 'net', 'prog')
  assert.deepEqual(select(p), ['A'])
  for (const patch of [
    { author: null },
    { launchSignature: '' },
    { messageHash: 'changed' },
    { mint: 'B' },
    { settings: {} },
    { deployment: { ...p.deployment, buyback: 0 } },
    { deployment: { ...p.deployment, buyback: 4 } },
  ]) {
    assert.deepEqual(select({ ...p, ...patch }), [])
  }
})
