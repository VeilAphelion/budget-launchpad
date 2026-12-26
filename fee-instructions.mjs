import { randomInt } from 'node:crypto'
import { PublicKey, ComputeBudgetProgram, SystemProgram } from '@solana/web3.js'
import { TIP, PRICE, UNITS, tipAccounts } from './fee-policy.js'

export function withFees(
  ix,
  payer,
  destination = tipAccounts[randomInt(tipAccounts.length)],
) {
  if (!tipAccounts.includes(destination))
    throw Error('Invalid Jito destination')
  return [
    ...ix,
    ComputeBudgetProgram.setComputeUnitLimit({ units: UNITS }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: PRICE }),
    SystemProgram.transfer({
      fromPubkey: new PublicKey(payer),
      toPubkey: new PublicKey(destination),
      lamports: TIP,
    }),
  ]
}
