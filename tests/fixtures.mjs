import { readRPC } from '../rpc.mjs'
import * as P from '@pump-fun/pump-sdk'
import { PublicKey } from '@solana/web3.js'
import fs from 'node:fs'
const rpc = async (addresses) => {
  const res = await readRPC({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getMultipleAccounts',
      params: [addresses, { encoding: 'base64', commitment: 'finalized' }],
    }),
  })
  let { result, error } = await res.json()
  if (error) throw Error(JSON.stringify(error))
  console.log(
    result.context.slot,
    result.value.map((a) => a?.space),
  )
  return result.value
}
const programs = [
  P.PUMP_PROGRAM_ID,
  P.PUMP_FEE_PROGRAM_ID,
  P.PUMP_AMM_PROGRAM_ID,
]
const global = [
  P.GLOBAL_PDA,
  P.FEE_PROGRAM_GLOBAL_PDA,
  P.AMM_GLOBAL_PDA,
  P.PUMP_FEE_CONFIG_PDA,
  P.QUOTE_CONTROL_PDA,
  P.getGlobalParamsPda(),
  P.getSolVaultPda(),
]
const info = await rpc([...programs, ...global])
const code = await rpc(
  info
    .slice(0, 3)
    .map((a) => new PublicKey(Buffer.from(a.data[0], 'base64').subarray(4))),
)
const data = { programs: {}, accounts: {} }
programs.forEach(
  (k, i) =>
    (data.programs[k] = Buffer.from(code[i].data[0], 'base64')
      .subarray(45)
      .toString('base64')),
)
global.forEach((k, i) => {
  if (info[i + 3]) data.accounts[k] = info[i + 3]
})
fs.writeFileSync('data/rpc.json', JSON.stringify(data))
