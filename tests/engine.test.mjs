import test from 'node:test'
import assert from 'node:assert/strict'
import { rules, step, demo, shares, modes, hash, num } from '../engine.mjs'
import {
  settings as c,
  verify,
  launch,
  perform,
  settleSimulation,
} from '../sandbox.mjs'
import { launchIx, tableKeys, compile, addresses } from '../chain.mjs'
import { AddressLookupTableAccount, PublicKey } from '@solana/web3.js'
import { readFileSync } from 'node:fs'
const [a, b, d] = c.voters,
  S = 1e9,
  t = 500000
const draft = {
  owner: c.owner,
  mint: demo('mint'),
  community: c.community,
  mode: modes[6],
  devBps: 10000,
  name: 'My token',
  symbol: 'TEST',
}
function init(x, platformBps = 0) {
  const r = rules({ ...draft, ...x }, { ...c, platformBps })
  return step('init', r, c.owner, t, 0).state
}
const act = (
  r,
  action = 'run',
  balance = S,
  dt = 0,
  who = c.owner,
  args = [],
) => step(action, r, who, t + dt, balance, args)
test('partial salary, no rollover and aggregate cap after a period', () => {
  let r = init({ salary: 5, period: 100, cap: 6 })
  const first = act(r)
  assert.equal(first.out.dev, S)
  const next = act(first.state, 'run', 10 * S, 2)
  assert.equal(next.out.dev, 4 * S)
  assert.equal(next.out.community, 6 * S)
  assert.equal(act(next.state, 'run', 30 * S, 500).out.dev, S)
  assert.throws(() => act(r, 'run', 0))
})
test('one lamport dust and frequent calls cannot erase fees', () => {
  let r = init({ cap: 1 }, 500),
    sum = 0
  for (let i = 0; i < 20; i++) {
    const { state, out } = act(r, 'run', 1)
    r = state
    sum += out.platform
  }
  assert.equal(sum, 1)
  assert.equal(r.paid, 19)
})
test('pause, signed heartbeat and terminal expiry', () => {
  const r = init({ timeout: 60 })
  assert.throws(() => act(r, 'heartbeat', S, 10, a))
  const paused = act(r, 'pause').state
  assert.equal(act(paused).out.community, S)
  const active = act(paused, 'heartbeat', S, 30).state
  assert.equal(act(active, 'run', S, 70).out.dev, S)
  assert.equal(act(active, 'run', S, 90).out.community, S)
  assert.throws(() => act(active, 'heartbeat', S, 90))
})
test('escrow reserve, reviewer acceptance once, cancellation and expiry', () => {
  let r = init({
    job: 2,
    deadline: 90,
    worker: c.worker,
    terms: 'publish repo',
  })
  const half = act(r).state
  assert.throws(() => act(half, 'accept'))
  const ready = act(half, 'run', 3 * S).state
  assert.equal(ready.reserved, 2 * S)
  assert.throws(() => act(ready, 'accept', 2 * S, 10, a))
  const ok = act(ready, 'accept', 2 * S)
  assert.equal(ok.out.worker, 2 * S)
  assert.throws(() => act(ok.state, 'accept', 2 * S))
  assert.throws(() => act(ready, 'cancel', 2 * S, 1, a))
  assert.equal(act(ready, 'cancel', 2 * S, 90, a).out.community, 2 * S)
  assert.equal(act(half, 'cancel', S, 10, c.worker).out.community, S)
})
test('three distinct approvals bind a batch and reset', () => {
  assert.throws(() => init({ voters: [a, a, b].join(','), quorum: 3 }))
  let r = init({
    voters: c.voters.join(','),
    quorum: 3,
    minimum: 1,
    age: 50,
    start: t + 90,
  })
  assert.throws(() => act(r, 'approve', 1, 0, a))
  for (const k of c.voters) {
    assert.throws(() => act(r, 'run', S, 100))
    r = act(r, 'approve', S, 0, k).state
    assert.throws(() => act(r, 'approve', S, 0, k))
  }
  assert.throws(() => act(r, 'run', S, 80))
  const ok = act(r, 'run', 4 * S, 90)
  assert.equal(ok.out.dev, S)
  assert.equal(ok.state.approvals, 0)
  assert.throws(() => act(ok.state, 'run', 3 * S, 90))
})
test('new milestones unlock on the first qualified reading and stay earned', () => {
  const rule = { mode: modes[0], target: 50000, sustain: 0, liquidity: 5000 }
  let r = init(rule)
  assert.throws(() => init({ ...rule, sustain: 1 }))
  assert.throws(() => act(r, 'observe', S, 0, c.owner, [50000, 5000]))
  const obs = (dt, cap, liq) => {
    r = act(r, 'observe', S, dt, c.oracle, [cap, liq]).state
    return act(r, 'run', S, dt).out.dev
  }
  assert.equal(obs(0, 49999, 5000), 0)
  assert.equal(obs(30, 50001, 4999), 0)
  assert.equal(obs(60, 50000, 5000), S)
  assert.equal(obs(90, 35000, 5000), S)
})
test('Zero credits holders from launch and settles eligible balances pro rata', () => {
  const input = {
    ...draft,
    mode: modes[7],
    devBps: 0,
    holderFees: '1',
    community: undefined,
  }
  for (const bad of [
    { community: c.community },
    { buyback: 1 },
    { mode: modes[0] },
  ])
    assert.throws(() => launch({ ...input, ...bad }, c))
  const p = launch(input, c)
  p.balance = 2 * S
  p.simHolders = { [a]: 3, [b]: 1, [p.owner]: 10 }
  perform(p, { action: 'run' }, c)
  assert.equal(p.state.paid, 0)
  assert.equal(p.simCto.credited, 1.9 * S)
  assert.ok(settleSimulation(p, p.simCto.window + 21600))
  assert.deepEqual(p.simCto.balances, { [a]: 1425000000, [b]: 475000000 })
  assert.equal(settleSimulation(p, p.simCto.window + 21600), false)
})
test('independent observations require liquidity, sustained threshold, spacing and freshness', () => {
  let r = init({
    target: 50000,
    second: 100000,
    firstBps: 3000,
    sustain: 120,
    liquidity: 1000,
  })
  const obs = (dt, cap = 51000, liq = 1000) =>
    (r = act(r, 'observe', S, dt, c.oracle, [cap, liq]).state)
  assert.throws(() => act(r, 'observe', S, 0, c.owner, [100000, 2000]))
  obs(0)
  assert.throws(() => obs(10))
  obs(60, 50000, 999)
  obs(120)
  obs(230)
  assert.equal(act(r, 'run', S, 230).out.dev, 0)
  obs(290)
  obs(350)
  assert.equal(act(r, 'run', S, 350).out.dev, 3e8)
  for (let i = 410; i <= 530; i += 60) obs(i, 100000)
  assert.equal(act(r, 'run', S, 530).out.dev, S)
})
test('zero dev, minimum burn, no direct refunds to creator', () => {
  const r = init({ mode: modes[7], devBps: 0, burnRate: 100 })
  const { state, out } = act(r)
  assert.equal(out.dev, 0)
  assert.equal(state.burn, S)
  assert.throws(() => act(state, 'burn', S, 0, c.owner, [100e6]))
  assert.throws(() => act(state, 'burn', S, 0, a, [99e6]))
  assert.equal(act(state, 'burn', S, 0, a, [100e6]).out.offer, S)
  for (const k of ['community', 'worker'])
    assert.throws(() =>
      init({ [k]: c.owner, job: 1, terms: 'test', deadline: 3 }),
    )
})
test('static shares, tamper detection, numeric precision', () => {
  let p = launch({ ...draft, mode: modes[8], devBps: 5000 }, c)
  assert.deepEqual(
    p.shares.map((x) => x[1]),
    [500, 4750, 4750],
  )
  perform(p, { action: 'deposit', value: '1' }, c)
  perform(p, { action: 'run' }, c)
  assert.equal(p.state.paid, 475000000)
  assert.ok(verify(p))
  p.events[1].details.amount = 0
  assert.ok(!verify(p))
  for (let n of ['1e2', '-1', '0.0000000001', 'Infinity'])
    assert.throws(() => num(n, 9))
})
test('all nine templates fit v0 and match IDL discriminators', async () => {
  const templates = [
    { target: 10000, liquidity: 100, sustain: 180 },
    { period: 10, salary: 1 },
    { cap: 1 },
    { timeout: 60 },
    { job: 1, worker: c.worker, terms: 'test', deadline: 80 },
    { quorum: 3, voters: c.voters.join(',') },
    { minimum: 1 },
    { devBps: 0 },
    {},
  ]
  const disc = (f, n) =>
    Buffer.from(
      JSON.parse(readFileSync('idl/' + f + '.json')).instructions.find(
        (i) => i.name === n,
      ).discriminator,
    )
  for (let i = 0; i < 9; i++) {
    const f = {
      ...draft,
      ...templates[i],
      name: 'X'.repeat(32),
      symbol: 'X'.repeat(10),
      uri: 'https://x.y/' + 'a'.repeat(188),
      mode: modes[i],
    }
    const p = launch(f, c),
      ix = await launchIx(c, p)
    assert.equal(ix.length, i === 8 ? 3 : 4)
    assert.ok(ix[0].data.subarray(0, 8).equals(disc('pump', 'create_v2')))
    assert.ok(
      ix
        .at(-1)
        .data.subarray(0, 8)
        .equals(disc('pump_fees', 'update_fee_shares_v2')),
    )
    const addresses = tableKeys(ix, p.owner, p.mint)
    const alt = new AddressLookupTableAccount({
      key: new PublicKey(demo('table')),
      state: { addresses },
    })
    const tx = compile(ix, p.owner, { blockhash: demo('block') }, [alt])
    assert.ok(tx.serialize().length <= 1232)
    await assert.rejects(async () =>
      compile(ix, p.owner, { blockhash: demo('block') }, []),
    )
  }
})

