// Read-only. Save the first launch before checking its eligibility, so a
// failed check cannot silently promote a later token to the platform mint.
import {
  mkdirSync,
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync,
} from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { assertNetwork, canonicalAddress } from '../authority.mjs'
import { nextMint } from '../next-mint.mjs'
import { checkBudgetMint } from '../budget-mint.mjs'
import { readConnection } from '../rpc.mjs'

const file = 'data/budget-discovery.json'
const rpc = readConnection()
const wallet =
  process.argv.slice(2).find((s) => !s.startsWith('--')) ||
  process.env.BUDGET_DEV_WALLET
if (!wallet)
  throw Error('Provide the public dev wallet before launching the token')
canonicalAddress(wallet)
if (process.env.BUDGET_DEV_WALLET && process.env.BUDGET_DEV_WALLET !== wallet)
  throw Error('Wallet differs from configured BUDGET_DEV_WALLET')
await assertNetwork(rpc)
mkdirSync('data', { recursive: true })
if (!existsSync(file)) {
  const start = await rpc.getSlot('processed')
  writeFileSync(file, JSON.stringify({ wallet, start, through: start }), {
    flag: 'wx',
    mode: 0o600,
  })
}
const state = JSON.parse(readFileSync(file))
if (state.wallet !== wallet)
  throw Error('A different dev wallet is already being tracked')
console.log(
  'Tracking the first signed Pump launch by',
  wallet,
  'after slot',
  state.start,
)
while (!state.first) {
  const result = await nextMint(rpc, wallet, state.through)
  if (result.through > state.through) {
    Object.assign(state, result)
    const temp = file + '.' + process.pid
    writeFileSync(temp, JSON.stringify(state), { mode: 0o600 })
    renameSync(temp, file)
  }
  if (state.first || process.argv.includes('--once')) break
  await wait(12000)
}
if (state.first) {
  console.log(JSON.stringify(state.first))
  await checkBudgetMint(rpc, state.first.mint)
  console.log(
    'Candidate recorded. Fee routing must pass on-chain verification before activation.',
  )
}
