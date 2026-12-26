import { configuredRPC } from './rpc.mjs'
// Build and simulate a participant's exit using only finalized public accounts.
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { pk } from './engine.mjs'
import { assertNetwork, mainnet } from './authority.mjs'
import { programIdentity, unsigned, conn } from './chain.mjs'
import { campaignIx, readPlan } from './deployment.mjs'
export async function recover(program, mint, actor, action = 'refund') {
  if (!['refund', 'unstake', 'claim'].includes(action))
    throw Error('Choose refund, unstake or claim')
  const c = { program: String(pk(program)) },
    f = { mint: String(pk(mint)), deployment: {} }
  actor = String(pk(actor))
  const identity = await programIdentity(program)
  if (!identity.verified) throw Error('Program differs from local budget.so')
  const observed = await readPlan(c, f, actor)
  if (!observed?.seat) throw Error('Participant seat not found')
  const tx = await unsigned(
    await campaignIx(c, f, actor, action),
    actor,
    [],
    action,
  )
  return {
    ...tx,
    identity,
    actor,
    mint,
    program,
    launch: observed.address,
    seat: observed.seat,
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  if (!configuredRPC || !process.env.PROGRAM_ID || process.argv.length < 4)
    throw Error(
      'Set the Solana RPC and PROGRAM_ID, then node refund.mjs MINT PARTICIPANT [refund|unstake|claim]',
    )
  await assertNetwork(conn, process.env.SOLANA_GENESIS || mainnet)
  console.log(
    JSON.stringify(
      await recover(process.env.PROGRAM_ID, ...process.argv.slice(2)),
      null,
      2,
    ),
  )
}
