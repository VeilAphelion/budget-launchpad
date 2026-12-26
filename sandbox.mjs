import { scheduledAmount, windowStart } from './cto-policy.mjs'
import { CTO_SECONDS, paysHolders, sharedFees } from './compatibility.mjs'
import { demo, hash, step, shares, rules, modes, num } from './engine.mjs'
import { addresses } from './chain.mjs'
export const now = () => Math.floor(Date.now() / 1000)
export const settings = {
  owner: demo('owner'),
  platform: demo('platform'),
  oracle: demo('oracle'),
  program: demo('program'),
  community: demo('community'),
  worker: demo('worker'),
  voters: [1, 2, 3].map((demoNum) => demo('v' + demoNum)),
  platformBps: 500,
}
export function record(p, type, details = {}) {
  const prev = p.events.at(-1)?.hash || 'genesis'
  const e = { seq: p.events.length, time: now(), type, details, prev }
  p.events.push({ ...e, hash: hash(JSON.stringify(e)) })
}
export function verify(p) {
  return (
    p.events.every(
      ({ hash: h, ...e }, i) =>
        e.seq === i &&
        e.prev === (i ? p.events[i - 1].hash : 'genesis') &&
        h === hash(JSON.stringify(e)),
    ) &&
    p.events.length > 0 &&
    (!p.deployment ||
      p.events[0].details.deployment === hash(JSON.stringify(p.deployment))) &&
    p.events[0].details.policy === hash(JSON.stringify(p.policy))
  )
}
export function launch(f, c) {
  const policy = rules(f, c)
  const state = step('init', policy, f.owner, now(), 0).state
  const a = addresses(f.mint, c.program)
  const vault = String(sharedFees(policy) ? a.treasury : a.vault)
  const p = {
    name: f.name,
    symbol: f.symbol,
    description: f.description,
    image: f.image,
    mode: f.mode,
    owner: f.owner,
    mint: f.mint,
    terms: f.terms || '',
    uri: f.uri,
    policy,
    vault,
    ...(policy.timeout || paysHolders(policy)
      ? { ctoAddress: String(addresses(f.mint, c.program).cto) }
      : {}),
    state,
    balance: 0,
    events: [],
    shares: shares(policy, vault, f.mode === 'Static Split').map((s) => [
      String(s.address),
      s.shareBps,
    ]),
    route: 'Pump.fun',
    holdings: 0,
    vSol: 30,
    vTokens: 1073000000,
    mc: Math.round((30 / 1.073) * 150),
    liquidity: 0,
    points: [],
    auto: false,
  }
  record(p, c.network ? 'Wallet draft' : 'Local launch', {
    policy: hash(JSON.stringify(policy)),
    shares: p.shares,
  })
  return p
}
export function perform(p, b, c) {
  const { action, value } = b
  if (!verify(p)) throw Error('History does not match policy')
  if (action === 'auto') {
    p.auto = !p.auto
    record(p, p.auto ? 'Scheduler enabled' : 'Scheduler stopped')
    return
  }
  if (action === 'deposit') {
    const amount = num(value, 9)
    if (!amount || amount > 1e12) throw Error('Enter up to 1,000 SOL')
    p.balance += amount
    record(p, 'Simulated fees', { amount })
    return
  }
  if (['buy', 'sell'].includes(action)) {
    const buy = action === 'buy',
      input = num(value, buy ? 9 : 6) / (buy ? 1e9 : 1e6)
    if (!input || input > (buy ? 100 : p.holdings))
      throw Error('Check amount or holdings')
    let sol, tokens
    if (buy) {
      sol = input
      tokens = (p.vTokens * (sol * 0.99)) / (p.vSol + sol * 0.99)
    } else {
      tokens = -input
      sol = (-p.vSol * input) / (p.vTokens + input)
    }
    p.vTokens -= tokens
    p.vSol += buy ? sol * 0.99 : sol
    p.holdings += tokens
    const holder = b.actor || p.owner
    p.simHolders ??= {}
    p.simHolders[holder] = Math.max(0, (p.simHolders[holder] || 0) + tokens)
    const fees = Math.floor(Math.abs(sol) * 1e7)
    p.balance += fees
    p.mc = Math.round((p.vSol / p.vTokens) * 1e9 * 150)
    p.liquidity = Math.round((p.vSol - 30) * 150)
    p.points.push(p.mc)
    record(p, action, { sol: buy ? sol : sol * 0.99, tokens, fees })
    if (p.route === 'Pump.fun' && p.vSol >= 115) {
      p.route = 'PumpSwap'
      record(p, 'Simulated migration')
    }
    return
  }
  if (p.mode === 'Static Split') {
    if (action !== 'run' || !p.balance) throw Error('Nothing to distribute')
    const amount = p.balance,
      payouts = p.shares.map(([address, bps]) => [
        address,
        Number((BigInt(amount) * BigInt(bps)) / 10000n),
      ])
    p.balance -= payouts.reduce((n, x) => n + x[1], 0)
    if (p.balance === amount) throw Error('Dust only')
    p.state.total += amount - p.balance
    p.state.paid += payouts.find((x) => x[0] === p.owner)?.[1] || 0
    record(p, 'Static distribution', { payouts })
    return
  }
  const actor = action === 'observe' ? c.oracle : b.actor || p.owner
  const args =
    action === 'observe'
      ? [p.mc, p.liquidity]
      : action === 'burn'
        ? [num(value, 6)]
        : []
  if (action === 'burn' && args[0] > p.holdings * 1e6)
    throw Error('Insufficient tokens')
  const { state, out } = step(action, p.state, actor, now(), p.balance, args)
  p.balance -= out.platform + out.dev + out.community + out.worker + out.offer
  p.holdings -= out.burned / 1e6
  p.state = state
  if (
    action === 'run' &&
    p.ctoAddress &&
    (paysHolders(state) ||
      (state.timeout === CTO_SECONDS && now() - state.beat >= state.timeout)) &&
    out.community
  ) {
    const sim = (p.simCto ??= {
      address: p.ctoAddress,
      credited: 0,
      paid: 0,
      balances: {},
    })
    const start = windowStart(now())
    if (sim.window !== start) {
      sim.window = start
      sim.cutoff = sim.credited
    }
    sim.active = true
    sim.settled ??= 0
    sim.credited += out.community
    out.reserve = out.community
    out.community = 0
  }
  record(p, action, { actor, ...out })
}
export function settleSimulation(p, time = now()) {
  const sim = p.simCto
  const amount = scheduledAmount(sim, time)
  if (!amount) return false
  const entries = Object.entries(p.simHolders || {})
    .filter(([k, v]) => k !== p.owner && v > 0)
    .sort()
  const total = entries.reduce((n, [, v]) => n + v, 0)
  sim.settled = windowStart(time)
  let used = 0
  for (const [i, [key, v]] of entries.entries()) {
    const n =
      (i === entries.length - 1
        ? amount
        : Math.floor(amount * ((used + v) / total))) -
      Math.floor(amount * (used / total))
    used += v
    sim.balances[key] = (sim.balances[key] || 0) + n
    sim.paid += n
  }
  record(p, 'Simulated holder snapshot', {
    window: sim.settled,
    amount: total ? amount : 0,
    wallets: entries.length,
  })
  return true
}
export function seeds(c) {
  return [
    ['Orbit', 'ORBT', 1, 842300, 12.4, 36.25],
    ['Kernel', 'KERN', 2, 384150, 6.72, 14.63],
    ['Papertrail', 'PAPR', 7, 96200, -3.18, 8.47],
    ['Beacon', 'BCN', 0, 48210, 18.9, 4.8],
    ['Monogram', 'MONO', 5, 18840, -1.02, 1.2],
  ].map(([name, symbol, i, mc, change, fees], j) => {
    const p = launch(
      {
        name,
        symbol,
        mode: modes[i],
        owner: j ? demo(name) : c.owner,
        mint: demo(symbol),
        community: c.community,
        devBps: i === 7 ? 0 : 6000,
        ...[
          { target: 50000, liquidity: 3000, sustain: 300 },
          { salary: 5, period: 604800 },
          { cap: 50 },
          ,
          ,
          { voters: c.voters.join(','), quorum: 3 },
        ][i],
      },
      c,
    )
    p.icon = j + 1
    p.mc = mc
    p.change = change
    p.vSol = Math.sqrt((mc * 30 * 1.073) / 150)
    p.vTokens = (30 * 1073000000) / p.vSol
    p.liquidity = Math.floor((p.vSol - 30) * 150)
    p.route = j < 3 ? 'PumpSwap' : 'Pump.fun'
    p.points = Array.from({ length: 40 }, (_, k) =>
      Math.round(
        mc *
          (1 -
            ((change / 100) * (39 - k)) / 39 +
            (Math.sin(k * 1.73 + j * 3) +
              Math.cos(k * 0.52 + j * 9) * 2 +
              Math.sin(k * 8.43 + j * 5) * 1.4) *
              0.014),
      ),
    )
    p.points.push(mc)
    perform(p, { action: 'deposit', value: fees }, c)
    return p
  })
}
