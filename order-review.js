import { TIP, PRIORITY, verifyFees } from './fee-policy.js'
// Check the message locally against the user's order, including program, pool, amounts and ATAs.
const SOL = 'So11111111111111111111111111111111111111112'
const SPL = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const T22 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
const ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
const PUMP = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'
const AMM = 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'
const SYSTEM = '11111111111111111111111111111111'
function check(test) {
  if (!test)
    throw Error(
      'The transaction does not match the order. Request a new quote.',
    )
}
export function units(value, decimals) {
  const [whole, fraction = ''] = String(value).split('.')
  if (!/^\d+(\.\d+)?$/.test(String(value)) || fraction.length > decimals)
    throw Error(
      'Use a positive amount with up to ' + decimals + ' decimal places.',
    )
  return BigInt(whole + fraction.padEnd(decimals, '0'))
}
export function displayUnits(amount, decimals) {
  const value = BigInt(amount)
  const abs = String(value < 0n ? -value : value).padStart(decimals + 1, '0')
  return (
    (value < 0n ? '-' : '') +
    (abs.slice(0, -decimals) + '.' + abs.slice(-decimals)).replace(/\.?0+$/, '')
  )
}
export function review(q, order, web3) {
  const { actor, side, input, tolerance, mint, pair } = order
  const buy = side === 'buy',
    amm = order.venue === 'PumpSwap'
  const slip = units(tolerance, 2),
    amount = units(input, buy ? 9 : 6),
    min = BigInt(q.minimum)
  check(
    q.mint === mint &&
      q.actor === actor &&
      q.venue === order.venue &&
      q.pair === pair &&
      q.side === side &&
      q.tokenProgram === order.tokenProgram &&
      [SPL, T22].includes(q.tokenProgram),
  )
  check(
    slip >= 1n &&
      slip <= 1000n &&
      BigInt(q.slip) === slip &&
      amount > 0n &&
      amount === BigInt(q.input) &&
      min > 0n &&
      (BigInt(q.estimate) * (10000n - slip)) / 10000n === min,
  )
  check(q.expires > Date.now() && q.expires <= Date.now() + 30000)
  const key = (s) => new web3.PublicKey(s)
  const pda = (id, ...seeds) =>
    String(web3.PublicKey.findProgramAddressSync(seeds, key(id))[0])
  const bytes = (s) => key(s).toBytes(),
    str = (s) => new TextEncoder().encode(s)
  const authority = pda(PUMP, str('pool-authority'), bytes(mint))
  check(
    pair ===
      (amm
        ? pda(
            AMM,
            str('pool'),
            new Uint8Array(2),
            bytes(authority),
            bytes(mint),
            bytes(SOL),
          )
        : pda(PUMP, str('bonding-curve'), bytes(mint))),
  )
  const base = pda(ATA, bytes(actor), bytes(q.tokenProgram), bytes(mint))
  const wrapped = pda(ATA, bytes(actor), bytes(SPL), bytes(SOL))
  const raw = Uint8Array.from(atob(q.raw), (x) => x.charCodeAt(0))
  const tx = web3.VersionedTransaction.deserialize(raw),
    m = tx.message
  check(
    raw.length <= 1232 &&
      tx.version === 0 &&
      !m.addressTableLookups.length &&
      m.header.numRequiredSignatures === 1 &&
      String(m.staticAccountKeys[0]) === actor &&
      m.recentBlockhash === q.blockhash,
  )
  verifyFees(m)
  check(
    q.tip === TIP &&
      q.priority === PRIORITY &&
      Number.isSafeInteger(q.fee) &&
      q.fee >= PRIORITY,
  )
  let swaps = 0,
    wraps = 0,
    closes = 0,
    syncs = 0
  for (const ix of m.compiledInstructions.slice(0, -3)) {
    const program = String(m.staticAccountKeys[ix.programIdIndex]),
      a = ix.accountKeyIndexes.map((i) => String(m.staticAccountKeys[i])),
      d = ix.data
    const n = (i) =>
      new DataView(d.buffer, d.byteOffset, d.byteLength).getBigUint64(i, true)
    if (program === ATA) {
      check(
        !swaps &&
          d.length === 1 &&
          d[0] === 1 &&
          a[0] === actor &&
          a[2] === actor &&
          a[4] === SYSTEM &&
          ((a[1] === base && a[3] === mint && a[5] === q.tokenProgram) ||
            (amm && a[1] === wrapped && a[3] === SOL && a[5] === SPL)),
      )
    } else if (program === SYSTEM) {
      check(
        amm &&
          buy &&
          !swaps &&
          d.length === 12 &&
          d.slice(0, 4).join() === '2,0,0,0' &&
          a[0] === actor &&
          a[1] === wrapped &&
          n(4) === amount,
      )
      wraps++
    } else if (program === SPL) {
      check(amm && d.length === 1 && a[0] === wrapped)
      if (d[0] === 17) {
        check(buy && !swaps && wraps === 1)
        syncs++
      } else {
        check(d[0] === 9 && swaps === 1 && a[1] === actor && a[2] === actor)
        closes++
      }
    } else {
      check(
        program === (amm ? AMM : PUMP) &&
          ++swaps === 1 &&
          [24, 25, 26].includes(d.length),
      )
      const tag = d.slice(0, 8).join()
      const fallback = amm
        ? tag ===
          (buy ? '102,6,61,18,1,218,235,234' : '51,230,133,164,1,127,131,173')
        : tag ===
          (buy
            ? '184,23,238,97,103,197,211,61'
            : '93,246,130,60,231,233,64,178')
      const standard = amm
        ? buy
          ? '194,171,28,70,104,77,91,47'
          : '93,246,130,60,231,233,64,178'
        : buy
          ? '225,247,80,30,213,179,132,136'
          : '28,146,222,119,38,196,105,213'
      check((fallback || tag === standard) && q.fixed === (buy && fallback))
      if (amm)
        check(
          a[0] === pair &&
            a[1] === actor &&
            a[3] === mint &&
            a[4] === SOL &&
            a[5] === base &&
            a[6] === wrapped &&
            a[fallback ? 11 : 9] === q.tokenProgram &&
            a[fallback ? 12 : 10] === SPL,
        )
      else
        check(
          a[1] === mint &&
            a[2] === SOL &&
            a[3] === q.tokenProgram &&
            a[4] === SPL &&
            a[fallback ? 10 : 5] === pair &&
            a[fallback ? 13 : 8] === actor &&
            a[fallback ? 14 : 9] === base &&
            (!buy || d[24] === 0),
        )
      check(
        n(8) === (q.fixed ? min : amount) && n(16) === (q.fixed ? amount : min),
      )
    }
  }
  check(
    swaps === 1 &&
      wraps === Number(amm && buy) &&
      syncs === wraps &&
      closes === Number(amm),
  )
  return tx
}
