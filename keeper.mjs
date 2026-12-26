import { releaseIssues, checkIdentity } from './release-config.mjs'
import { bindBudgetMint } from './ops/budget-binding.mjs'
import { dailyBudget, payerCost } from './operator-budget.mjs'
import { registry } from './registry.mjs'
import { eligibleLaunch, journal, bounded } from './keeper-state.mjs'
import bs58 from 'bs58'
import { verifyFees, TIP, PRIORITY } from './fee-policy.js'
import { redact } from './rpc.mjs'
import { sendJito } from './jito.mjs'
import { minimum } from './cto-policy.mjs'
import { holderRound, snapshotFromRPC } from './cto.mjs'
import { automaticCTO } from './compatibility.mjs'
import { deliverRound } from './delivery.mjs'
import { assertNetwork, mainnet, verifiedSignature } from './authority.mjs'
import { campaignIx, readPlan } from './deployment.mjs'
// Optional operator process. No wallet secrets or unsigned drafts.
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { VersionedTransaction } from '@solana/web3.js'
import { conn, inspect, plan, unsigned, programIdentity } from './chain.mjs'
import { encode, pk, step } from './engine.mjs'
import { verify } from './sandbox.mjs'
export function buybackSize(g, realSolLamports, clock) {
  if (
    !Number.isSafeInteger(g.buyFund) ||
    g.buyFund < 100_000_000 ||
    !Number.isSafeInteger(g.lastBuyAt) ||
    (g.lastBuyAt && clock < g.lastBuyAt + 60) ||
    !/^\d+$/.test(String(realSolLamports))
  )
    return 0
  return Math.min(
    g.buyFund,
    500_000_000,
    Number(BigInt(realSolLamports) / 200n),
  )
}

