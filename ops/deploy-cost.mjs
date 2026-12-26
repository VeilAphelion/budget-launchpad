// Read-only loader-v3 estimate. No keypair, signing or submission is needed.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { SystemProgram, Transaction, PublicKey } from '@solana/web3.js'
import { readConnection } from '../rpc.mjs'
import { mainnet, assertNetwork } from '../authority.mjs'
import { hash } from '../engine.mjs'
import { platform } from '../treasury.mjs'
import { TIP, PRIORITY } from '../fee-policy.js'

export const ceiling = 50_000_000
// A v0 loader write must fit the fee instructions and the 1232 byte wire limit.
export const writeSize = 1232 - 355

export function estimateDeployment(bytes, rent, perSignature) {
  // Seed-derived buffer, one payer, plus the program signer at deployment.
  const writes = Math.ceil(bytes / writeSize)
  const transactions = writes + 2
  const signatures = transactions + 1
  const program = rent[36]
  const data = rent[bytes + 45]
  const buffer = rent[bytes + 37]
  for (const value of [bytes, program, data, buffer, perSignature])
    if (!Number.isSafeInteger(value) || value <= 0)
      throw Error('Invalid cost input')
  const reserve = program + data
  const tips = TIP * transactions
  const priority = PRIORITY * transactions
  const fees = perSignature * signatures + tips + priority
  const estimate = reserve + fees
  if (!Number.isSafeInteger(estimate))
    throw Error('Deployment amount out of range')
  if (buffer > reserve) throw Error('Unexpected buffer reserve')
  return {
    program,
    data,
    reserve,
    temporaryBuffer: buffer,
    writes,
    signatures,
    perSignature,
    transactions,
    tips,
    priority,
    fees,
    estimate,
    ceiling,
    overBy: Math.max(0, estimate - ceiling),
    reserveExceedsCeiling: reserve > ceiling,
  }
}

export function launchBudget(deployment, rent, balance) {
  for (const value of [rent[0], rent[16], rent[728], deployment.estimate])
    if (!Number.isSafeInteger(value) || value <= 0)
      throw Error('Invalid account cost')
  if (!Number.isSafeInteger(balance) || balance < 0)
    throw Error('Invalid balance')
  const platformTopUp = Math.max(0, rent[0] - balance)
  const subtotal = deployment.estimate + platformTopUp + rent[16] + rent[728]
  if (!Number.isSafeInteger(subtotal)) throw Error('Launch amount out of range')
  return {
    platformTopUp,
    firstCollectionReserve: rent[16],
    perMintLedger: rent[728],
    subtotal,
    ceiling,
    shortfall: Math.max(0, subtotal - ceiling),
  }
}

async function report(binary) {
  const bytes = readFileSync(binary ?? new URL('../budget.so', import.meta.url))
  const rpc = readConnection()
  await assertNetwork(rpc, mainnet)
  // No private configuration or owner identity required for the fee probe.
  const payer = new PublicKey(platform)
  const balance = await rpc.getBalance(payer, 'finalized')
  const { blockhash } = await rpc.getLatestBlockhash('finalized')
  const message = new Transaction({
    feePayer: payer,
    recentBlockhash: blockhash,
  })
    .add(
      SystemProgram.transfer({
        fromPubkey: payer,
        toPubkey: SystemProgram.programId,
        lamports: 0,
      }),
    )
    .compileMessage()
  const quote = await rpc.getFeeForMessage(message, 'finalized')
  const rent = {}
  for (const size of [
    0,
    36,
    bytes.length + 45,
    bytes.length + 37,
    16,
    728,
    1056,
    192,
    208,
  ])
    rent[size] = await rpc.getMinimumBalanceForRentExemption(size, 'finalized')
  const deployment = estimateDeployment(bytes.length, rent, quote.value)
  const rate = (rent[36] - rent[0]) / 36
  const linear =
    Number.isSafeInteger(rate) &&
    rate > 0 &&
    Object.entries(rent).every(
      ([size, cost]) => rent[0] + Number(size) * rate === cost,
    )
  return {
    readOnly: true,
    unit: 'lamports',
    slot: quote.context.slot,
    sha256: hash(bytes),
    bytes: bytes.length,
    deployment,
    maxProgramBytesBeforeFees: linear
      ? Math.max(0, Math.floor((ceiling - rent[36] - rent[0]) / rate) - 45)
      : null,
    launch: launchBudget(deployment, rent, balance),
    optional: {
      launchPlan: rent[1056],
      participant: rent[192],
      holderReserve: rent[208],
    },
    assumptions:
      'Exact-size loader-v3 allocation with one tip and priority fee per transaction. The initial buffer funds the final account. Reprice after rebuilding. Excludes retries, token issuance, infrastructure and operations.',
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const args = process.argv.slice(2)
  const paths = args.filter((arg) => arg !== '--strict')
  if (paths.length > 1 || paths.some((path) => !path.endsWith('.so')))
    throw Error('Usage: node ops/deploy-cost.mjs [program.so] [--strict]')
  const result = await report(paths[0])
  console.log(JSON.stringify(result, null, 2))
  if (args.includes('--strict') && result.launch.shortfall) process.exitCode = 2
}
