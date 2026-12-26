// Read-only funding check. Never save a signed transaction or broadcast an instruction.
import { readFileSync } from 'node:fs'
import {
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import { canonicalAddress } from '../authority.mjs'
import { conn, inspect } from '../chain.mjs'
import { verifiedFirstMint } from './budget-binding.mjs'
import { firstBatch } from './first-batch.mjs'
import { releaseIssues } from '../release-config.mjs'

const env = process.env
const code = readFileSync(process.argv[2] || 'budget.so')
const issues = releaseIssues(env, code)
if (
  !env.BUDGET_MINT ||
  !env.BUDGET_DEV_WALLET ||
  env.UPGRADE_AUTHORITY !== env.BUDGET_DEV_WALLET
)
  issues.push(
    'Pin the first mint and the dedicated issuer as initial upgrade authority',
  )
if (issues.length) throw Error(issues.join('\n'))
const first = await verifiedFirstMint(env, conn)
const creator = new PublicKey(first.owner)
const mint = new PublicKey(first.mint)
const program = new PublicKey(canonicalAddress(env.PROGRAM_ID))
const market = await inspect(first.mint, { program: env.PROGRAM_ID })
const { blockhash } = await conn.getLatestBlockhash('finalized')
const message = (instructions) =>
  new TransactionMessage({
    payerKey: creator,
    recentBlockhash: blockhash,
    instructions,
  }).compileToV0Message()
const fee = (await conn.getFeeForMessage(message([]), 'finalized')).value
const batch = await firstBatch(conn, market, {
  creator,
  program,
  mint,
  code,
  digest: env.RELEASE_SHA256,
  fee,
})
const report = {
  readOnly: true,
  unit: 'lamports',
  mint,
  program,
  digest: batch.digest,
  accrued: batch.accrued,
  required: batch.cost.estimate,
  cost: batch.cost,
  missing: batch.missing,
  buffer: batch.buffer,
  simulated: false,
}
if (batch.fund) {
  const tx = new VersionedTransaction(message(batch.fund))
  if (tx.serialize().length > 1232) throw Error('Funding transaction too large')
  const { value } = await conn.simulateTransaction(tx, {
    commitment: 'finalized',
    sigVerify: false,
    minContextSlot: market.view.slot,
    accounts: {
      encoding: 'base64',
      addresses: [String(creator), String(batch.buffer)],
    },
  })
  if (
    value.err ||
    !value.accounts?.[0] ||
    value.accounts[1]?.lamports !== batch.cost.temporaryBuffer
  )
    throw Error('Funding simulation failed. Recheck fees and account state.')
  report.simulated = true
  report.remainingWallet = value.accounts[0].lamports
}
console.log(JSON.stringify(report, null, 2))
if (!report.simulated) process.exitCode = 2
