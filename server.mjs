import { paysHolders, sharedFees, awaitingTarget, SHARED_RETAIN } from './compatibility.mjs'
import {checkBudgetMint} from './budget-mint.mjs'
import { bindBudgetMint } from './ops/budget-binding.mjs'
import {treasuryStatus} from './treasury.mjs'
import { remember, recoverIssue } from './receipts.mjs'
import { releaseIssues, checkIdentity } from './release-config.mjs'
import { openWallet } from './registry.mjs'
import { visionGrpc } from './rpc.mjs'
import { watchLogs } from './transaction-feed.mjs'
import { launchIndexer, publishedLaunch, registryEntry } from './public-launches.mjs'
import { createRelay } from './jito.mjs'
import { redact } from './rpc.mjs'
import { firstPurchase } from './first-purchase.mjs'
import { holderWorkDue, manifestPath } from './cto.mjs'
import { streamBoard } from './market-board.mjs'
import { stream } from './live-stream.mjs'
import { liveApi } from './live-chain.mjs'
import { conflictFor, creatorTimeout } from './compatibility.mjs'
import { marketFeed, markets, pairInfo } from './market-feed.mjs'
import {
  authorizations,
  assertNetwork,
  mainnet,
  validEvidence,
} from './authority.mjs'
import {
  bindIssue,
  makePlan,
  readPlan,
  campaignIx,
  blockTax,
} from './deployment.mjs'
import { demo, step } from './engine.mjs'
import { due } from './delivery.mjs'
import { lab, qaPrefix, holderFolder } from './lab.mjs'
import { profile, link } from './reputation.mjs'
import { passport } from './passport.mjs'
import http from 'node:http'
import fs from 'node:fs'
import { Keypair } from '@solana/web3.js'
import {
  settings,
  launch,
  perform,
  seeds,
  record,
  verify,
  settleSimulation,
} from './sandbox.mjs'
import { num, hash, pk, modes, encode } from './engine.mjs'
import {
  inspect,
  conn,
  plan,
  unsigned,
  prepareLaunch,
  programIdentity,
} from './chain.mjs'
const env = process.env,
  port = Number(env.PORT || 4187),
  network = env.MODE === 'wallet',
  isolated = env.TEST_DB === 'yes' && !network,
  browseOnly = !network && !isolated
const config = {
  ...(isolated ? settings : { owner: '', community: '', worker: '', voters: [], oracle: null }),
  browseOnly,
  sharedTreasury: true,
  genesisWallet: network ? env.BUDGET_GENESIS_WALLET || null : isolated ? settings.owner : null,
  platformBps: num(env.PLATFORM_BPS ?? 500),
  network,
  modes,
  priceRaw: network ? num(env.BUDGET_RAW || 0) : 0,
  budgetMint: env.BUDGET_MINT || null,
}
if (isolated) config.budgetMint = demo('budget')
if (network) {
  if (!env.PROGRAM_ID || !env.PLATFORM || config.platformBps >= 10000)
    throw Error('Set valid program, platform and fee')
  config.genesis = await assertNetwork(conn, env.SOLANA_GENESIS || mainnet)
  Object.assign(config, {
    program: pk(env.PROGRAM_ID).toString(),
    platform: pk(env.PLATFORM).toString(),
    community: '',
    worker: '',
    voters: [],
    owner: '',
    oracle: env.ORACLE || null,
  })
  if (env.TEST_DB !== 'yes') {
    config.budgetMint = (await bindBudgetMint(env, conn, inspect)) || null
    const issues = releaseIssues({ ...env, BUDGET_MINT: config.budgetMint }, fs.readFileSync('budget.so'))
    if (issues.length) throw Error(issues.join(', '))
    const treasury = await treasuryStatus(conn)
    if (treasury.balance < treasury.minimum) throw Error('Platform treasury not funded for rent')
    if (config.budgetMint) await checkBudgetMint(conn,config.budgetMint)
    if (!checkIdentity(await programIdentity(config.program), env))
      throw Error('Deployment identity or upgrade authority mismatch')
  }
  if (config.priceRaw && !config.budgetMint) throw Error('BUDGET_MINT required')
}
fs.mkdirSync('data', { recursive: true })
const file =
  'data/' +
  (network
    ? env.TEST_DB === 'yes'
      ? 'wallet-qa'
      : 'wallet'
    : qaPrefix) +
  '.json'
