import { tierTag, tierWords } from './tiers.mjs'
import {
  PublicKey,
  TransactionInstruction,
  SystemProgram,
  SYSVAR_INSTRUCTIONS_PUBKEY,
} from '@solana/web3.js'
import {
  TOKEN_PROGRAM_ID as SPL,
  TOKEN_2022_PROGRAM_ID as T,
  NATIVE_MINT as SOL,
  getAssociatedTokenAddressSync as ata,
  createAssociatedTokenAccountIdempotentInstruction as createAta,
} from '@solana/spl-token'
import { OnlinePumpAmmSdk, PUMP_AMM_SDK } from '@pump-fun/pump-swap-sdk'
import { PUMP_SDK, GLOBAL_PDA } from '@pump-fun/pump-sdk'
import BN from 'bn.js'
import { pk, hash, u, num, encode } from './engine.mjs'
import { addresses, conn, inspect, marketKeys } from './chain.mjs'
import { devRelease, devBurnShare } from './compatibility.mjs'
const zero = String(PublicKey.default),
  sys = SystemProgram.programId
const ks =
  'mint owner policy root gate collection previous team1 team2 team3 oracle treasury future issuance'.split(
    ' ',
  )
const nums =
  'mode maximum minimum limit count deadline start quorum dev vest duration lock rate commit reveal hold collateral expiry forfeit liquidity sustain takeover futureBps buyback slip t1 t2 t3 t4 s1 s2 s3 s4 maxTax'.split(
    ' ',
  )
const counters =
  'issued cancelled users deposited votes launched received devTokens claimed accepted bucket1 bucket2 bucket3 bucket4 bucket5 bucket6 bucket7 bucket8 revealed stage since last sampling burned takeoverVotes funded spent buyFund repurchased mc quote tax futureCarry takeoverAt peak remaining priceTime refunded distributed recycled takeoverAmount launchSlot'.split(
    ' ',
  )
