import { holderWorkDue, holderRound, buildSnapshot } from './cto.mjs'
import { awaitingTarget } from './compatibility.mjs'
// Local-only adapter. Uses deterministic test identities and an isolated LiteSVM, never a send RPC.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { readFileSync, appendFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import {
  Keypair,
  VersionedTransaction,
  AddressLookupTableAccount,
  SYSVAR_SLOT_HASHES_PUBKEY,
} from '@solana/web3.js'
import {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token'
import { PUMP_SDK, GLOBAL_PDA } from '@pump-fun/pump-sdk'
import { hash, pk, demo, encode } from './engine.mjs'
import { conn, plan, inspect, prepareLaunch, unsigned } from './chain.mjs'
import { deliverRound } from './delivery.mjs'
import { readPlan, campaignIx, locations } from './deployment.mjs'
import { record, now } from './sandbox.mjs'
import { cycle } from './keeper.mjs'
const key = (s) => Keypair.fromSeed(Buffer.from(hash('local-only:' + s), 'hex'))
const actors = [
  'owner',
  'oracle',
  'worker',
  'v1',
  'v2',
  'v3',
  'community',
  'platform',
  'delivery',
]
const run = process.env.TEST_RUN || ''
if (run && !/^[a-zA-Z0-9_-]{1,40}$/.test(run)) throw Error('Invalid test run')
export const qaPrefix = process.env.TEST_DB === 'yes' && process.env.MODE !== 'wallet'
  ? 'qa-' + hash(readFileSync('budget.so')).slice(0,12) + (run ? '-' + run : '')
  : ''
export const holderFolder = 'data/cto-local' + (run && qaPrefix ? '-' + qaPrefix : '')
const file = 'data/' + (qaPrefix ? qaPrefix + '-' : '') + 'bank.jsonl'
let started,
  lines,
  child,
  slot,
  lock = Promise.resolve()
async function call(op, values = {}) {
  child.stdin.write(JSON.stringify({ op, ...values }) + '\n')
  const line = await lines.next()
  if (line.done) throw Error('Local VM stopped')
  const r = JSON.parse(line.value)
  if (r?.exception) throw Error(r.exception)
  return r
}
async function many(keys) {
  return (await call('get', { keys: keys.map(String) })).map(
    (a) =>
      a && {
        lamports: a[0],
        owner: pk(a[1]),
        data: Buffer.from(a[2], 'base64'),
        executable: a[3],
      },
  )
}
const get = async (k) => (await many([k]))[0]
async function replay(entry) {
  const result = await call('send', entry)
  if (result.error) throw Error(result.error)
  slot = entry.slot
  await call('advance', { slot, lab: true })
}
async function start(c) {
  if (c.network) throw Error('Sandbox only')
  const snap = JSON.parse(readFileSync('bank/snapshot.json'))
  const python =
    process.env.VM_PYTHON ||
    resolve(dirname(process.execPath), '../../python/python.exe')
  child = spawn(python, ['-u', 'vm.py'], {
    windowsHide: true,
    cwd: resolve('bank'),
    env: {
      ...process.env,
      PYTHONPATH:
        process.env.VM_PACKAGES ||
        resolve('.tools/vm-py'),
    },
  })
  child.on('error', (e) => console.error(e.message))
  child.stderr.on('data', (b) => console.error(b.toString()))
  lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const fund = Object.fromEntries(actors.map((s) => [demo(s), 1000e9]))
  await call('init', {
    lab: true,
    slot: snap.slot,
    rate: snap.rate,
    binary: 'budget.so',
    program: c.program,
    fund,
  })
  await call('load', { accounts: snap.accounts })
  const global = PUMP_SDK.decodeGlobal(await get(GLOBAL_PDA))
  const accounts = Object.fromEntries(
    [
      ...global.feeRecipients,
      ...global.buybackFeeRecipients,
      global.feeRecipient,
    ]
      .filter((k) => !k.equals(pk('11111111111111111111111111111111')))
      .map((k) => [k, [1e9, '11111111111111111111111111111111', '']]),
  )
  const budget = pk(c.budgetMint),
    mint = Buffer.alloc(82)
  mint[44] = 6
  mint[45] = 1
  mint.writeBigUInt64LE(30000000000000n, 36)
  accounts[budget] = [1e8, String(TOKEN_PROGRAM_ID), mint.toString('base64')]
  for (const k of c.voters) {
    const data = Buffer.alloc(165)
    budget.toBuffer().copy(data)
    pk(k).toBuffer().copy(data, 32)
    data.writeBigUInt64LE(10000000000000n, 64)
    data[108] = 1
    accounts[getAssociatedTokenAddressSync(budget, pk(k))] = [
      1e8,
      String(TOKEN_PROGRAM_ID),
      data.toString('base64'),
    ]
  }
  await call('load', { accounts })
  slot = Number((await get(SYSVAR_SLOT_HASHES_PUBKEY)).data.readBigUInt64LE(8))
  if (existsSync(file))
    for (const l of readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
      await call('hash')
      await replay(JSON.parse(l))
    }
  Object.assign(conn, {
    lab: true,
    getAccountInfo: get,
    getMultipleAccountsInfo: many,
    getSlot: async () => slot,
    getBlockTime: async () => now(),
    getMinimumBalanceForRentExemption: (n) => (n + 128) * snap.rate,
    getLatestBlockhash: async () => ({ blockhash: await call('hash') }),
    getMultipleAccountsInfoAndContext: async (keys) => ({
      value: await many(keys),
      context: { slot },
    }),
    getAddressLookupTable: async (key) => ({
      value: new AddressLookupTableAccount({
        key,
        state: AddressLookupTableAccount.deserialize((await get(key)).data),
      }),
    }),
    simulateTransaction: async (tx) => {
      const result = await call('simulate', {
        tx: Buffer.from(tx.serialize()).toString('base64'),
      })
      if (result.error && process.env.LOG_FAILURE) console.error(result.logs)
      return { value: { err: result.error, logs: result.logs } }
    },
  })
}
async function perform(c, p, b) {
  await (started ??= start(c))
  await call('clock', { time: now() })
  const action = b.action,
    actor = b.actor || c.owner
  const signer = actors.map(key).find((k) => String(k.publicKey) === actor)
  if (!signer) throw Error('Select a signer')
  const submit = async (packet, payer = signer) => {
    const tx = VersionedTransaction.deserialize(
      Buffer.from(packet.raw, 'base64'),
    )
    tx.sign([
      payer,
      ...(packet.stage === 'ctoCommit' ? [key('cto-a'), key('cto-b')] : []),
      ...(packet.mintSigner || packet.launch ? [key(p.labId)] : []),
    ])
    const entry = {
      tx: Buffer.from(tx.serialize()).toString('base64'),
      time: now(),
      slot: Math.max(
        slot + 1,
        JSON.parse(readFileSync('bank/snapshot.json')).slot + 2,
      ),
    }
    await replay(entry)
    appendFileSync(file, JSON.stringify(entry) + '\n')
    record(p, packet.stage, {
      actor: String(payer.publicKey),
      slot,
      bytes: packet.size,
    })
    if (packet.alt) p.alt = packet.alt
    if (packet.launch) {
      p.receipt = hash(tx.message.serialize())
      p.launchSignature = 'Local v0 ' + p.receipt
    }
  }
  if (action === 'autoBuyback') {
    if (
      actor !== demo('delivery') ||
      !p.deployment?.buyback ||
      !p.campaign?.launched
    )
      throw Error('Expected a local buyback campaign')
    await cycle(p, c, actor, c.oracle, async (packet, who, operation) => {
      if (
        !['price', 'observe', 'run', 'distribute', 'repurchase'].includes(
          operation,
        ) ||
        ![actor, demo('oracle')].includes(who)
      )
        throw Error('Unexpected local keeper action')
      await submit(packet, who === actor ? signer : key('oracle'))
    })
  } else if (action === 'autoHolders') {
    if (actor !== demo('delivery')) throw Error('Local payer required')
    const { view } = await inspect(p.mint, c)
    if (!view.full || !encode(p.policy).equals(encode(view.state)))
      throw Error('Unverified vault')
    const dueNow = holderWorkDue(view.cto, now())
    if (!dueNow && !awaitingTarget(view.state, now()) && view.balance > view.state.reserved + view.state.burn) {
      await submit(
        await unsigned(await plan(c, p, actor, 'run'), actor, [], 'run'),
      )
    } else if (!dueNow && view.pending) {
      await submit(
        await unsigned(
          await plan(c, p, actor, 'distribute'),
          actor,
          [],
          'distribute',
        ),
      )
    } else if (dueNow) {
      await holderRound({
        now: now(),
        program: c.program,
        p,
        payer: actor,
        reserve: view.cto,
        attestors: [demo('cto-a'), demo('cto-b')],
        folder: holderFolder,
        scan: async () => {
          const rows = await call('holders', {
            token: String(TOKEN_2022_PROGRAM_ID),
            mint: p.mint,
          })
          return buildSnapshot(
            p.mint,
            p.owner,
            slot,
            rows.map(([k, a]) => ({
              pubkey: pk(k),
              account: {
                owner: pk(a[1]),
                data: Buffer.from(a[2], 'base64'),
                executable: a[3],
              },
            })),
          )
        },
        submit: async (ix, role) =>
          submit(await unsigned([ix], actor, [], role)),
      })
    }
  } else if (action === 'autoDelivery') {
    if (actor !== demo('delivery')) throw Error('Local delivery payer required')
    await deliverRound(
      c,
      p,
      actor,
      (packet) => submit(packet),
      now(),
      async () => {
        const keys = actors.map((name) => locations(c, p.mint, demo(name)).seat)
        const accounts = await many(keys)
        return keys.map((pubkey, i) => ({ pubkey, account: accounts[i] }))
      },
    )
  } else if (action === 'launch') {
    for (let i = 0; i < 5; i++) {
      const tx = await prepareLaunch(c, p, actor)
      await submit(tx)
      if (tx.launch || tx.mintSigner) break
    }
  } else if (action !== 'sync') {
    const ix = b.campaign
      ? await campaignIx(c, p, actor, action, b.value)
      : await plan(c, p, actor, action, b.value)
    await submit(await unsigned(ix, actor, [], action))
  }
  const campaign = p.deployment ? await readPlan(c, p, actor) : null
  p.campaign = campaign
  if (p.deployment ? campaign?.launched : p.receipt) {
    const { view } = await inspect(p.mint, c)
    const addresses = actors.map(demo)
    const accounts = await many(
      addresses.map((k) =>
        getAssociatedTokenAddressSync(
          pk(p.mint),
          pk(k),
          false,
          TOKEN_2022_PROGRAM_ID,
        ),
      ),
    )
    p.vmBalances = Object.fromEntries(
      addresses.map((k, i) => [
        k,
        accounts[i] ? Number(accounts[i].data.readBigUInt64LE(64)) / 1e6 : 0,
      ]),
    )
    view.atomic = !!p.receipt && (!p.deployment || campaign.match)
    view.ruleMatch = view.full && encode(p.policy).equals(encode(view.state))
    Object.assign(p, {
      chain: { ...view, campaign },
      mc: view.mc,
      route: view.route,
      state: view.state,
      balance: view.balance,
      liquidity: view.liquidity,
    })
    if (view.mc) p.points = [...p.points.slice(-99), view.mc]
  }
  return p
}
export function lab(c, p, b) {
  const next = lock.then(() => perform(c, p, b))
  lock = next.catch(() => {})
  return next
}
