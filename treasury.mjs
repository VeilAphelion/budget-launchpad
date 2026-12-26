import {
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import { withFees } from './fee-instructions.mjs'
import { TIP, verifyFees } from './fee-policy.js'
import { existsSync, readFileSync } from 'node:fs'
import { num, pk, demo } from './engine.mjs'
import { assertNetwork } from './authority.mjs'

// Public derivation parameters. Only the base wallet can authorize SOL transfers.
const local = new URL('./ops/treasury.local.json', import.meta.url)
const configured =
  process.env.TREASURY_OWNER ||
  (existsSync(local) ? JSON.parse(readFileSync(local)).owner : null)
const isolated = !configured && Boolean(process.env.NODE_TEST_CONTEXT)
export const owner = isolated ? demo('treasury-fixture') : configured
export const seed = 'budget:platform:sol:v1'
export const platform = isolated
  ? 'HoMQGgpYBp8bvL1cwoXNte7qhyGvxrhEqWrwR4c7wPcw'
  : '6gE4HrFAHEejUDz7Acdz8ztJ6e5rrZZrVZR3PCzRRh6'
const system = SystemProgram.programId

export async function treasuryStatus(rpc) {
  if (!owner) throw Error('Set TREASURY_OWNER to the public owner address')
  await assertNetwork(rpc)
  const derived = await PublicKey.createWithSeed(pk(owner), seed, system)
  if (String(derived) !== platform) throw Error('Treasury does not match owner')
  const [account, minimum] = await Promise.all([
    rpc.getAccountInfo(derived, 'finalized'),
    rpc.getMinimumBalanceForRentExemption(0),
  ])
  if (
    account &&
    (account.executable || account.data.length || !account.owner.equals(system))
  )
    throw Error('Expected a SOL account')
  return { owner, platform, seed, balance: account?.lamports ?? 0, minimum }
}

export function payouts(rows) {
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 8)
    throw Error('Enter 1 to 8 recipients.')
  const seen = new Set([platform, String(system)])
  return rows.map(({ address, sol }) => {
    const lamports = num(sol, 9)
    if (
      !lamports ||
      typeof address !== 'string' ||
      String(pk(address)) !== address ||
      seen.has(address)
    )
      throw Error('Check the addresses and amounts, and remove any duplicates.')
    seen.add(address)
    return { address, lamports }
  })
}
export function treasuryTransfer(rows, blockhash, base = owner) {
  if (base !== owner) throw Error('Wrong signer')
  const tx = new Transaction({
    feePayer: pk(owner),
    recentBlockhash: blockhash,
  })
  for (const { address, lamports } of payouts(rows)) {
    tx.add(
      SystemProgram.transfer({
        fromPubkey: pk(platform),
        basePubkey: pk(owner),
        seed,
        programId: system,
        toPubkey: pk(address),
        lamports,
      }),
    )
  }
  return tx
}

export async function preview(rpc, rows) {
  const list = payouts(rows)
  const state = await treasuryStatus(rpc)
  const total = list.reduce((n, x) => n + x.lamports, 0)
  const left = state.balance - total
  if (!Number.isSafeInteger(total) || left < state.minimum)
    throw Error(
      'The transfer would leave less than the required treasury reserve.',
    )
  const recipients = await rpc.getMultipleAccountsInfo(
    list.map((x) => pk(x.address)),
    'finalized',
  )
  recipients.forEach((a, i) => {
    if (
      a
        ? a.executable || !a.owner.equals(system) || a.data.length
        : list[i].lamports < state.minimum ||
          !PublicKey.isOnCurve(pk(list[i].address).toBytes())
    )
      throw Error(
        'Enter a SOL wallet address. For a new address, check the minimum transfer amount.',
      )
  })
  const block = await rpc.getLatestBlockhash('finalized')
  const tx = new VersionedTransaction(
    new TransactionMessage({
      payerKey: pk(owner),
      recentBlockhash: block.blockhash,
      instructions: withFees(
        treasuryTransfer(rows, block.blockhash).instructions,
        pk(owner),
      ),
    }).compileToV0Message(),
  )
  const destination = verifyFees(tx.message)
  const bytes = tx.serialize()
  if (bytes.length > 1232)
    throw Error('Split these payouts into smaller batches.')
  const fee = (await rpc.getFeeForMessage(tx.message, 'finalized')).value
  if (!Number.isSafeInteger(fee) || fee <= 0)
    throw Error('Could not verify the network fee.')
  const { value } = await rpc.simulateTransaction(tx)
  if (value.err)
    throw Error(
      'Simulation failed. Check that the owner has enough SOL for the network fee.',
    )
  return {
    ...state,
    ...block,
    fee,
    total,
    left,
    list,
    destination,
    tip: TIP,
    raw: Buffer.from(bytes).toString('base64'),
  }
}
