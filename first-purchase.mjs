import * as Pump from '@pump-fun/pump-sdk'
import { NATIVE_MINT } from '@solana/spl-token'
import BN from 'bn.js'
import fs from 'node:fs'
import { num, pk } from './engine.mjs'

// One immutable floor must work for the whole possible range of deposits.
// Quote the largest possible order, which gets the lowest average output.
export async function firstPurchase(conn, maximum, dev) {
  const pool = num(maximum || 0, 9),
    personal = num(dev || 0, 9)
  const total = pool + personal
  if (pool > 500e9 || personal > 500e9 || total < 10000)
    throw Error('Check the first purchase amount (minimum 0.00001 SOL).')
  const keys = [Pump.GLOBAL_PDA, Pump.PUMP_FEE_CONFIG_PDA]
  const local = conn
    ? null
    : JSON.parse(fs.readFileSync('bank/snapshot.json')).accounts
  const [g, f] = conn
    ? await conn.getMultipleAccountsInfo(keys, 'finalized')
    : keys.map((k) => {
        const [, owner, data] = local[k]
        return { owner: pk(owner), data: Buffer.from(data, 'base64') }
      })
  if (
    !g?.owner.equals(Pump.PUMP_PROGRAM_ID) ||
    !f?.owner.equals(Pump.PUMP_FEE_PROGRAM_ID) ||
    g.data.length < 1104
  )
    throw Error('Cannot verify Pump prices. Try again.')
  const tax = Number(g.data.readBigUInt64LE(1096))
  if (tax > 100)
    throw Error('The first-block tax exceeds the 1% safety limit. Try later.')
  // The SDK curve quote excludes the extra creation-slot tax. Assume no exemption.
  const amount = new BN(total).muln(10000).divn(10000 + tax)
  const tokens = Pump.getBuyTokenAmountFromSolAmount({
    global: Pump.PUMP_SDK.decodeGlobal(g),
    feeConfig: Pump.PUMP_SDK.decodeFeeConfig(f),
    bondingCurve: null,
    mintSupply: null,
    quoteMint: NATIVE_MINT,
    amount,
  })
  const rate =
    (BigInt(tokens.toString()) * 9700n * 1000n) / (BigInt(total) * 10000n)
  if (rate < 1000n || rate > BigInt(Number.MAX_SAFE_INTEGER) / 1000000n)
    throw Error('Cannot protect this purchase. Try a smaller amount.')
  return { rate: Number(rate), maxTax: tax }
}
