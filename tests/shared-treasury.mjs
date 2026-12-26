import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { pk } from '../engine.mjs'
import { SHARED_RETAIN } from '../compatibility.mjs'

Object.assign(process.env, {
  MODE: 'sandbox',
  TEST_DB: 'yes',
  TEST_RUN: randomUUID(),
  PLATFORM_BPS: '500',
  PORT: String(30000 + (process.pid % 15000)),
})
const host = 'http://127.0.0.1:' + process.env.PORT
const realTime = Date.now
let offset = 0
Date.now = () => realTime() + offset
await import('../server.mjs')
const { conn } = await import('../chain.mjs')
async function api(path, body) {
  const res = await fetch(
    host + '/api/' + path,
    body
      ? {
          method: 'POST',
          headers: { Origin: host, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {},
  )
  const result = await res.json()
  if (!res.ok) throw Error(result.error)
  return result
}
const { config: c } = await api('list')
assert.equal(c.network, false)
const create = (symbol, policy) =>
  api('create', { name: symbol, symbol, kind: 'Public', ...policy })
const main = await create('BUDGET', {
  mode: 'Zero Dev',
  devBps: 0,
  retainFees: '1',
})
assert.equal(main.policy.terms, SHARED_RETAIN)
const split = await create('SHARE', {
  mode: 'Dynamic Fees',
  devBps: 6000,
  community: c.community,
})
const goal = await create('GOAL', {
  mode: 'Milestone Fees',
  devBps: 10000,
  target: 8000,
  liquidity: 1000,
  sustain: 0,
})
const tokens = [main, split, goal]
assert.equal(new Set(tokens.map((p) => p.vault)).size, 1)
assert.equal(new Set(tokens.map((p) => p.chain.ledger)).size, 3)
async function action(p, action, value = {}, actor = c.voters[0]) {
  Object.assign(
    p,
    await api('action/' + p.mint, {
      action,
      value,
      actor,
      seq: p.events.length,
    }),
  )
}
async function audit() {
  const a = await conn.getAccountInfo(pk(main.vault))
  const rent = await conn.getMinimumBalanceForRentExemption(a.data.length)
  assert.equal(String(a.owner), c.program)
  assert.equal(a.data.subarray(0, 8).toString(), 'BDGTRS02')
  const sum = tokens.reduce((n, p) => n + p.balance, 0)
  assert.equal(Number(a.data.readBigUInt64LE(8)), sum)
  assert.equal(a.lamports - rent, sum)
}
for (const [i, token] of tokens.entries()) {
  await action(token, 'buy', String(i + 1))
  await action(token, 'distribute')
  assert.ok(token.balance > 0)
  await audit()
}
const retained = main.balance
assert.equal(retained, main.state.reserved)
const sharing = split.balance
const locked = goal.balance
await assert.rejects(action(main, 'run'), /Simulation blocked|retained/)
await assert.rejects(action(goal, 'run'), /Simulation blocked|not unlocked/)
await action(split, 'run')
assert.equal(
  split.state.paid,
  Math.floor((sharing - Math.floor(sharing / 20)) * 0.6),
)
assert.equal(split.balance, 0)
await audit()
offset += 40000
await action(goal, 'buy', '20')
await action(goal, 'observe', {}, c.oracle)
assert.ok(goal.state.stage > 0)
await action(goal, 'run')
assert.equal(goal.state.paid, locked - Math.floor(locked / 20))
assert.equal(goal.balance, 0)
await action(main, 'sync')
assert.equal(main.balance, retained)
await audit()
const cap = await create('SOLO', {
  mode: 'Dev Cap',
  devBps: 10000,
  cap: '0.001',
})
tokens.push(cap)
await action(cap, 'buy', '1')
await action(cap, 'distribute')
const available = cap.balance
await action(cap, 'run')
assert.equal(cap.state.paid, 1000000)
assert.equal(
  cap.state.reserved,
  available - Math.floor(available / 20) - 1000000,
)
await audit()
console.log(
  'PASS shared treasury, four ledgers, creator-only cap and milestone, BUDGET retained',
  main.vault,
)
process.exit(0)
