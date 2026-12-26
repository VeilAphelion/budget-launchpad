// Real local transactions through the same API as Create. Each group gets a
// fresh LiteSVM bank, clock and registry. No external signer or RPC required.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { demo } from '../engine.mjs'
import { PublicKey } from '@solana/web3.js'
import {
  TOKEN_2022_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token'
import { locations } from '../deployment.mjs'

const access = ['Public', 'Private Allocation', 'Holder-Only']
const releases = [
  { dev: '0', vest: 0 },
  { dev: '0.1', vest: 4 },
  { dev: '0.1', vest: 0, duration: 86400 },
  { dev: '0.1', vest: 1, duration: 86400 },
  { dev: '0.1', vest: 5 },
  { dev: '0.1', vest: 6, devBurnPct: '33.33' },
  { dev: '0.1', vest: 3, window: 300, floor: 5000, expiry: 2592000 },
  {
    dev: '0.1',
    vest: 3,
    window: 300,
    floor: 5000,
    expiry: 2592000,
    forfeit: 1,
  },
]
const combinations = 17
const group = process.argv[2]
if (group === undefined || group === '--full') {
  const sets = group === '--full' ? releases.length : 1
  for (let shift = 0; shift < sets; shift++) {
    for (let i = 0; i < access.length; i++) {
      const child = spawnSync(
        process.execPath,
        [import.meta.filename, String(i), String(shift)],
        {
          stdio: 'inherit',
          windowsHide: true,
          timeout: 120000,
        },
      )
      if (child.error) throw child.error
      if (child.status !== 0) process.exit(1)
    }
  }
  console.log(
    'PASS',
    access.length * combinations * sets,
    'launch / fee / destination / purchase combinations',
  )
  process.exit(0)
}
assert.ok(['0', '1', '2'].includes(group))
const kind = access[group]
const port = 30000 + (process.pid % 15000)
const origin = 'http://127.0.0.1:' + port
Object.assign(process.env, {
  MODE: 'sandbox',
  TEST_DB: 'yes',
  PORT: String(port),
  TEST_RUN: randomUUID(),
  PLATFORM_BPS: '500',
})
const now = Date.now
let offset = 0
Date.now = () => now() + offset
await import('../server.mjs')
async function api(path, body) {
  const res = await fetch(origin + '/api/' + path, {
    ...(body && {
      method: 'POST',
      headers: { Origin: origin, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    signal: AbortSignal.timeout(15000),
  })
  const data = await res.json()
  if (!res.ok) throw Error((body?.action || path) + ' ' + data.error)
  return data
}
const { config: c } = await api('list')
assert.equal(c.network, false)
const { conn } = await import('../chain.mjs')
const account = (address) => {
  assert.equal(conn.lab, true)
  return conn.getAccountInfo(new PublicKey(address))
}
const balance = async (address) => (await account(address))?.lamports ?? 0
const [alice, bob, trader] = c.voters
const pool = {
  minRaise: '0.3',
  maximum: '0.3',
  limit: '0.2',
  count: 2,
  ...(kind === 'Private Allocation'
    ? { invites: [alice, bob].join(',') }
    : {
        hold: 1800,
        holderTiers: JSON.stringify([
          [100000, 0.1],
          [500000, 0.2],
        ]),
      }),
}
const modes = {
  'Dynamic Fees': {},
  'Milestone Fees': { target: 8000, sustain: 0, liquidity: 1000 },
  'Dev Cap': { cap: '0.001' },
  'Zero Dev': { devBps: 0 },
}
const buy = { window: 120, floor: 5000, slip: 300 }
const routes = {
  wallet: { community: c.community },
  creator: { devBps: 10000 },
  holders: { holderFees: '1' },
  burn: { buyback: 1, ...buy },
  lock: { buyback: 2, ...buy },
}
let completed = 0
let treasury
const ledgers = new Set()
async function check(mode, destination, release) {
  const route = routes[destination]
  let p = await api('create', {
    name: 'Launch matrix',
    symbol: 'MATRIX',
    kind,
    mode,
    devBps: 6000,
    ...modes[mode],
    ...route,
    ...release,
    rate: 1000000,
    maxTax: 200,
    deadlineLaunch: Math.floor(Date.now() / 1000) + 86400,
    ...(kind === 'Public' ? {} : pool),
  })
  const run = async (action, actor = trader, value = {}, campaign = false) => {
    p = await api('action/' + p.mint, {
      action,
      actor,
      value,
      campaign,
      seq: p.events.length,
    })
  }
  if (kind !== 'Public') {
    for (const [actor, amount, stake] of [
      [alice, '0.1', 1e11],
      [bob, '0.2', 5e11],
    ]) {
      await run(
        'join',
        actor,
        { amount, ...(kind === 'Holder-Only' && { stake }) },
        true,
      )
    }
  }
  if (p.deployment && !p.campaign.launched) await run('launch', c.owner)
  assert.ok(p.chain.ruleMatch && p.chain.atomic && p.chain.revoked)
  treasury ??= p.vault
  assert.equal(p.vault, treasury)
  assert.deepEqual(p.chain.shares, [[treasury, 10000]])
  assert.notEqual(p.chain.ledger, treasury)
  assert.ok(!ledgers.has(p.chain.ledger))
  ledgers.add(p.chain.ledger)
  if (kind !== 'Public') {
    await run('autoDelivery', demo('delivery'))
    const g = p.campaign
    assert.equal(g.distributed, g.received - g.devTokens)
    assert.ok(p.vmBalances[alice] > 0)
    assert.ok(Math.abs(p.vmBalances[bob] - 2 * p.vmBalances[alice]) < 0.000003)
  }
  if (+release.dev) {
    const g = p.campaign
    const burnBps = release.vest === 5 ? 10000 : release.vest === 6 ? 3333 : 0
    assert.ok(g.devTokens > 0)
    assert.equal(
      g.burned,
      Number((BigInt(g.devTokens) * BigInt(burnBps)) / 10000n),
    )
    assert.equal(g.claimed, release.vest >= 4 ? g.devTokens - g.burned : 0)
  }
  const dynamicBuy = route.buyback && mode === 'Dev Cap'
  const milestone = mode === 'Milestone Fees'
  await run('buy', trader, dynamicBuy ? '40' : '1')
  assert.ok(p.vmBalances[trader] > 0)
  if (milestone) {
    await run('observe', c.oracle)
    assert.equal(p.state.stage, 0)
  }
  await run('distribute')
  let gross = p.balance
  assert.ok(gross > 0)
  if (milestone) {
    await assert.rejects(run('run'), /Simulation blocked|not unlocked/)
    assert.equal(p.state.paid, 0)
    offset += 40000
    await run('buy', trader, '20')
    await run('observe', c.oracle)
    assert.ok(p.state.stage > 0)
    await run('distribute')
    assert.ok(p.balance > gross)
    gross = p.balance
  }
  if (route.buyback) {
    // Generate enough real VM fees for a purchase even on a 40% route.
    for (let i = 0; i < 4 && gross < 300000000; i++) {
      const amount = Math.floor(p.vmBalances[trader]) - 1000000
      if (amount > 0) await run('sell', trader, String(amount))
      await run('buy', trader, '43')
      await run('distribute')
      gross = p.balance
    }
    const readings = 1 + Math.ceil(p.deployment.sustain / 61)
    for (let sample = 0; sample < readings; sample++) {
      offset += 61000
      await run('price', c.oracle, {}, true)
    }
  }
  const net = gross - Math.floor((gross * 500) / 10000)
  const creatorOnly = destination === 'creator'
  const share =
    mode === 'Zero Dev'
      ? 0
      : creatorOnly
        ? net
        : Math.floor((net * (dynamicBuy ? 1000 : 6000)) / 10000)
  const expected = Math.min(share, mode === 'Dev Cap' ? 1000000 : Infinity)
  const ownerBefore = await balance(c.owner)
  const recipientBefore = await balance(c.community)
  await run('run')
  assert.equal((await balance(c.owner)) - ownerBefore, expected)
  assert.equal(
    (await balance(c.community)) - recipientBefore,
    destination === 'wallet' ? net - share : 0,
  )
  assert.equal(p.state.paid, expected)
  assert.equal(p.state.proposed, 0)
  assert.equal(p.state.reserved, share - expected)
  assert.equal(p.balance, share - expected)
  if (route.holderFees) assert.equal(p.chain.cto.credited, net - share)
  if (route.buyback) assert.equal(p.campaign.buyFund, net - share)
  if (creatorOnly) {
    assert.equal(p.policy.devBps, 10000)
    assert.equal(p.owner, c.owner)
    assert.equal(share, expected + p.state.reserved)
  }
  if (destination === 'wallet')
    assert.equal(p.deployment?.treasury ?? p.policy.community, c.community)
  if (mode === 'Dev Cap') {
    await run('buy', trader, '0.5')
    await run('distribute')
    const total = gross + p.state.proposed
    assert.ok(total > gross)
    await run('run')
    assert.equal(p.state.paid, expected)
    assert.equal(
      p.balance,
      total - Math.floor(total / 20) - net + share - expected,
    )
    if (route.buyback) assert.equal(p.campaign.buyFund, net - share)
    if (route.holderFees) assert.equal(p.chain.cto.credited, net - share)
  }
  if (route.buyback) {
    const buyer = locations(c, p.mint, c.owner).buyer
    const ata = getAssociatedTokenAddressSync(
      new PublicKey(p.mint),
      buyer,
      true,
      TOKEN_2022_PROGRAM_ID,
    )
    const held = async () =>
      (await account(ata))?.data.readBigUInt64LE(64) ?? 0n
    const supply = async () => (await account(p.mint)).data.readBigUInt64LE(36)
    const heldBefore = await held()
    const supplyBefore = await supply()
    const before = p.campaign
    await run('repurchase', trader, {}, true)
    const purchased = p.campaign.repurchased - before.repurchased
    assert.ok(purchased > 0 && p.campaign.buyFund < before.buyFund)
    const burned = route.buyback === 1 ? purchased : 0
    assert.equal(p.campaign.burned - before.burned, burned)
    assert.equal(supplyBefore - (await supply()), BigInt(burned))
    assert.equal((await held()) - heldBefore, BigInt(purchased - burned))
  }
}
for (const mode of Object.keys(modes)) {
  for (const dest of Object.keys(routes)) {
    if (mode === 'Zero Dev' && dest === 'wallet') continue
    if (dest === 'creator' && !['Milestone Fees', 'Dev Cap'].includes(mode))
      continue
    const release =
      releases[
        (completed + Number(group) * 2 + Number(process.argv[3] || 0)) %
          releases.length
      ]
    console.log(kind, mode, dest, release)
    await check(mode, dest, release)
    completed++
  }
}
assert.equal(completed, combinations)
process.exit(0)
