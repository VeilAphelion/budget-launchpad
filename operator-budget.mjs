import { TIP, PRIORITY } from './fee-policy.js'
import { readRPC } from './rpc.mjs'

export const dailyMax = 150_000_000
export function dailyBudget(env) {
  const n = Number(env.KEEPER_DAILY_LAMPORTS ?? dailyMax)
  if (!Number.isSafeInteger(n) || n < 1 || n > dailyMax)
    throw Error('KEEPER_DAILY_LAMPORTS must be between 1 and 150000000')
  return n
}

// Measure the unsigned message before asking any provider to sign.
// Reserve at least the network fee and tip even if the payer receives a refund.
export async function payerCost(raw, request = readRPC) {
  const response = await request({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'simulateTransaction',
      params: [
        raw,
        { encoding: 'base64', sigVerify: false, commitment: 'finalized' },
      ],
    }),
  })
  const reply = await response.json()
  const x = reply.result?.value
  const before = x?.preBalances?.[0],
    after = x?.postBalances?.[0]
  if (
    reply.error ||
    x?.err !== null ||
    ![before, after, x?.fee].every((v) => Number.isSafeInteger(v) && v >= 0) ||
    x.fee < PRIORITY ||
    !Number.isSafeInteger(x.fee + TIP)
  )
    throw Error('Cannot confirm simulated operator cost')
  return Math.max(before - after, x.fee + TIP)
}