test('automatic CTO starts at the exact deadline across every paid template', () => {
  for (const condition of [
    {},
    { salary: 5, period: 604800 },
    { cap: 12 },
    { target: 50000, liquidity: 3000, sustain: 300 },
    { burnRate: 100 },
  ]) {
    const r = init(condition, 500)
    assert.equal(r.timeout, 604800)
    assert.throws(() => act(r, 'heartbeat', 0, 604799, a))
    const renewed = act(r, 'heartbeat', 0, 604799).state
    assert.equal(renewed.beat, t + 604799)
    const before = act(renewed, 'run', S, 604800, a)
    assert.equal(before.out.dev, condition.target ? 0 : 950000000)
    assert.equal(before.state.beat, renewed.beat)
    assert.throws(() => act(r, 'heartbeat', S, 604800))
    const late = act(r, 'run', S, 604800, a)
    assert.equal(late.out.dev, 0)
    assert.equal(late.out.platform, 50000000)
    assert.equal(late.out.community, 950000000)
    assert.equal(late.state.burn, 0)
    assert.throws(() => act(late.state, 'heartbeat', 0, 604801))
  }
  const zero = init({ devBps: 0 })
  assert.equal(zero.timeout, 0)
  assert.throws(() => act(zero, 'heartbeat', 0, 1))
})