const names = [
  'register',
  'join',
  'cancelLaunch',
  'vote',
  'reveal',
  'refund',
  'unstake',
  'claimDev',
  'claim',
  'expire',
  'activate',
  'price',
  'takeover',
  'sponsor',
  'repurchase',
  'releaseFunding',
  'deliver',
]
export const deployments = [
  'Public',
  'Private Allocation',
  'Holder-Only',
  'Auction',
  'Conditional',
]
const bytes = (x) => Buffer.from(x, 'hex')
const leaf = (x) => hash(pk(x).toBuffer())
function merkle(list, user) {
  if (!list.length) return { root: zero, proof: [] }
  let nodes = list.map(leaf).sort(),
    idx = nodes.indexOf(user ? leaf(user) : ''),
    proof = []
  if (user && idx < 0) throw Error('Not on invitation list')
  while (nodes.length > 1) {
    if (nodes.length % 2) nodes.push(nodes.at(-1))
    if (user) proof.push(bytes(nodes[idx ^ 1]))
    const next = []
    for (let i = 0; i < nodes.length; i += 2)
      next.push(
        hash(
          bytes(
            nodes
              .slice(i, i + 2)
              .sort()
              .join(''),
          ),
        ),
      )
    idx >>= 1
    nodes = next
  }
  return { root: String(pk(bytes(nodes[0]))), proof }
}
export function locations(c, mint, user) {
  const seed = (name, ...extra) =>
    PublicKey.findProgramAddressSync(
      [Buffer.from(name), pk(mint).toBuffer(), ...extra],
      pk(c.program),
    )[0]
  return {
    launch: seed('launch'),
    buyer: seed('buyer'),
    seat: seed('seat', pk(user).toBuffer()),
  }
}
export function makePlan(c, p, f) {
  const burnShare = devBurnShare(f)
  if (burnShare == null) throw Error('Invalid dev buy burn percentage')
  const mode = deployments.indexOf(f.kind || 'Public')
  const split = (x) => [
    ...new Set(
      String(x || '')
        .split(/[\s,]+/)
        .filter(Boolean)
        .map((v) => String(pk(v))),
    ),
  ]
  const team = split(f.team),
    list = split(f.invites),
    n = (k, scale = 0) => num(f[k] || 0, scale)
  if (
    !mode &&
    !n('dev', 9) &&
    !n('takeover') &&
    !n('futureBps') &&
    !n('buyback') &&
    !n('teamN') &&
    n('opening') <= Math.floor(Date.now() / 1000) &&
    !f.enforceSchedule
  )
    return null
  if (
    mode < 0 ||
    p.mode === 'Static Split' ||
    p.policy.burnRate ||
    f.existing ||
    f.existingMint ||
    f.pair === 'BUDGET'
  )
    throw Error(
      'New programmable SOL launches only. Disable the fixed burn offer.',
    )
  const { launch, buyer } = locations(c, p.mint, p.owner)
  if (
    [
      String(launch),
      String(buyer),
      String(addresses(p.mint, c.program).vault),
      p.mint,
    ].includes(p.policy.community)
  )
    throw Error('Use a separate community wallet')
  const x = {
    mint: p.mint,
    owner: p.owner,
    treasury: p.policy.community,
    mode,
    list,
    root: merkle(list).root,
    team1: team[0],
    team2: team[1],
    team3: team[2],
    oracle: c.oracle,
    previous: f.previous,
    collection: f.collection,
    gate: mode === 2 ? c.budgetMint : f.gate,
    future: f.future,
    maximum: mode ? n('maximum', 9) : 0,
    minimum: mode ? n('minRaise', 9) : 0,
    limit: mode ? n('limit', 9) : 0,
    count: mode ? n('count') : 0,
    deadline: n('deadlineLaunch'),
    start: n('opening'),
    quorum: n('teamN'),
    dev: n('dev', 9),
    vest: devRelease(f),
    duration: n('duration'),
    lock: n('lock'),
    rate: n('rate', 6),
    commit: n('commit'),
    reveal: n('reveal'),
    hold: n('hold'),
    collateral: n('collateral'),
    expiry: n('expiry'),
    forfeit: n('forfeit'),
    liquidity: n('floor'),
    sustain: n('window'),
    takeover: n('takeover'),
    futureBps: n('futureBps'),
    buyback: n('buyback'),
    slip: n('buyback') ? 300 : n('slip'),
    maxTax: n('maxTax'),
  }
  x.schedule = String(f.steps || '86400,604800,2592000,7776000')
    .split(',')
    .map((v) => num(v.trim()))
  const targets = String(f.thresholds || '100000,500000,1000000,5000000')
    .split(',')
    .map((v) => num(v.trim()))
  if (
    x.schedule.length !== 4 ||
    targets.length !== 4 ||
    [targets, x.schedule].some((arr) =>
      arr.some((v, i) => !v || (i && v <= arr[i - 1])),
    )
  )
    throw Error('Use four increasing positive thresholds and steps')
  targets.forEach((v, i) => {
    x['t' + (i + 1)] = v
    x['s' + (i + 1)] = x.schedule[i]
  })
  if (
    (x.futureBps && x.future === p.mint) ||
    (mode !== 0 && x.minimum < x.count) ||
    x.maximum > 500e9 ||
    x.dev > 500e9 ||
    x.maxTax > 10000 ||
    ![0, 1, 2, 3, 4, 5, 6].includes(x.vest) ||
    (x.vest >= 4 && (!x.dev || x.duration || x.expiry || x.forfeit)) ||
    x.buyback > 2 ||
    x.forfeit > 1 ||
    ((x.buyback || x.vest === 3) && x.oracle === p.owner) ||
    [x.previous, x.collection, x.gate, x.future, ...team, ...list]
      .filter(Boolean)
      .some((k) => k === zero) ||
    x.collection === p.mint ||
    x.previous === p.mint ||
    x.gate === p.mint ||
    (x.mode === 3 && x.limit < 8)
  )
    throw Error('Invalid gate, sponsor mint or auction deposit')
  if (
    (mode === 1 && !list.length) ||
    (mode === 2 && !x.gate) ||
    team.length > 3 ||
    x.quorum > team.length ||
    (x.takeover && !x.quorum) ||
    (x.collection && x.gate) ||
    x.futureBps > 10000 ||
    (x.futureBps && !x.future) ||
    x.treasury === x.owner
  )
    throw Error('Check invitations, gate, signers and destination')
  if (
    (x.buyback || x.vest === 3) &&
    (!x.oracle || !x.liquidity || x.sustain < 120 || x.slip > 1000)
  )
    throw Error(
      'Buybacks and milestone releases need a price source, minimum liquidity, at least 2 minutes and a price change limit of 10% or less',
    )
  if (
    (x.vest === 3 && (!x.dev || !x.expiry)) ||
    (x.dev && x.vest < 2 && !x.duration) ||
    (x.takeover &&
      (!p.policy.devBps ||
        p.policy.quorum ||
        (p.policy.timeout && x.takeover !== p.policy.timeout)))
  )
    throw Error('Incompatible vesting, quorum or developer share')
  if (x.buyback) {
    // UI values 1/2 select the asset disposition. Encode the funding rule
    // separately so existing signed dynamic campaigns retain their semantics.
    const r = p.policy
    const remainder =
      p.mode === 'Zero Dev' ||
      p.mode === 'Milestone Fees' ||
      (p.mode === 'Dynamic Fees' &&
        !r.target &&
        !r.cap &&
        !r.minimum &&
        !r.start &&
        !r.age)
    if (remainder) {
      if (
        r.salary ||
        r.cap ||
        r.job ||
        r.quorum ||
        x.takeover ||
        x.futureBps ||
        (!r.target && r.devBps >= 10000)
      )
        throw Error('Incompatible remaining fee rule')
      x.buyback += 2
    } else if (!r.devBps || r.target || r.salary)
      throw Error('Incompatible dynamic buyback')
  }
  if (
    x.start >= x.deadline ||
    (mode &&
      (!x.minimum ||
        !x.count ||
        !x.limit ||
        x.minimum > x.maximum ||
        x.limit > x.maximum)) ||
    (mode === 3 && !(x.commit < x.reveal && x.reveal < x.deadline)) ||
    ((x.dev || mode) && !x.rate)
  )
    throw Error('Check deadlines, limits and minimum output')
  if (mode === 2 && f.holderTiers) {
    const rows = JSON.parse(f.holderTiers)
    const words = tierWords(rows)
    if (
      x.vest === 2 ||
      x.collateral ||
      !x.hold ||
      x.limit !== Math.min(x.maximum, num(rows.at(-1)[1], 9))
    )
      throw Error('Check holder levels and pool limit')
    x.commit = tierTag
    words.forEach((v, i) => {
      x['s' + (i + 1)] = v
    })
    x.schedule = words
  } else if (mode === 2 && x.commit) throw Error('Invalid holder settings')
  // Signed Plan field shared with the mutually exclusive Earn expiry flag.
  if (x.vest === 6) x.forfeit = burnShare
  p.policy.community = String(launch)
  if (x.takeover) p.policy.timeout = x.takeover
  x.policy = String(pk(bytes(hash(encode(p.policy)))))
  return x
}
export async function bindIssue(p) {
  const mint = pk(p.mint),
    user = pk(p.owner)
  const ix = await PUMP_SDK.createV2Instruction({
    mint,
    user,
    creator: user,
    quoteMint: SOL,
    quoteTokenProgram: SPL,
    name: p.name,
    symbol: p.symbol,
    uri: p.uri,
    mayhemMode: false,
  })
  p.deployment.issuance = String(pk(bytes(hash(ix.data))))
}
export function planBytes(x) {
  return Buffer.concat([
    ...ks.map((k) => pk(x[k] || zero).toBuffer()),
    ...nums.map((k) => u(x[k] || 0)),
  ])
}
function decode(b, x) {
  const expected = planBytes(x)
  if (b.length !== expected.length + counters.length * 8)
    throw Error('Invalid campaign size ' + b.length)
  const out = { match: b.subarray(0, expected.length).equals(expected) }
  counters.forEach((k, i) => {
    out[k] = Number(b.readBigUInt64LE(expected.length + 8 * i))
    if (!Number.isSafeInteger(out[k])) throw Error('Unsafe plan counter')
  })
  if (x.buyback) {
    out.lastBuyAt = out.takeoverAt
    delete out.takeoverAt
  }
  return out
}
export async function readPlan(c, f, user) {
  const { launch, seat } = locations(c, f.mint, user || f.owner)
  const [a, s] = await conn.getMultipleAccountsInfo([launch, seat])
  if (!a) return null
  if (String(a.owner) !== String(c.program) || a.executable)
    throw Error('Unexpected plan owner')
  const out = { ...decode(a.data, f.deployment), address: String(launch) }
  if (
    out.match &&
    (merkle(f.deployment.list || []).root !== f.deployment.root ||
      [1, 2, 3, 4].some(
        (i) => f.deployment['s' + i] !== f.deployment.schedule?.[i - 1],
      ))
  )
    out.match = false
  if (s?.owner.equals(pk(c.program)) && s.data.length === 192) {
    if (
      !s.data.subarray(0, 32).equals(pk(user || f.owner).toBuffer()) ||
      !s.data.subarray(32, 64).equals(pk(f.mint).toBuffer())
    )
      throw Error('Position mismatch')
    out.asset = String(pk(s.data.subarray(96, 128)))
    out.seat = Object.fromEntries(
      'deposit offset tier returned claimed pledged withdrawn joined'
        .split(' ')
        .map((k, i) => [k, Number(s.data.readBigUInt64LE(128 + i * 8))]),
    )
  }
  return out
}
export async function blockTax(actor, bc) {
  const g = await conn.getAccountInfo(GLOBAL_PDA)
  if (!g || g.data.length < 1104) throw Error('Block 0 tax unavailable')
  return bc?.taxExemptCreator?.equals(pk(actor))
    ? 0
    : Number(g.data.readBigUInt64LE(1096))
}
const meta = (pubkey, isWritable = false, isSigner = false) => ({
  pubkey: pk(pubkey),
  isWritable,
  isSigner,
})
const W = (k) => meta(k, true)
const R = (k) => meta(k)
export const bidHash = (mint, actor, amount, tier, salt) =>
  hash(
    Buffer.concat([
      pk(mint).toBuffer(),
      pk(actor).toBuffer(),
      u(amount),
      u(tier),
      bytes(salt),
    ]),
  )
