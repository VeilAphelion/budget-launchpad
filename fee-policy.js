// Shared by the browser, server, keeper and independent CTO reviewers.
export const TIP = 1_000_000
export const PRIORITY = 100_000
export const UNITS = 1_000_000
export const PRICE = (PRIORITY * 1_000_000) / UNITS
export const feeNotice =
  'Jito tip 0.001 SOL + priority fee 0.0001 SOL per transaction. Solana base fees and rent are separate.'
// Jito mainnet getTipAccounts. Never trust a recipient supplied by a quote.
export const tipAccounts = Object.freeze([
  '96gYZGLnJYVFmbjzopPSU6QiEV5fGqZNyN9nmNhvrZU5',
  '3AVi9Tg9Uo68tJfuvoKvqKNWKkC5wPdSSdeBnizKZ6jT',
  'ADaUMid9yfUytqMBgopwjb2DTLSokTSzL1zt6iGPaS49',
  'ADuUkR4vqLUMWXxW9gh6D6L8pMSawimctcNZ5pGwDcEt',
  'DfXygSm4jCyNCybVYYK6DwvWqjKee8pbDmJGcLWNDXjh',
  'HFqU5x63VTqvQss8hp11i4wVV8bD44PvwucfZ2bU7gRe',
  'DttWaMuVvTiduZRnguLF7jNxTgiMBZ1hyAumKUiL2KRL',
  'Cw8CFyM9FkoMi7K7Crf6HNQqf4uEMzpKw6QNghXLvLkY',
])
const budget = 'ComputeBudget111111111111111111111111111111'
const system = '11111111111111111111111111111111'
export function verifyFees(message) {
  const instructions = message.compiledInstructions,
    keys = message.staticAccountKeys.map(String)
  const [limit, price, tip] = instructions.slice(-3)
  const program = (ix) => keys[ix.programIdIndex]
  const data = (ix) =>
    new DataView(ix.data.buffer, ix.data.byteOffset, ix.data.byteLength)
  const dest = tip?.accountKeyIndexes[1]
  // Keep the full launch instruction sequence untouched. The compute budget applies transaction-wide.
  if (
    instructions.length < 4 ||
    program(limit) !== budget ||
    limit.accountKeyIndexes.length ||
    limit.data.length !== 5 ||
    limit.data[0] !== 2 ||
    data(limit).getUint32(1, true) !== UNITS ||
    program(price) !== budget ||
    price.accountKeyIndexes.length ||
    price.data.length !== 9 ||
    price.data[0] !== 3 ||
    data(price).getBigUint64(1, true) !== BigInt(PRICE) ||
    program(tip) !== system ||
    tip.data.length !== 12 ||
    data(tip).getUint32(0, true) !== 2 ||
    data(tip).getBigUint64(4, true) !== BigInt(TIP) ||
    tip.accountKeyIndexes.length !== 2 ||
    tip.accountKeyIndexes[0] !== 0 ||
    !tipAccounts.includes(keys[dest]) ||
    dest < message.header.numRequiredSignatures ||
    !message.isAccountWritable(dest) ||
    instructions
      .slice(0, -3)
      .some(
        (ix) =>
          program(ix) === budget ||
          ix.accountKeyIndexes.some((i) => tipAccounts.includes(keys[i])),
      )
  )
    throw Error('Unexpected priority fee or Jito tip')
  return keys[dest]
}