const db = network ? openWallet(file) : null
let storageFault = false
const items = browseOnly ? [] : db
  ? db.list()
  : fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file))
    : network
      ? []
      : seeds(config)
const save = () => {
  if (browseOnly) throw Error('Launch registration is unavailable')
  if (db) {
    try {
      return db.save(items)
    } catch (err) {
      storageFault = true
      throw err
    }
  }
  fs.writeFileSync(file + '.tmp', JSON.stringify(items), { flush: true })
  for (let tries = 0; ; tries++) {
    try {
      fs.renameSync(file + '.tmp', file)
      break
    } catch (e) {
      if (tries >= 6 || !['EPERM', 'EBUSY'].includes(e.code)) throw e
      Atomics.wait(
        new Int32Array(new SharedArrayBuffer(4)),
        0,
        0,
        10 * (tries + 1),
      )
    }
  }
}
if (isolated) save()
const local = 'http://127.0.0.1:' + port
const base = network && env.PUBLIC_ORIGIN ? env.PUBLIC_ORIGIN : local
if (
  base !== local &&
  (new URL(base).origin !== base || !base.startsWith('https://'))
)
  throw Error('PUBLIC_ORIGIN must be an exact HTTPS origin')
const site = new URL(base)
let quota = 0,
  windowStart = Date.now()
