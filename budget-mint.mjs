import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from '@solana/spl-token'
import { pk } from './engine.mjs'
// Mirror collateral_mint() and the mode 2 check in src/deployment.rs.
export async function checkBudgetMint(rpc, address) {
  const mint = pk(address)
  if (String(mint) !== address) throw Error('Invalid BUDGET_MINT')
  const a = await rpc.getAccountInfo(mint, 'finalized')
  const d = a?.data
  const modern = a?.owner.equals(TOKEN_2022_PROGRAM_ID)
  if (
    !a ||
    a.executable ||
    (!modern && !a.owner.equals(TOKEN_PROGRAM_ID)) ||
    d.length < 82 ||
    d[44] !== 6 ||
    d[45] !== 1 ||
    d.readUInt32LE(46) !== 0 ||
    !d.readBigUInt64LE(36)
  )
    throw Error(
      'Holders requires an initialized 6-decimal mint with supply and no freeze authority',
    )
  if (d.length !== 82) {
    if (!modern || d.length < 166 || d[165] !== 1)
      throw Error('Invalid BUDGET mint layout')
    let i = 166
    while (i < d.length) {
      if (!d[i] && !d.subarray(i).some(Boolean)) break
      if (i + 4 > d.length || ![18, 19].includes(d.readUInt16LE(i)))
        throw Error('Unsupported BUDGET token extension')
      i += 4 + d.readUInt16LE(i + 2)
      if (i > d.length) throw Error('Truncated BUDGET token extension')
    }
  }
  return {
    mint: address,
    tokenProgram: String(a.owner),
    decimals: 6,
    supplyRaw: String(d.readBigUInt64LE(36)),
  }
}
