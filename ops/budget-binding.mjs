import { readFileSync } from 'node:fs'
import { checkBudgetMint } from '../budget-mint.mjs'
import { assertNetwork, canonicalAddress } from '../authority.mjs'
import { checkIdentity } from '../release-config.mjs'
import { createdBy } from '../next-mint.mjs'
import { SHARED_RETAIN } from '../compatibility.mjs'

export async function verifiedFirstMint(
  env,
  rpc,
  load = () => JSON.parse(readFileSync('data/budget-discovery.json')),
) {
  const owner = canonicalAddress(env.BUDGET_DEV_WALLET)
  await assertNetwork(rpc)
  const { wallet, start, first } = load()
  if (
    wallet !== owner ||
    !first ||
    first.owner !== owner ||
    !Number.isSafeInteger(start) ||
    !(first.slot > start)
  )
    throw Error(
      'Waiting for the first signed Pump launch from the configured dev wallet',
    )
  if (env.BUDGET_MINT && env.BUDGET_MINT !== first.mint)
    throw Error('Discovered mint differs from BUDGET_MINT')
  const tx = await rpc.getParsedTransaction(first.signature, {
    maxSupportedTransactionVersion: 0,
    commitment: 'finalized',
  })
  if (
    tx?.slot !== first.slot ||
    tx.transaction.signatures[0] !== first.signature ||
    !createdBy(tx, owner).some((coin) => coin.mint === first.mint)
  )
    throw Error('Could not verify the signed creation transaction')
  await checkBudgetMint(rpc, first.mint)
  return first
}

export async function bindBudgetMint(env, rpc, inspect, load) {
  if (!env.BUDGET_DEV_WALLET) return env.BUDGET_MINT
  const first = await verifiedFirstMint(env, rpc, load)
  const { view } = await inspect(first.mint, { program: env.PROGRAM_ID })
  if (
    !view.full ||
    !view.revoked ||
    view.state?.terms !== SHARED_RETAIN ||
    view.state.owner !== first.owner ||
    view.state.platform !== env.PLATFORM ||
    view.state.platformBps !== Number(env.PLATFORM_BPS ?? 500) ||
    !checkIdentity(view.identity, env)
  )
    throw Error(
      'BUDGET needs a verified permanent 100% treasury reserve with no payouts',
    )
  return first.mint
}