function uploadQuota() {
  if (Date.now() - windowStart >= 60000) {
    quota = 0
    windowStart = Date.now()
  }
  if (++quota > 10) throw Error('IPFS upload limit reached. Retry later.')
}
const traffic = new Map()
function admit(request, url) {
  const op = url.split('/')[2]
  const stream = op === 'market-stream' || op === 'tape'
  const expensive = [
    'prepare',
    'challenge',
    'trade-quote',
    'create',
    'sync',
    'asset',
  ].includes(op)
  if (!stream && !expensive) return true
  const now = Date.now()
  const key =
    (env.PUBLIC_ORIGIN && network ? request.headers['x-real-ip'] : null) ||
    request.socket.remoteAddress
  const bucket = (stream ? 'stream:' : 'api:') + key
  const last = traffic.get(bucket)
  if (!last || last.until <= now) {
    if (traffic.size >= 4096)
      for (const [k, v] of traffic) if (v.until <= now) traffic.delete(k)
    if (traffic.size >= 4096) return false
    traffic.set(bucket, { used: 1, until: now + 60000 })
    return true
  }
  return ++last.used <= (stream ? 30 : 100)
}
const auth = authorizations(base, config)
const locked = new Set()
async function exclusive(id, task) {
  if (locked.has(id))
    throw Error('Action in progress. Refresh before retrying.')
  locked.add(id)
  try {
    return await task()
  } finally {
    locked.delete(id)
  }
}
function snapshot(p) {
  if (!network || !p.chain || validEvidence(p)) return p
  return {
    ...p,
    mc: null,
    liquidity: null,
    chain: {
      ...p.chain,
      stale: true,
      full: false,
      ruleMatch: false,
      matched: false,
      atomic: false,
      staticMatch: false,
    },
  }
}
async function pin(blob, name) {
  if (!env.PINATA_JWT)
    throw Error('Configure IPFS or provide a permanent HTTPS metadata URI')
  const fd = new FormData()
  fd.set('network', 'public')
  fd.set('file', blob, name)
  const r = await fetch('https://uploads.pinata.cloud/v3/files', {
    method: 'POST',
    signal: AbortSignal.timeout(20000),
    redirect: 'error',
    headers: { Authorization: 'Bearer ' + env.PINATA_JWT },
    body: fd,
  })
  const x = await r.json()
  if (!r.ok || !/^[a-zA-Z0-9]{40,100}$/.test(x.data?.cid || ''))
    throw Error('IPFS upload failed')
  return 'https://ipfs.io/ipfs/' + x.data.cid
}
async function create(b) {
  // Retain the original mode ID for existing plans and refunds.
  if (
    [modes[4], modes[5]].includes(b.mode) ||
    Number(b.job) ||
    Number(b.quorum)
  )
    throw Error('Task and Votes are unavailable for new launches.')
  // A fixed split with a first purchase still uses the vault's policy ID.
  const timeout = creatorTimeout(b)
  if (b.pair === 'BUDGET')
    throw Error('The BUDGET fee vault requires a SOL pair.')
  if (
    b.mode === modes[3] ||
    Number(b.takeover) ||
    (b.timeout !== undefined && Number(b.timeout) !== timeout) ||
    (network && timeout && b.timeout == null)
  )
    throw Error(
      'A 7-day automatic CTO is required for creator pay. Standalone check-ins are unavailable for new launches.',
    )
  if (b.mode === modes[8])
    throw Error('Creator payouts require the BUDGET vault and automatic CTO.')
  if (
    b.mode === modes[6] &&
    [
      'salary',
      'cap',
      'age',
      'start',
      'minimum',
      'target',
      'second',
      'firstBps',
      'burnRate',
      'takeover',
      'futureBps',
    ].some((key) => Number(b[key]))
  )
    throw Error('Custom is unavailable for new launches.')
  if (
    b.mode === modes[6] &&
    !(Number(b.devBps) > 0 && Number(b.devBps) < 10000)
  )
    throw Error(
      'Sharing needs two positive shares. Standard is unavailable for new launches.',
    )
  if (b.kind === 'Auction')
    throw Error('Auction is unavailable for new launches.')
  if (b.kind === 'Conditional')
    throw Error('Goal is unavailable for new launches.')
  const conflict = conflictFor(
    { ...b, owner: network ? b.owner : config.owner },
    modes.indexOf(b.mode),
    config,
  )
  if (conflict) throw Error(conflict)
  const proof = network ? await auth.consume(b) : null
  const name = String(b.name || '').trim(),
    symbol = String(b.symbol || '').toUpperCase(),
    description = String(b.description || '').slice(0, 500)
  if (!name || Buffer.byteLength(name) > 32 || !/^[A-Z0-9]{1,10}$/.test(symbol))
    throw Error('Name up to 32 bytes and ticker up to 10 letters or digits')
  if (b.retainFees && (b.retainFees !== '1' || symbol !== 'BUDGET' ||
      (network ? b.owner : config.owner) !== config.genesisWallet ||
      (network && config.budgetMint)))
    throw Error('Treasury accumulation is only available for the initial BUDGET launch')
  const labId = String(Keypair.generate().publicKey)
  const mint = network ? pk(b.mint).toString() : demo(labId)
  if (items.some((x) => x.mint === mint)) throw Error('Draft already exists')
  let image = '',
    uri = String(b.uri || '')
  let blob
  if (b.image) {
    const match = /^data:image\/(png|jpeg|webp);base64,([0-9A-Za-z+/=]+)$/.exec(
      b.image,
    )
    if (!match) throw Error('PNG, JPEG or WebP required')
    const bytes = Buffer.from(match[2], 'base64')
    if (bytes.length > 1024 * 1024) throw Error('Image exceeds 1 MB')
    const magic = [
      match[1] === 'png' &&
        bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
      match[1] === 'jpeg' && bytes.subarray(0, 3).toString('hex') === 'ffd8ff',
      match[1] === 'webp' &&
        bytes.subarray(0, 4).toString() === 'RIFF' &&
        bytes.subarray(8, 12).toString() === 'WEBP',
    ]
    if (!magic.some(Boolean)) throw Error('Image header mismatch')
    image = '/media/' + hash(bytes) + '.' + match[1]
    fs.writeFileSync('data/' + image.split('/').pop(), bytes)
    blob = new Blob([bytes], { type: 'image/' + match[1] })
  }
  if (network && b.existing) {
    const x = await inspect(mint, config)
    if (x.view.creator !== b.owner || x.split)
      throw Error('A SOL creator mint without a sharing config is required')
  }
  const p = launch(
    {
      ...b,
      timeout,
      name,
      symbol,
      description,
      image,
      mint,
      owner: network ? b.owner : config.owner,
      uri,
    },
    config,
  )
  if (proof) {
    p.author = proof
    p.settings = {
      platform: config.platform,
      platformBps: config.platformBps,
      priceRaw: config.priceRaw,
      budgetMint: config.budgetMint,
      program: config.program,
      genesis: config.genesis,
    }
  }
  if (network && !sharedFees(p.policy)) throw Error('New launches require the shared treasury')
  const d = makePlan(config, p, b)
  if (network && p.quoteMint) throw Error('Platform treasury supports SOL fees only')
  if (d) {
    p.deployment = d
    p.state = step(
      'init',
      p.policy,
      p.owner,
      Math.floor(Date.now() / 1000),
      0,
    ).state
    p.route = 'Awaiting issue'
    p.mc = null
    p.liquidity = null
    p.events = []
  }

  if (network) {
    p.existing = !!b.existing
    p.mc = null
    p.route = p.existing ? 'Existing' : 'Draft'
    p.liquidity = null
  }
  if (network && !p.existing && !uri) {
    uploadQuota()
    if (!blob) throw Error('Upload an image or add a permanent metadata URI')
    const src = await pin(blob, 'image')
    p.uri = await pin(
      new Blob(
        [
          JSON.stringify({
            name,
            symbol,
            description,
            image: src,
            showName: true,
          }),
        ],
        { type: 'application/json' },
      ),
      'metadata.json',
    )
  }
  if (
    network &&
    !p.existing &&
    (!p.uri.startsWith('https://') ||
      Buffer.byteLength(p.uri) > 200 ||
      /[\s\u0000-\u001f]/.test(p.uri) ||
      !!new URL(p.uri).username ||
      !!new URL(p.uri).password)
  )
    throw Error('Invalid metadata URL')
  if (d) {
    if (!network) {
      p.labId = labId
      p.uri = 'https://example.invalid/' + mint
    }
    await bindIssue(p)
    record(p, 'Deployment plan', {
      policy: hash(JSON.stringify(p.policy)),
      deployment: hash(JSON.stringify(d)),
    })
    if (!network) await lab(config, p, { action: 'launch' })
  }
  if (!network && !d) {
    p.uri = base + '/api/meta/' + mint
    // Public launches with no upfront purchase issue directly, without a campaign.
    // Do not send them to the legacy quote-only curve.
    if (!p.existing && !b.existing && !b.existingMint && p.mode !== 'Static Split' && !p.quoteMint) {
      p.labId = labId
      p.uri = 'https://example.invalid/' + mint
      await lab(config, p, { action: 'launch' })
    }
  }
  if (items.some((x) => x.mint === mint)) throw Error('Duplicate mint')
  items.unshift(p)
  save()
  return p
}
const relay = createRelay(
  env.TEST_DB === 'yes'
    ? conn.testRelay ||
        (() => {
          throw Error('No offline relay installed')
        })
    : undefined,
)
async function syncLaunch(p, background = false) {
  const id = p.mint
  await recoverIssue(conn, p, save)
  if (background && (p.pendingIssue || (!p.launchSignature && !p.existing)))
    return p
  if (p.deployment) {
    p.campaign = await readPlan(config, p)
    if (!p.campaign?.launched) {
      p.chain = null
      save()
      return p
    }
  }

  const { view } = await inspect(id, config, p.quoteMint)
  if (!p.existing && p.launchSignature) {
    const receipt = await conn.getTransaction(p.launchSignature, {
      commitment: 'finalized',
      maxSupportedTransactionVersion: 0,
    })
    view.atomic =
      !!receipt &&
      receipt.meta?.err === null &&
      hash(Buffer.from(receipt.transaction.message.serialize())) ===
        p.messageHash
  }
  view.checkedAt = Date.now()
  if (p.deployment) view.campaign = p.campaign
  view.ruleMatch =
    view.full &&
    encode(p.policy).equals(encode(view.state)) &&
    (!p.deployment || p.campaign?.match === true)
  view.staticMatch =
    p.mode === 'Static Split' &&
    view.matched &&
    JSON.stringify(view.shares) === JSON.stringify(p.shares)
  const sigs = await conn.getSignaturesForAddress(
    pk(view.full ? view.ledger : view.config),
    { limit: 20 },
    'finalized',
  )
  Object.assign(p, {
    chain: view,
    signatures: sigs,
    mc: view.mc,
    balance: view.balance,
    liquidity: view.liquidity,
    route: view.route,
    state: view.state || p.state,
  })
  if (view.mc) p.points = [...p.points.slice(-99), view.mc]
  save()
  return p
}