export function eligibleBuybacks(list, network, program) {
  return list
    .filter(
      (p) =>
        p.deployment?.buyback &&
        p.launchSignature &&
        p.messageHash &&
        p.author?.signature &&
        p.launchDigests?.includes(p.messageHash) &&
        p.settings?.genesis === network &&
        p.settings?.program === program &&
        p.mint === p.deployment.mint &&
        p.owner === p.deployment.owner &&
        verify(p),
    )
    .map((p) => p.mint)
}
export async function cycle(
  p,
  c,
  operator,
  oracle,
  send,
  clock = Math.floor(Date.now() / 1000),
) {
  if (!verify(p)) throw Error('Invalid record')
  const x = await inspect(p.mint, c, p.quoteMint)
  const { state, view } = x
  const flat = p.mode === 'Static Split'
  if (!view.matched || view.route === 'Migrating') return 'awaiting route'
  if (
    flat
      ? JSON.stringify(view.shares) !== JSON.stringify(p.shares)
      : !view.full || !encode(p.policy).equals(encode(state))
  )
    throw Error('Unmatched policy')
  if (
    c.holders &&
    view.cto?.active &&
    (view.cto.cursor < view.cto.count ||
      view.cto.credited - view.cto.paid >= minimum)
  ) {
    try {
      await holderRound({
        now:
          view.cto.cursor < view.cto.count
            ? clock
            : await conn.getBlockTime(view.slot),
        program: c.program,
        p,
        payer: operator,
        reserve: view.cto,
        attestors: c.witnesses,
        folder: 'data/cto',
        scan: (min, start) => snapshotFromRPC(conn, p, min, start),
        submit: async (ix, action, manifest) => {
          const packet = await unsigned([ix], operator, [], action)
          await send(packet, operator, action, p.mint, manifest)
        },
      })
    } catch (e) {
      c.recordError?.()
      console.error('Holder distribution deferred', p.mint, redact(e.message))
    }
  }
  const issue = async (actor, action) => {
    const ix = ['price', 'repurchase'].includes(action)
      ? await campaignIx(c, p, actor, action)
      : await plan(c, p, actor, action)
    const tx = await unsigned(ix, actor, [], action)
    await send(tx, actor, action, p.mint)
    return action
  }
  const expired =
    automaticCTO(state, p.deployment) && clock >= state.beat + state.timeout
  let canRun = true
  if (p.deployment) {
    const g = await readPlan(c, p)
    if (!g?.match || !g.launched) throw Error('Unmatched campaign')
    const d = p.deployment
    if (
      ((d.buyback &&
        (g.buyFund >= 100_000_000 ||
          (!expired &&
            d.buyback <= 2 &&
            view.balance > state.reserved + state.burn))) ||
        d.vest === 3) &&
      oracle === d.oracle &&
      oracle &&
      clock - g.last >= 35 &&
      view.mc &&
      view.liquidity != null &&
      view.priceTime > g.priceTime
    )
      return issue(oracle, 'price')
    const fresh =
      g.last &&
      g.quote > 0 &&
      clock - g.priceTime <= 90 &&
      clock - g.last <= 90 &&
      g.last - g.since >= d.sustain
    const inactive = d.takeover && clock - state.beat >= d.takeover
    if (
      d.buyback &&
      operator &&
      fresh &&
      buybackSize(g, view.realSolLamports, clock) > 0 &&
      view.liquidity >= d.liquidity &&
      g.sampling >= 10 === (view.route === 'PumpSwap') &&
      (!expired || view.balance <= state.reserved + state.burn)
    )
      return issue(operator, 'repurchase')
    canRun = inactive
      ? g.takeoverVotes.toString(2).split('1').length - 1 >= d.quorum
      : expired || !d.buyback || d.buyback > 2 || fresh
  }
  if (
    !expired &&
    state?.target &&
    oracle === state.oracle &&
    clock - state.last >= 35 &&
    view.mc &&
    view.liquidity != null &&
    view.priceTime > state.priceTime &&
    state.stage < (state.second ? 2 : 1)
  ) {
    return issue(oracle, 'observe')
  }
  if (
    operator &&
    canRun &&
    !flat &&
    view.balance > state.reserved + state.burn
  ) {
    let eligible = false
    try {
      step('run', state, operator, clock, view.balance)
      eligible = true
    } catch {}
    if (eligible) return issue(operator, 'run')
  }
  if (oracle && !operator) return 'oracle standby'
  if (!operator) return 'waiting'
  if (
    x.bc.creatorFee?.gtn(0) ||
    x.poolData?.creatorFees?.gtn(0) ||
    view.pending > 0
  )
    return issue(operator, 'distribute')
  return 'idle'
}
async function main() {
  const e = process.env
  if (e.MODE !== 'wallet' || !e.KEEPER_MINTS || !e.OPERATOR)
    throw Error('Explicit operator and mint allowlist required')
  const network = await assertNetwork(conn, e.SOLANA_GENESIS || mainnet)
  const budgetMint = await bindBudgetMint(e, conn, inspect)
  if (e.KEEPER_SEND === 'enabled') {
    const errors = releaseIssues({ ...e, BUDGET_MINT: budgetMint }, fs.readFileSync('budget.so'), {
      operator: true,
    })
    if (errors.length) throw Error(errors.join(', '))
  }
  const c = {
    program: String(pk(e.PROGRAM_ID)),
    budgetMint,
    delivery: e.KEEPER_DELIVERY === 'enabled',
    holders: e.KEEPER_CTO === 'enabled',
    witnesses: [e.CTO_SNAPSHOT_A, e.CTO_SNAPSHOT_B],
  }
  const scope = e.KEEPER_MINTS.split(',').map((s) => s.trim())
  const all = scope.includes('launches')
  const db = registry('data/wallet.sqlite', null, { readOnly: true })
  const explicit = scope
    .filter((s) => s !== 'buybacks' && s !== 'launches')
    .map((s) => String(pk(s)))
  const allowed = new Set(explicit)
  const operator = String(pk(e.OPERATOR))
  const provider =
    e.SIGNER_MODULE && e.KEEPER_SEND === 'enabled'
      ? await import(pathToFileURL(resolve(e.SIGNER_MODULE)))
      : null
  const txLog = provider
    ? journal(
        'data/operator.sqlite',
        Number(e.KEEPER_DAILY_TX_LIMIT),
        dailyBudget(e),
      )
    : null
  const witnesses =
    c.holders && provider
      ? await Promise.all(
          ['A', 'B'].map(
            (k) => import(pathToFileURL(resolve(e['CTO_MODULE_' + k])).href),
          ),
        )
      : []
  if (
    c.holders &&
    (new Set([operator, ...c.witnesses.map((k) => String(pk(k)))]).size !== 3 ||
      (provider && witnesses[0] === witnesses[1]))
  )
    throw Error('Two independent CTO snapshot providers required')
  const send = async (prepared, actor, action, mint, manifest) => {
    if (!provider) {
      console.log('Dry run', mint, actor, action, prepared.size)
      return
    }
    const { transactionsLeft, remaining } = txLog.usage()
    if (!transactionsLeft || remaining <= TIP + PRIORITY)
      throw Error('Operator budget exhausted')
    const tx = VersionedTransaction.deserialize(
      Buffer.from(prepared.raw, 'base64'),
    )
    if (
      !allowed.has(mint) ||
      ![
        'observe',
        'price',
        'distribute',
        'run',
        'repurchase',
        ...(c.delivery ? ['deliver'] : []),
        ...(c.holders ? ['ctoCommit', 'ctoPay'] : []),
      ].includes(action) ||
      tx.message.header.numRequiredSignatures !==
        (action === 'ctoCommit' ? 3 : 1) ||
      String(tx.message.staticAccountKeys[0]) !== actor
    )
      throw Error('Unapproved keeper request')
    verifyFees(tx.message)
    await assertNetwork(conn, network)
    if (
      ![operator, e.ORACLE].includes(actor) ||
      !Number.isSafeInteger(prepared.lastValidBlockHeight)
    )
      throw Error('Invalid operator or block height')
    const cost = await payerCost(prepared.raw)
    if (cost > remaining) throw Error('Daily SOL budget reached')
    if (action === 'ctoCommit') {
      // Each module must independently reconstruct the finalized slot, reject
      // any mismatch and check the whole message before returning a signature.
      for (const [i, key] of c.witnesses.entries()) {
        if (
          !tx.message.staticAccountKeys
            .slice(1, 3)
            .some((k) => k.equals(pk(key)))
        )
          throw Error('Wrong CTO witness')
        const signature = await witnesses[i].attest(tx.message.serialize(), {
          network,
          program: c.program,
          mint,
          manifest: structuredClone(manifest),
          actor: key,
        })
        tx.addSignature(pk(key), signature)
      }
    }
    const signature = await provider.sign(tx.message.serialize(), {
      actor,
      action,
      mint,
    })
    tx.addSignature(pk(actor), signature)
    for (const [i, sig] of tx.signatures.entries()) {
      if (
        !(await verifiedSignature(
          String(tx.message.staticAccountKeys[i]),
          tx.message.serialize(),
          Buffer.from(sig).toString('base64'),
        ))
      )
        throw Error('Invalid keeper signature')
    }
    const raw = Buffer.from(tx.serialize()).toString('base64')
    if (
      (await conn.getBlockHeight('confirmed')) >= prepared.lastValidBlockHeight
    )
      throw Error('Expired before submission')
    txLog.reserve(
      mint,
      action,
      bs58.encode(tx.signatures[0]),
      prepared.lastValidBlockHeight,
      Date.now(),
      cost,
    )
    const id = await sendJito(raw, network)
    console.log(mint, action, id)
    const deadline = Date.now() + 120000
    while (Date.now() < deadline) {
      const state = await txLog.reconcile(conn, mint)
      if (state === 'finalized') return
      if (state !== 'pending') throw Error('Jito transaction ' + state)
      await new Promise((resolve) => setTimeout(resolve, 2000))
    }
    throw Error('Check pending Jito signature ' + id)
  }
  do {
    let errors = 0,
      pending = 0
    c.recordError = () => errors++
    const list = db.list()
    if (all || scope.includes('buybacks')) {
      allowed.clear()
      for (const m of [
        ...explicit,
        ...(scope.includes('buybacks')
          ? eligibleBuybacks(list, network, c.program)
          : []),
      ])
        allowed.add(m)
    }
    if (all)
      for (const item of list)
        if (await eligibleLaunch(item, network, c.program))
          allowed.add(item.mint)
    await bounded([...allowed], 2, async (mint) => {
      try {
        if (txLog && (await txLog.reconcile(conn, mint)) === 'pending') {
          pending++
          return
        }
        if (provider && !checkIdentity(await programIdentity(c.program), e))
          throw Error('Program identity mismatch')
        const p = list.find((f) => f.mint === mint)
        if (
          p &&
          (p.settings?.genesis !== network || p.settings?.program !== c.program)
        )
          throw Error('Registry environment mismatch')
        if (p && c.delivery && [1, 2].includes(p.deployment?.mode)) {
          try {
            if (!verify(p) || !(await programIdentity(c.program)).verified)
              throw Error('Unverified delivery program or terms')
            const count = await deliverRound(c, p, operator, send)
            if (count)
              console.log(mint, provider ? 'Delivered' : 'Would deliver', count)
          } catch (err) {
            errors++
            console.error('Delivery', mint, redact(err.message))
          }
        }
        if (p) console.log(mint, await cycle(p, c, operator, e.ORACLE, send))
      } catch (err) {
        errors++
        console.error(mint, redact(err.message))
      }
    })
    if (provider) {
      const budget = txLog.usage()
      const exhausted =
        !budget.transactionsLeft || budget.remaining <= TIP + PRIORITY
      const report = {
        checkedAt: Date.now(),
        mintCount: allowed.size,
        errors,
        pending,
        budget,
        exhausted,
      }
      fs.writeFileSync('data/keeper-health.tmp', JSON.stringify(report))
      fs.renameSync('data/keeper-health.tmp', 'data/keeper-health.json')
    }
    if (!provider) break
    await new Promise((done) => setTimeout(done, 12000))
  } while (true)
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  await main()
