import assert from 'node:assert/strict'
const host = 'http://127.0.0.1:' + process.env.PORT
const api = async (k, d) => {
  const r = await fetch(
    host + '/api/' + k,
    d
      ? {
          method: 'POST',
          headers: { 'content-type': 'application/json', Origin: host },
          body: JSON.stringify(d),
        }
      : {},
  )
  const x = await r.json()
  if (!r.ok) throw Error(x.error)
  return x
}
const { config: c } = await api('list')
assert.ok(!c.network)
for (const blocked of [
  { kind: 'Auction' },
  { mode: 'Dynamic Fees', devBps: 10000 },
  { kind: 'Conditional' },
  { mode: 'Work Escrow' },
  { mode: 'Multisig' },
  { mode: 'Dynamic Fees', dev: 0.1, salary: 5, cap: 20 },
  { mode: 'Dynamic Fees', quorum: 1 },
  { mode: 'Dynamic Fees', job: 1 },
])
  await assert.rejects(api('create', blocked), /unavailable for new launches/)
for (const draft of [
  { mode: 'Static Split' },
  { mode: 'Dead Man’s Switch' },
  { mode: 'Dev Salary', timeout: 0 },
  { mode: 'Dev Cap', timeout: 800000 },
])
  await assert.rejects(api('create', { devBps: 10000, ...draft }), /CTO/)
const split = await api('create', {
  name: 'Split check',
  symbol: 'SPT',
  mode: 'Dynamic Fees',
  devBps: 6000,
  community: c.community,
})
assert.deepEqual(split.shares, [[split.vault, 10000]])
assert.equal(split.policy.timeout, 604800)
async function delivered(p) {
  for (let n = 0; n < 18; n++) {
    await new Promise((resolve) => setTimeout(resolve, 500))
    const next = await api('token/' + p.mint)
    if (
      next.campaign.distributed > 0 &&
      next.campaign.distributed ===
        next.campaign.received - next.campaign.devTokens
    ) {
      assert.ok(next.vmBalances[c.voters[0]] > 0)
      assert.ok(next.events.some((e) => e.type === 'deliver'))
      return next
    }
  }
  throw Error('Automatic delivery timeout')
}
const t = Math.floor(Date.now() / 1000)
let p = await api('create', {
  name: 'Local test',
  symbol: 'LAB',
  mode: 'Dev Salary',
  salary: 5,
  period: 86400,
  devBps: 10000,
  community: c.community,
  kind: 'Private Allocation',
  invites: c.voters.join(','),
  deadlineLaunch: t + 1000,
  dev: 0.1,
  vest: 0,
  duration: 1,
  maximum: 1,
  minRaise: 0.1,
  count: 1,
  limit: 0.2,
  rate: 100000,
  maxTax: 200,
})
async function run(action, actor, value, campaign = true) {
  p = await api('action/' + p.mint, {
    actor,
    action,
    value,
    campaign,
    seq: p.events.length,
  })
  console.log(action, p.campaign?.received, p.state.paid)
}
await run('join', c.voters[0], { amount: 0.1 })
await run('launch', c.owner, {}, false)
p = await delivered(p)
await assert.rejects(run('claim', c.voters[0]))
await run('buy', c.voters[1], 1, false)
await run('distribute', c.owner, {}, false)
await run('run', c.owner, {}, false)
assert.ok(p.state.paid > 0)
console.log('PASS lab')
const previous = p.mint
const create = (params) =>
  api('create', {
    name: 'Grant',
    symbol: 'GRNT',
    // Same-owner sponsorship requires a nonzero share and no lifetime cap.
    mode: 'Milestone Fees',
    target: 50000,
    liquidity: 5000,
    sustain: 300,
    devBps: 1000,
    community: c.community,
    deadlineLaunch: t + 1000,
    duration: 20,
    vest: 0,
    rate: 1000000,
    maxTax: 200,
    ...params,
  })
const target = await create({
  mode: 'Dynamic Fees',
  target: 0,
  liquidity: 0,
  sustain: 0,
  dev: 0.1,
})
p = await create({
  future: target.mint,
  futureBps: 2000,
  previous,
  kind: 'Private Allocation',
  invites: c.voters.join(','),
  limit: 0.2,
  maximum: 1,
  minRaise: 0.1,
  count: 1,
})
await assert.rejects(run('join', c.voters[1], { amount: 0.1 }))
await run('join', c.voters[0], { amount: 0.1 })
await run('launch', c.owner, {}, false)
p = await delivered(p)
await assert.rejects(run('run', c.owner, {}, false))
await run('buy', c.voters[1], 1, false)
await run('distribute', c.owner, {}, false)
await run('run', c.owner, {}, false)
assert(p.campaign.funded > 0)
await assert.rejects(run('sponsor', c.owner))
const source = p
p = target
await new Promise((r) => setTimeout(r, 1100))
await run('launch', c.owner, {}, false)
p = source
await run('sponsor', c.voters[1])
assert.equal(p.campaign.spent, p.campaign.funded)
await assert.rejects(run('sponsor', c.voters[2]))
p = await api('token/' + target.mint)
await run('sync', c.owner, {}, false)
assert.equal(p.campaign.issued, source.campaign.funded)
console.log('PASS funding + prior participant', p.campaign.issued)