const backgroundChecks = new Map()
if (network && env.TEST_DB !== 'yes') {
  const index = launchIndexer({
    items,
    config,
    release: env,
    sync(p) {
      if (storageFault || locked.has(p.mint)) return
      const job = exclusive(p.mint, () => syncLaunch(p, true))
      backgroundChecks.set(p.mint, job)
      return job.finally(() => backgroundChecks.delete(p.mint))
    },
    onError: (mint, e) =>
      console.warn('Launch verification deferred', mint, redact(e.message)),
  })
  if (visionGrpc)
    watchLogs([config.program], {
      log: (_, event) => index.notify(event.signature),
      status: (online) => {
        if (online) index.tick()
      },
    })
  setInterval(index.tick, 2000).unref()
  index.tick()
}
async function api(url, b, get) {
  const op = url.split('/')[2]
  if (!get && op === 'jito') {
    if (
      network &&
      env.TEST_DB !== 'yes' &&
      !checkIdentity(await programIdentity(config.program), env)
    )
      throw Error('Deployment identity changed')
    return relay.submit(b)
  }
  const result = await dispatch(url, b, get)
  if (!get && (op === 'trade-quote' || (network && op === 'prepare')))
    return relay.issue(
      result,
      op === 'trade-quote' ? mainnet : config.genesis,
      op === 'prepare' && (result.alt || result.launch)
        ? (signature, message) => {
            const mint = url.split('/')[3]
            return exclusive(mint, () => {
              const row = items.find((p) => p.mint === mint)
              remember(row, result, signature, message)
              save()
            })
          }
        : undefined,
    )
  return result
}
async function dispatch(url, b, get) {
  const [op, id] = url.slice(5).split('/')
  if (browseOnly && !get && !['asset','trade-quote','trade-status','link'].includes(op))
    throw Error('Launch registration is unavailable')
  if (!get && ['asset', 'trade-quote', 'trade-status'].includes(op))
    return liveApi(id, op, b)
  if (get && op === 'markets') return markets()
  if (get && (op === 'chart' || op === 'pair')) {
    const [, , , , interval, route, currency] = url.split('/')
    if (currency === 'budget' && !config.budgetMint)
      throw Error('No BUDGET mint')
    if (op === 'pair')
      return pairInfo(
        id,
        currency === 'budget' ? config.budgetMint : undefined,
        route,
      )
    return marketFeed(
      id,
      interval,
      currency === 'budget' ? config.budgetMint : undefined,
      route,
    )
  }
  if (network && !get && op === 'challenge') return auth.begin(b)
  const published = () => isolated ? items : items.filter(p => publishedLaunch(p, config, env))
  if (get && op === 'profile')
    return profile(published().map(snapshot), String(pk(id)), network)
  if (!get && op === 'link') return link(b)
  if (!get && op === 'first-purchase')
    return firstPurchase(network ? conn : null, b.maximum, b.dev)
  if (get && op === 'tax' && !browseOnly)
    return {
      bps: network
        ? await blockTax(config.program)
        : Number(
            Buffer.from(
              JSON.parse(fs.readFileSync('bank/snapshot.json')).accounts[
                '4wTV1YmiEkRvAtNtsSGPtUrqRYQMe5SKy2uB4Jjaxnjf'
              ][2],
              'base64',
            ).readBigUInt64LE(1096),
          ),
    }
  if (get && (op === 'list' || op === 'launches')) {
    const rows = op === 'launches' ? published() : isolated ? items : items.filter(p => registryEntry(p, config))
    return { config, items: rows.map(snapshot).map(({ events, ...p }) => p) }
  }
  if (!get && op === 'create')
    return exclusive(b.mint || 'sandbox-create', () => create(b))
  const p = items.find((x) => x.mint === id)
  if (!p || (!isolated && !registryEntry(p, config))) throw Error('Unknown mint')
  if (
    network &&
    p.settings &&
    (p.settings.genesis !== config.genesis ||
      p.settings.program !== config.program)
  )
    throw Error('Registry network or program mismatch')
  if (get && op === 'meta')
    return {
      name: p.name,
      symbol: p.symbol,
      description: p.description,
      image: p.image ? base + p.image : '',
    }
  if (get && op === 'holders') {
    const x = p.chain?.cto
    if (!x?.round) throw Error('No committed holder snapshot')
    return JSON.parse(
      fs.readFileSync(
        manifestPath(
          network ? 'data/cto' : holderFolder,
          p.mint,
          x.round,
          x.slot,
        ),
        'utf8',
      ),
    )
  }
  if (get && op === 'token')
    return {
      ...snapshot(p),
      valid: verify(p),
      passport: passport(snapshot(p), network),
    }
  if (network) {
    if (get && op === 'sync') return syncLaunch(p)
    if (!get && op === 'receipt') {
      if (!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(b.signature))
        throw Error('Invalid signature')
      if (p.pendingIssue?.signature === b.signature) {
        const state = await recoverIssue(conn, p, save)
        if (['failed', 'expired'].includes(state))
          throw Error('Transaction ' + state + '. Refresh before retrying.')
        return { waiting: state === 'pending' }
      }
      const result = await conn.getSignatureStatuses([b.signature], {
        searchTransactionHistory: true,
      })
      const status = result.value[0]
      if (status?.err)
        throw Error('Transaction failed. Refresh before retrying.')
      if (status?.confirmationStatus !== 'finalized') return { waiting: true }
      const receipt = await conn.getTransaction(b.signature, {
        commitment: 'finalized',
        maxSupportedTransactionVersion: 0,
      })
      if (!receipt) return { waiting: true }
      const msg = receipt.transaction.message
      if (receipt.meta?.err !== null) throw Error('Unconfirmed receipt')
      if (String(msg.staticAccountKeys[0]) === p.owner) {
        const digest = hash(Buffer.from(msg.serialize()))
        if (p.launchDigests?.includes(digest)) {
          p.messageHash = digest
          p.launchSignature = b.signature
          save()
        }
      }
      return { waiting: false }
    }
    if (!get && op === 'prepare') {
      // The platform mint was necessarily unknown when its own reserve was
      // signed. Keep every other setting pinned after it becomes active.
      const activatedReserve = p.policy?.terms === SHARED_RETAIN &&
        p.mint === config.budgetMint && p.launchSignature && !config.priceRaw
      if (
        !p.settings ||
        Object.entries(p.settings).some(([k, v]) => config[k] !== v &&
          !(activatedReserve && k === 'budgetMint' && v === null))
      )
        throw Error('Network or pricing differs from signed draft')
      if (!verify(p)) throw Error('Policy record mismatch')
      if (
        ['launch', 'join', 'setup'].includes(b.action) &&
        (p.mode === modes[8] || p.policy.timeout !== creatorTimeout(p.policy))
      )
        throw Error('This draft predates automatic CTO. Start a new launch.')
      if (
        b.action === 'launch' ||
        b.action === 'setup' ||
        b.action === 'join'
      ) {
        await assertNetwork(conn, config.genesis)
      }
      if (b.campaign) {
        if (!(await programIdentity(config.program)).verified)
          throw Error('Program mismatch')
        const info = await readPlan(config, p, b.actor)
        if (!info?.match || ['activate', 'register'].includes(b.action))
          throw Error('Check registered terms')
        return unsigned(
          await campaignIx(config, p, b.actor, b.action, b.value),
          b.actor,
          [],
          b.action,
        )
      }
      if (b.action === 'launch') {
        if ((await recoverIssue(conn, p, save)) === 'pending')
          throw Error(
            'Previous launch transaction pending. Refresh before retrying.',
          )
        const f = { ...p }
        const prepared = await prepareLaunch(config, f, b.actor)
        if (prepared.launch) {
          const { VersionedTransaction } = await import('@solana/web3.js')
          const digest = hash(
            Buffer.from(
              VersionedTransaction.deserialize(
                Buffer.from(prepared.raw, 'base64'),
              ).message.serialize(),
            ),
          )
          p.launchDigests = [
            ...new Set([...(p.launchDigests || []), digest]),
          ].slice(-32)
          save()
        }
        return prepared
      }
      if (
        b.action === 'setup' &&
        p.mode !== 'Static Split' &&
        !(await programIdentity(config.program)).verified
      )
        throw Error('Program mismatch')
      return unsigned(
        await plan(config, p, b.actor, b.action, b.value),
        b.actor,
      )
    }
  } else if (!get && op === 'action') {
    if (b.seq !== p.events.length)
      throw Error('Record changed. Refresh before retrying.')
    if (p.labId) {
      try {
        return await lab(config, p, b)
      } finally {
        save()
      }
    } else perform(p, b, config)
    save()
    return p
  }
  throw Error('Action unavailable')
}
if (isolated) {
  setInterval(() => {
    for (const p of items) {
      const d = p.deployment,
        g = p.campaign
      if (!d?.buyback || !g?.launched || locked.has(p.mint)) continue
      const clock = Math.floor(Date.now() / 1000)
      const expired = p.state.timeout && clock >= p.state.beat + p.state.timeout
      const fees =
        p.chain?.pending > 0 || p.balance > p.state.reserved + p.state.burn
      if (expired && fees) continue // The holder loop takes priority.
      if (
        !fees &&
        g.buyFund < 100_000_000 &&
        d.vest !== 3 &&
        !(p.state.target && !p.state.stage && !expired)
      )
        continue
      exclusive(p.mint, async () => {
        const seq = p.events.length
        try {
          await lab(config, p, {
            action: 'autoBuyback',
            actor: demo('delivery'),
          })
        } finally {
          if (p.events.length !== seq) save()
        }
      }).catch((e) => console.warn('Local buyback deferred', p.mint, e.message))
    }
  }, 12000).unref()
  setInterval(() => {
    for (const p of items) {
      if (
        !p.ctoAddress ||
        !p.labId ||
        !p.chain?.ruleMatch ||
        (p.deployment && !p.campaign?.launched) ||
        locked.has(p.mint) ||
        (!paysHolders(p.policy) && p.state.beat + p.state.timeout > Date.now() / 1000)
      )
        continue
      const x = p.chain?.cto
      if (!(
        holderWorkDue(x, Math.floor(Date.now() / 1000)) ||
        p.chain?.pending > 0 ||
        (!awaitingTarget(p.state, Date.now()/1000) && p.balance > p.state.reserved + p.state.burn)
      ))
        continue
      exclusive(p.mint, async () => {
        try {
          await lab(config, p, {
            action: 'autoHolders',
            actor: demo('delivery'),
          })
        } finally {
          save()
        }
      }).catch((e) => console.warn('Local holder distribution', e.message))
    }
  }, 12000).unref()
  setInterval(() => {
    for (const p of items) {
      if (
        !due(p, p.campaign, Math.floor(Date.now() / 1000)) ||
        locked.has(p.mint)
      )
        continue
      exclusive(p.mint, async () => {
        try {
          await lab(config, p, {
            action: 'autoDelivery',
            actor: demo('delivery'),
          })
        } finally {
          save()
        }
      }).catch((e) => console.error('Local delivery', p.mint, e.message))
    }
  }, 3000).unref()
}
if (isolated)
  setInterval(() => {
    for (const p of items) {
      if (!p.labId && p.simCto && settleSimulation(p)) save()
      if (
        (p.auto ||
          (p.ctoAddress &&
            p.state.beat + p.state.timeout <= Date.now() / 1000 &&
            p.balance > p.state.reserved + p.state.burn)) &&
        !p.labId
      ) {
        for (const action of [
          ...(p.state.target && Date.now() / 1000 - p.state.last >= 30
            ? ['observe']
            : []),
          'run',
        ]) {
          try {
            perform(p, { action }, config)
            save()
          } catch {}
        }
      }
    }
  }, 15000).unref()
