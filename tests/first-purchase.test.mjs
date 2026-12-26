import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { firstPurchase } from '../first-purchase.mjs'
import { pk, demo, modes, rules, step } from '../engine.mjs'
import { settings } from '../sandbox.mjs'
import { payoutMode } from '../compatibility.mjs'

test('Legacy Standard and Sharing use the vault, preserve the platform rate and expire at seven days', () => {
  for (const [id, share, dev, other] of [
    [9, 10000, 950000000, 0],
    [8, 6000, 570000000, 380000000],
  ]) {
    const mode = modes[id === 9 ? 6 : payoutMode({}, id)]
    const policy = rules(
      {
        mode,
        mint: demo('mint'),
        owner: settings.owner,
        community: id === 9 ? settings.platform : settings.community,
        devBps: share,
      },
      settings,
    )
    const state = step('init', policy, settings.owner, 100, 0).state
    assert.equal(policy.timeout, 604800)
    const pay = step('run', state, settings.owner, 101, 1e9)
    assert.equal(pay.out.dev, dev)
    assert.equal(pay.out.platform, 50000000)
    assert.equal(pay.out.community, other)
    assert.equal(step('run', pay.state, settings.owner, 604900, 1e9).out.dev, 0)
  }
})
test('first purchase protects the combined order and halts on an excessive tax or invalid source', async () => {
  const quote = await firstPurchase(null, 10, 0)
  assert.deepEqual(quote, await firstPurchase(null, 9.8, 0.2))
  assert.ok(quote.rate > 1000000)
  assert.ok((await firstPurchase(null, 0, 0.1)).rate > quote.rate)
  const accounts = JSON.parse(fs.readFileSync('bank/snapshot.json')).accounts
  const conn = {
    getMultipleAccountsInfo: async (keys) =>
      keys.map((k) => {
        const [, owner, base64] = accounts[k]
        const data = Buffer.from(base64, 'base64')
        data.writeBigUInt64LE(101n, 1096)
        return { owner: pk(owner), data }
      }),
  }
  await assert.rejects(firstPurchase(conn, 10, 0), /1% safety/)
  await assert.rejects(
    firstPurchase({ getMultipleAccountsInfo: async () => [null, null] }, 10, 0),
    /Cannot verify/,
  )
  await assert.rejects(firstPurchase(null, 0, 0))
})
