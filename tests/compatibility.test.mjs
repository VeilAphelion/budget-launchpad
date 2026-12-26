import test from 'node:test'
import assert from 'node:assert/strict'
import { conflictFor, payoutMode } from '../compatibility.mjs'
import { settings } from '../sandbox.mjs'
import { modes, rules, step, demo } from '../engine.mjs'
import { deployments, makePlan } from '../deployment.mjs'
import { pickMarkets } from '../market-feed.mjs'
import { readable } from '../choices.js'
const c = { ...settings, budgetMint: demo('budget') }
const defaults = {
  owner: c.owner,
  community: c.community,
  mint: demo('mint'),
  devBps: 6000,
  deadlineLaunch: 2000000000,
  rate: 1000000,
  floor: 5000,
  window: 300,
  slip: 300,
}
const presets = [
  { target: 100000, sustain: 300, liquidity: 5000 },
  { salary: 5, devBps: 10000, period: 604800 },
  { cap: 50 },
  { timeout: 86400 },
  { job: 1, deadline: 86400, worker: c.worker, terms: 'test' },
  { quorum: 2, voters: c.voters.join(',') },
  { minimum: 1 },
  { devBps: 0 },
  {},
]
function check(i, f = {}) {
  return conflictFor({ ...defaults, ...presets[i], ...f }, i, c)
}
test('Dev buy defaults to Wallet and rejects contradictory or incomplete release options', () => {
  const data = { ...defaults, mode: 'Dev Cap', cap: 10, dev: '0.2' }
  const plan = (overrides) =>
    makePlan(
      c,
      {
        mode: data.mode,
        policy: rules(data, c),
        mint: data.mint,
        owner: c.owner,
      },
      { ...data, ...overrides },
    )
  assert.equal(plan({}).vest, 4)
  assert.equal(plan({ vest: 5 }).vest, 5)
  assert.equal(plan({ vest: 6, devBurnPct: '33.33' }).forfeit, 3333)
  assert.equal(plan({ vest: 6, devBurnPct: '0.01' }).forfeit, 1)
  assert.equal(plan({ vest: 6, devBurnPct: '99.99' }).forfeit, 9999)
  assert.equal(plan({ vest: 5, devBurnPct: '100' }).forfeit, 0)
  for (const extra of [
    { vest: 4, duration: 120 },
    { vest: 5, forfeit: 1 },
    { vest: 6 },
    ...['0', '-10', '12.345', '100', '101', 'NaN', ''].map((devBurnPct) => ({
      vest: 6,
      devBurnPct,
    })),
    { vest: 6, devBurnPct: '25', forfeit: 1 },
    { vest: 5, devBurnPct: '25' },
    { vest: 4, devBurnPct: '25' },
    { vest: 3 },
    { vest: 0 },
  ]) {
    assert.ok(check(2, { dev: '0.2', ...extra }))
    assert.throws(() => plan(extra))
  }
  const earn = {
    dev: '0.2',
    vest: 3,
    expiry: 86400,
    thresholds: '100000,200000,300000,400000',
  }
  assert.equal(check(2, earn), '')
  assert.equal(plan(earn).t4, 400000)
  for (const thresholds of ['1,2,2,4', '0,2,3,4', '1,2,3', '5,4,3,2']) {
    assert.ok(check(2, { ...earn, thresholds }))
    assert.throws(() => plan({ ...earn, thresholds }))
  }
})
test('5 access types × 9 payout policies × 3 destinations match the launch flow', () => {
  let accepted = 0
  for (const [j, kind] of deployments.entries())
    for (const [i, mode] of modes.entries())
      for (const buyback of [0, 1, 2]) {
        const data = {
          ...defaults,
          mode,
          kind,
          ...presets[i],
          buyback,
          ...(j ? { maximum: 10, limit: 0.2, minRaise: 0.1, count: 1 } : {}),
          ...(j === 1 ? { invites: c.voters.join(',') } : {}),
          ...(j === 3 ? { commit: 1999999700, reveal: 1999999800 } : {}),
        }
        const msg = conflictFor(data, i, c)
        const allowed = !(i === 8 && j) && !(buyback && [1, 8].includes(i))
        assert.equal(!msg, allowed, [kind, mode, buyback, msg].join(' / '))
        if (allowed) {
          const policy = rules(data, c)
          makePlan(c, { mode, policy, mint: data.mint, owner: c.owner }, data)
          step('init', policy, c.owner, 123, 0)
          accepted++
        }
      }
  assert.equal(accepted, 111)
})
test('The fee rule determines buyback funding. Raw program codes are rejected as user input.', () => {
  for (const index of [8, 0, 2, 7])
    for (const buyback of [1, 2]) {
      const mode = modes[payoutMode({}, index)]
      const f = { ...defaults, ...presets[index], mode, buyback }
      const policy = rules(f, c)
      const p = { mode, policy, mint: f.mint, owner: f.owner }
      const plan = makePlan(c, p, f)
      assert.equal(plan.buyback, index === 2 ? buyback : buyback + 2)
      assert.ok(conflictFor({ ...f, buyback: 3 }, modes.indexOf(mode), c))
      assert.ok(conflictFor(f, modes.indexOf(mode), { ...c, oracle: null }))
      assert.throws(() =>
        makePlan(c, { ...p, policy: rules(f, c) }, { ...f, buyback: 4 }),
      )
    }
})
test('salary overflow only after the limit and zero on no remaining fees', () => {
  assert.match(check(1, { devBps: 4000 }), /salary/)
  assert.match(check(6, { salary: 1, period: 100, devBps: 2000 }), /salary/)
  const policy = rules({ ...defaults, ...presets[1], mode: modes[1] }, c)
  const init = step('init', policy, c.owner, 100, 0).state
  const one = step('run', init, c.owner, 101, 1e9)
  assert.equal(one.out.dev, 950000000)
  assert.equal(one.out.community, 0)
  const two = step('run', one.state, c.owner, 102, 10e9)
  assert.equal(two.state.paid, 5e9)
  assert.equal(two.out.community, 5450000000)
})
test('conflicting conditions never form a new draft', () => {
  for (const [i, f] of [
    [7, { salary: 1 }],
    [2, { salary: 1 }],
    [0, { second: 10000 }],
    [0, { second: 200000, firstBps: 7000 }],
    [6, { quorum: 2, voters: 'a,a' }],
    [5, { takeover: 100, team: 'a', teamN: 1 }],
    [3, { takeover: 100, team: 'a', teamN: 1 }],
    [2, { futureBps: 10 }],
    [2, { gate: 'a', collection: 'b' }],
    [2, { vest: 3 }],
    [2, { burnRate: 1, buyback: 1 }],
    [2, { existing: true, dev: 1 }],
    [8, { takeover: 100 }],
    [8, { burnRate: 1 }],
    [6, { buyback: 1, slip: 1001 }],
    [2, { buyback: 1, window: 40 }],
    [2, { pair: 'BUDGET' }],
    [6, { target: 10, liquidity: 300, sustain: 120, buyback: 1 }],
    [4, { worker: c.owner }],
  ])
    assert.ok(check(i, f), JSON.stringify(f))
  assert.equal(
    check(6, { ...presets[1], cap: 10, quorum: 2, voters: c.voters.join(',') }),
    '',
  )
})
test('percentages are for display only', () => {
  const raw = { devBps: 1234, slip: 300, shares: [['key', 10000]] }
  assert.deepEqual(readable(raw), {
    'Creator share': '12.34%',
    'Buyback price tolerance': '3%',
    shares: [['key', '100%']],
  })
  assert.equal(raw.shares[0][1], 10000)
})
test('only canonical Pump markets with matching asset, network and quote', () => {
  const p = {
    chainId: 'solana',
    dexId: 'pumpswap',
    pairAddress: 'CKCGrrwTopcoFbKcRYsHdg8MTimyef63xsdV2XNTDC3S',
    baseToken: { address: 'CJFoEkY1hMN4Am8ERgPdTCTuh81SVvn2VkcTgiBDpump' },
    quoteToken: { address: 'So11111111111111111111111111111111111111112' },
  }
  assert.equal(pickMarkets([p, p]).length, 1)
  assert.equal(
    pickMarkets([
      { ...p, chainId: 'other' },
      { ...p, dexId: 'other' },
      { ...p, baseToken: p.quoteToken },
      { ...p, quoteToken: p.baseToken },
      { ...p, pairAddress: c.owner },
    ]).length,
    0,
  )
})

test('Split keeps the chosen allocation and fixed percentages through a mandatory vault', () => {
  for (const [j, kind] of deployments.entries()) {
    const data = {
      ...defaults,
      kind,
      maximum: 10,
      limit: 0.2,
      minRaise: 0.1,
      count: 1,
      ...(j === 1 ? { invites: c.voters.join(',') } : {}),
      ...(j === 3 ? { commit: 1999999700, reveal: 1999999800 } : {}),
    }
    const i = payoutMode(data, 8, c)
    assert.equal(i, 6)
    assert.equal(conflictFor(data, i, c), '')
    data.mode = modes[i]
    const policy = rules(data, c)
    const plan = makePlan(
      c,
      { mode: data.mode, policy, mint: data.mint, owner: c.owner },
      data,
    )
    assert.equal(!!plan, !!j)
    assert.equal(policy.timeout, 604800)
    {
      const init = step('init', policy, c.owner, 100, 0).state
      const first = step('run', init, c.owner, 101, 1e9)
      assert.equal(first.out.dev, 570000000)
      assert.equal(first.out.community, 380000000)
      const late = step('run', first.state, c.owner, 604900, 1e9)
      assert.equal(late.out.dev, 0)
      assert.equal(late.out.community, 950000000)
    }
  }
})