const files = {
  '/': 'public/index.html',
  ...(isolated && { '/button-options.html': 'legacy-preview/button-options.html' }),
  '/app.js': 'public/app.js',
  '/perihelion.mp4': 'public/perihelion.mp4',
  '/perihelion.webp': 'public/perihelion.webp',
  '/wake.mp4': 'public/wake.mp4',
  '/style.css': 'public/style.css',
  '/legacy.css': 'public/legacy.css',
  '/colonnade.png': 'public/colonnade.png',
  '/geist.woff2': 'public/geist-latin-wght-normal.woff2',
  '/geist-mono.woff2': 'public/geist-mono-latin-wght-normal.woff2',
  '/manrope.woff2': 'public/manrope-latin-wght-normal.woff2',
  '/geist-OFL.txt': 'public/geist-OFL.txt',
  '/geist-mono-OFL.txt': 'public/geist-mono-OFL.txt',
  '/manrope-OFL.txt': 'public/manrope-OFL.txt',
  '/editions.css': 'public/editions.css',
  '/after-sun.png': 'public/after-sun.png',
  '/after-dunes.png': 'public/after-dunes.png',
  '/anton.woff2': 'public/anton.woff2',
  '/anton-OFL.txt': 'public/anton-OFL.txt',
  '/wallet.js': 'node_modules/@solana/web3.js/lib/index.iife.min.js',
  '/mono.woff2':
    'node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2',
}
for (const name of ['idle','collision','wake']) {
  for (const height of [720,1080,1440,2160]) {
    if(name==='wake' && height===2160) continue
    const clip='/'+name+'-'+height+'.mp4'
    files[clip]='public'+clip
    if (name === 'collision' || (name === 'idle' && height <= 1080)) {
      const light=clip.replace('.mp4','-light.mp4')
      files[light]='public'+light
    }
  }
}
for (let w of [400, 500, 700])
  files['/' + w + '.woff2'] =
    'node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-' +
    w +
    '-normal.woff2'