export async function campaignIx(c, f, actor, action, b = {}) {
  const p = f.deployment,
    op = names.indexOf(action)
  if (!p || op < 0) throw Error('Unknown launch operation')
  const who = pk(actor),
    { launch, buyer, seat } = locations(c, f.mint, actor),
    { mint, config, vault, curve, pool } = addresses(f.mint, c.program)
  const keys = [meta(who, true, true), W(launch)],
    parts = [Buffer.from('BDGPLAN1'), Buffer.from([op])],
    before = []
  function ensureAta(asset, authority, program = T) {
    const key = ata(asset, authority, true, program)
    before.push(createAta(who, key, authority, asset, program))
    return key
  }
  if (action === 'register') {
    if (actor !== p.owner) throw Error('Creator required')
    keys.push(meta(mint, false, true), R(sys))
    parts.push(planBytes(p))
  } else if (op === 1) {
    const amount = num(b.amount, 9),
      stake = num(b.stake || 0)
    if (p.mode === 3 && !/^[0-9a-f]{64}$/.test(b.commitment))
      throw Error('Missing bid commitment')
    parts.push(
      u(amount),
      u(stake),
      p.mode === 3 ? bytes(b.commitment) : Buffer.alloc(32),
      ...merkle(p.list, actor).proof,
    )
    keys.push(W(seat), R(sys))
    if (p.previous) {
      const prior = locations(c, p.previous, who)
      keys.push(R(prior.launch), R(prior.seat))
    } else keys.push(R(sys), R(sys))
    if (p.gate || p.collection) {
      const asset = pk(p.gate || b.asset),
        program = (await conn.getAccountInfo(asset)).owner
      const mpl = pk('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s')
      keys.push(
        R(asset),
        W(ata(asset, who, true, program)),
        W(ensureAta(asset, seat, program)),
        R(program),
        R(
          PublicKey.findProgramAddressSync(
            [Buffer.from('metadata'), mpl.toBuffer(), asset.toBuffer()],
            mpl,
          )[0],
        ),
      )
    }
  } else if (op >= 4 && op <= 6) {
    keys.push(W(seat))
    if (op === 4) {
      if (!/^[0-9a-f]{64}$/.test(b.salt)) throw Error('Missing reveal secret')
      parts.push(u(num(b.tier)), bytes(b.salt))
    }
    if (op === 6) {
      const asset = pk((await readPlan(c, f, actor)).asset),
        program = (await conn.getAccountInfo(asset)).owner
      keys.push(
        W(ata(asset, seat, true, program)),
        W(ensureAta(asset, who, program)),
        R(program),
      )
    }
  } else if (op === 16) {
    if (![1, 2].includes(p.mode) || !b.recipient)
      throw Error('Participant required for delivery')
    const participant = pk(b.recipient)
    keys.push(
      W(locations(c, f.mint, participant).seat),
      R(buyer),
      W(ata(mint, buyer, true, T)),
      W(ensureAta(mint, participant)),
      R(T),
      R(participant),
    )
  } else if (op >= 7 && op <= 9) {
    keys.push(
      W(seat),
      R(buyer),
      W(ata(mint, buyer, true, T)),
      W(op === 9 ? mint : ensureAta(mint, who)),
      R(T),
    )
  } else if (op === 10 || op === 14) {
    const first = op === 10
    if (first)
      keys.push(
        R(vault),
        R(config),
        W(buyer),
        R(sys),
        R(mint),
        R(SYSVAR_INSTRUCTIONS_PUBKEY),
      )
    else keys.push(R(T), W(mint), R(sys))
    if (p.dev || p.mode || !first) {
      const global = PUMP_SDK.decodeGlobal(
        await conn.getAccountInfo(GLOBAL_PDA),
      )
      const buybackFeeRecipient = global.buybackFeeRecipients.find(
        (k) => !k.equals(PublicKey.default),
      )
      if (first || !(await conn.getAccountInfo(ata(mint, buyer, true, T))))
        ensureAta(mint, buyer)
      const x = first ? null : await inspect(f.mint, c)
      let ix
      if (x?.bc.complete) {
        ensureAta(SOL, buyer, SPL)
        const swap = await new OnlinePumpAmmSdk(conn).swapSolanaState(
          pool,
          buyer,
        )
        ix = (
          await PUMP_AMM_SDK.buyExactQuoteInV2Instructions(
            swap,
            new BN(1),
            new BN(1),
          )
        ).find((i) =>
          i.programId.equals(
            pool.programId || pk('pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'),
          ),
        )
      } else
        ix = await PUMP_SDK.getBuyExactQuoteInV3InstructionRaw({
          user: buyer,
          mint,
          spendableQuoteIn: new BN(1),
          minTokensOut: new BN(1),
          buybackFeeRecipient,
        })
      if (ix?.keys.length !== 17) throw Error('Unsupported Pump account layout')
      keys.push(...ix.keys.map((k) => ({ ...k, isSigner: false })))
      if (first && [4, 5, 6].includes(p.vest)) {
        keys.push(R(T))
        if (p.vest !== 5) keys.push(W(ensureAta(mint, who)))
      }
      if (!first)
        keys.push(R(curve), R(pool), ...marketKeys(x), R(config), R(vault))
    }
  } else if (op === 11) {
    const x = await inspect(f.mint, c),
      { view } = x
    if (actor !== p.oracle || !view.mc || !view.full)
      throw Error('Market data or oracle unavailable')
    const stamp = await conn.getBlockTime(view.slot)
    if (!stamp || Math.abs(Date.now() / 1000 - stamp) > 60)
      throw Error('Stale market slot')
    keys.push(R(curve), R(pool), ...marketKeys(x), R(config), R(vault))
  } else if (op === 12) keys.push(R(vault))
  else if (op === 15) keys.push(W(pk(p.treasury)))
  else if (op === 13) {
    const target = locations(c, p.future, actor).launch,
      acc = await conn.getAccountInfo(target)
    if (
      !acc?.owner.equals(pk(c.program)) ||
      acc.data.length !== planBytes(p).length + 8 * counters.length
    )
      throw Error('Target launch plan not found')
    keys.push(
      W(target),
      W(pk(acc.data.subarray(32, 64))),
      R(addresses(p.future, c.program).vault),
      R(vault),
    )
  }
  return [
    ...before,
    new TransactionInstruction({
      programId: pk(c.program),
      keys,
      data: Buffer.concat(parts),
    }),
  ]
}