http
  .createServer(async (req, res) => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://cdn.dexscreener.com; object-src 'none'; frame-src https://dexscreener.com; frame-ancestors 'none'; base-uri 'none'",
    )
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()',
    )
    res.setHeader('Cache-Control', 'no-store')
    const json = (x) => {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(x))
    }
    try {
      if (req.headers.host !== site.host) throw Error('Invalid host')
      const url = req.url.split('?')[0],
        get = req.method === 'GET'
      if (storageFault) {
        res.statusCode = 503
        return json({ error: 'Storage unavailable. Restart required.' })
      }
      if (get && url === '/healthz') {
        try {
          db?.integrity()
          return json({
            ok: true,
            mode: network ? 'wallet' : isolated ? 'sandbox' : 'markets',
            storage: db ? 'sqlite' : isolated ? 'local' : 'none',
          })
        } catch {
          res.statusCode = 503
          return json({ ok: false })
        }
      }
      if (!get && (!url.startsWith('/api/') || req.method !== 'POST')) {
        res.statusCode = 405
        return json({ error: 'Unsupported method' })
      }
      if (url.startsWith('/api/') && !admit(req, url)) {
        res.statusCode = 429
        res.setHeader('Retry-After', '60')
        return json({ error: 'Too many requests. Retry in one minute.' })
      }
      if (get && url === '/api/market-stream') return await streamBoard(res)
      if (get && url.startsWith('/api/tape/')) {
        const [, , , mint, pair] = url.split('/')
        return await stream(mint, pair, res)
      }
      if (url.startsWith('/api/')) {
        if (
          !get &&
          (req.method !== 'POST' ||
            req.headers.origin !== base ||
            req.headers['content-type'] !== 'application/json')
        )
          throw Error('Invalid origin')
        if (!get && Number(req.headers['content-length']) > 1600000)
          throw Error('Request too large')
        let buf = ''
        req.setEncoding('utf8')
        for await (let part of req) {
          buf += part
          if (buf.length > 1600000) throw Error('Request too large')
        }
        const work = () => api(url, buf ? JSON.parse(buf) : {}, get)
        const [, , op, mint] = url.split('/')
        if (mint && backgroundChecks.has(mint)) await backgroundChecks.get(mint).catch(() => {})
        return json(
          await (mint && ['action', 'sync', 'prepare', 'receipt'].includes(op)
            ? exclusive(mint, work)
            : work()),
        )
      }
      const path = /^\/media\/[a-f0-9]{64}\.(png|jpeg|webp)$/.test(url)
        ? 'data/' + url.slice(7)
        : Object.hasOwn(files, url)
          ? files[url]
          : null
      if (!path || !fs.existsSync(path)) {
        res.writeHead(404)
        return res.end()
      }
      const ext = path.split('.').pop()
      res.setHeader(
        'Content-Type',
        {
          html: 'text/html; charset=utf-8',
          css: 'text/css',
          txt: 'text/plain; charset=utf-8',
          js: 'text/javascript',
          woff2: 'font/woff2',
          mp4: 'video/mp4',
        }[ext] || 'image/' + ext,
      )
      if (ext === 'mp4') {
        const size = fs.statSync(path).size
        res.setHeader('Accept-Ranges', 'bytes')
        res.setHeader('Cache-Control', 'public, max-age=3600')
        const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '')
        if (range) {
          const start = Number(range[1])
          const end = Math.min(size - 1, range[2] ? Number(range[2]) : size - 1)
          if (start > end) {
            res.writeHead(416, { 'Content-Range': 'bytes */' + size })
            return res.end()
          }
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${size}`,
            'Content-Length': end - start + 1,
          })
          return fs.createReadStream(path, { start, end }).pipe(res)
        }
        res.setHeader('Content-Length', size)
      }
      fs.createReadStream(path).pipe(res)
    } catch (e) {
      res.statusCode = 400
      json({
        error: redact(e.message).slice(0, 600),
      })
    }
  })
  .setTimeout(45000)
  .listen(port, '127.0.0.1', () =>
    console.log('BUDGET', base, network ? 'wallet' : isolated ? 'sandbox' : 'markets'),
  )
