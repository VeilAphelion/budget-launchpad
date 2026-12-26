import { TIP, PRIORITY } from './fee-policy.js'
import { readConnection } from './rpc.mjs'
import { PublicKey, SystemProgram } from '@solana/web3.js'
import {
  TOKEN_PROGRAM_ID as SPL,
  TOKEN_2022_PROGRAM_ID as T22,
  NATIVE_MINT as SOL,
  getAssociatedTokenAddressSync as ata,
  unpackMint,
  getExtensionTypes,
  ExtensionType,
} from '@solana/spl-token'
import * as P from '@pump-fun/pump-sdk'
import * as A from '@pump-fun/pump-swap-sdk'
import BN from 'bn.js'
import { num } from './engine.mjs'
import { compile, SOL_USD_ACCOUNT, readSolUsd } from './chain.mjs'
import { mainnet } from './authority.mjs'

export const rpc = readConnection(true)
let checked = 0
export async function mainnetOnly() {
  if (Date.now() - checked < 30000) return
  if ((await rpc.getGenesisHash()) !== mainnet)
    throw Error('Trading requires a Solana mainnet RPC.')
  checked = Date.now()
}
const tokenPrograms = [SPL, T22]
export function publicKey(s, wallet = false) {
  if (typeof s !== 'string' || s.length < 32 || s.length > 44)
    throw Error('Invalid address')
  const p = new PublicKey(s)
  if (
    p.toBase58() !== s ||
    p.equals(PublicKey.default) ||
    (wallet && !PublicKey.isOnCurve(p))
  )
    throw Error('Invalid address')
  return p
}
export async function readMarket(conn, mintId, pairId, actor) {
  const mint = publicKey(mintId),
    curve = P.bondingCurvePda(mint),
    pool = P.canonicalPumpPoolPdaWithQuote(mint, SOL)
  const user = actor ? publicKey(actor, true) : null
  if (pairId !== String(pool) && pairId !== String(curve))
    throw Error('Invalid Pump market')
  const keys = [mint, curve, pool, SOL_USD_ACCOUNT, P.feeSharingConfigPda(mint)]
  if (user)
    keys.push(
      user,
      ...tokenPrograms.map((t) => ata(mint, user, false, t)),
      ata(SOL, user),
    )
  const {
    value: [
      account,
      bcAccount,
      pa,
      feed,
      fees,
      wallet,
      legacy,
      modern,
      wrapped,
    ],
    context,
  } = await conn.getMultipleAccountsInfoAndContext(keys)
  if (
    !account ||
    !tokenPrograms.some((k) => k.equals(account.owner)) ||
    !bcAccount?.owner.equals(P.PUMP_PROGRAM_ID)
  )
    throw Error('Unverified Pump mint')
  const tokenProgram = account.owner,
    base = unpackMint(mint, account, tokenProgram)
  const bc = P.PUMP_SDK.decodeBondingCurve(bcAccount)
  if (
    !P.normalizeQuoteMint(bc.quoteMint).equals(SOL) ||
    !base.isInitialized ||
    base.decimals !== 6
  )
    throw Error('Only standard Pump SOL pairs are supported.')
  const pair = bc.complete ? pool : curve
  const state =
    bc.complete && pa?.owner.equals(P.PUMP_AMM_PROGRAM_ID)
      ? A.PUMP_AMM_SDK.decodePool(pa)
      : null
  if (bc.complete && !state)
    throw Error('Migration in progress. Refresh shortly.')
  if (
    String(pair) !== pairId ||
    (state && (!state.baseMint.equals(mint) || !state.quoteMint.equals(SOL)))
  )
    throw Error('Market changed. Refresh to check the new pair.')
  const unsupported = getExtensionTypes(base.tlvData).some(
    (x) =>
      ![ExtensionType.MetadataPointer, ExtensionType.TokenMetadata].includes(x),
  )
  let blocked =
    unsupported || base.freezeAuthority
      ? 'Unsupported token controls. Trading unavailable.'
      : ''
  const balance = tokenProgram.equals(SPL) ? legacy : modern
  const baseAta = user && ata(mint, user, false, tokenProgram)
  if (user) {
    if (
      wallet &&
      (!wallet.owner.equals(SystemProgram.programId) ||
        wallet.executable ||
        wallet.data.length)
    )
      blocked = 'Use a standard SOL wallet.'
    if (
      balance &&
      (!balance.owner.equals(tokenProgram) ||
        balance.data.length < 165 ||
        !balance.data.subarray(0, 32).equals(mint.toBuffer()) ||
        !balance.data.subarray(32, 64).equals(user.toBuffer()) ||
        balance.data[108] !== 1)
    )
      blocked = 'Unexpected token account.'
    if (wrapped && bc.complete)
      blocked =
        'This wallet already has a wrapped SOL account. Trading here would close it.'
  }
  let split = null
  if (fees?.owner.equals(P.PUMP_FEE_PROGRAM_ID)) {
    try {
      const s = P.PUMP_SDK.decodeSharingConfig(fees)
      if (
        s.mint.equals(mint) &&
        bc.creator.equals(P.feeSharingConfigPda(mint)) &&
        (!state || state.coinCreator.equals(bc.creator))
      )
        split = {
          locked: s.adminRevoked,
          shares: s.shareholders.map((v) => [
            String(v.address),
            v.shareBps / 100,
          ]),
        }
    } catch {}
  }
  const usd = readSolUsd(feed)
  const info = {
    mint: mintId,
    pair: pairId,
    venue: bc.complete ? 'PumpSwap' : 'Pump.fun',
    slot: context.slot,
    tokenProgram: String(tokenProgram),
    supply: base.supply.toString(),
    decimals: base.decimals,
    creator: String(state?.coinCreator || bc.creator),
    split,
    freeze: base.freezeAuthority?.toString() || null,
    mintAuthority: base.mintAuthority?.toString() || null,
    cashback: !!(state || bc).isCashbackCoin,
    mayhem: !!(state || bc).isMayhemMode,
    blocked,
    solUsd: usd ? Number(feed.data.readBigInt64LE(73)) / 1e8 : null,
    actor: actor || null,
    sol: user ? String(wallet?.lamports || 0) : null,
    tokens: user ? String(balance?.data.readBigUInt64LE(64) || 0) : null,
  }
  return { info, bc, base, mint, pool, user, baseAta, tokenProgram }
}
export async function buildOrder(conn, s, { side, input, tolerance }) {
  const { info, bc, base, mint, pool, user, tokenProgram } = s
  if (info.blocked) throw Error(info.blocked)
  if (!user || !['buy', 'sell'].includes(side))
    throw Error('Choose a side and connect your wallet.')
  const buy = side === 'buy',
    amount = new BN(num(input, buy ? 9 : 6)),
    slip = num(tolerance, 2)
  if (amount.lten(0) || slip < 1 || slip > 1000)
    throw Error('Enter an amount above zero and a tolerance of 0.01% to 10%.')
  if (amount.gt(new BN(buy ? info.sol : info.tokens)))
    throw Error('Insufficient ' + (buy ? 'SOL' : 'token') + ' balance.')
  const min = (value) => {
    const n = value.muln(10000 - slip).divn(10000)
    if (n.lten(0)) throw Error('Order is too small.')
    return n
  }
  let quote, ix
  const fixed = info.cashback && buy
  if (bc.complete) {
    const st = await new A.OnlinePumpAmmSdk(conn).swapSolanaState(pool, user)
    const p = st.pool
    if (
      !p.baseMint.equals(mint) ||
      !p.quoteMint.equals(SOL) ||
      !st.baseTokenProgram.equals(tokenProgram) ||
      st.userQuoteAccountInfo ||
      !!p.isCashbackCoin !== info.cashback
    )
      throw Error('Pool or wallet changed. Refresh.')
    const params = {
      ...st,
      slippage: 0,
      tradeV2: !info.cashback,
      baseReserve: st.poolBaseAmount,
      quoteReserve: st.poolQuoteAmount,
      virtualQuoteReserves: p.virtualQuoteReserves,
      feeBucketsTotal: p.protocolFees.add(p.creatorFees),
      coinCreator: p.coinCreator,
      creator: p.creator,
      quoteMint: SOL,
      isMayhemMode: p.isMayhemMode,
      creatorFeeBps: p.creatorFeeBps,
    }
    quote = buy
      ? A.buyQuoteInput({ ...params, quote: amount }).base
      : A.sellBaseInput({ ...params, base: amount }).uiQuote
    const amm = A.PUMP_AMM_SDK
    ix = info.cashback
      ? buy
        ? await amm.buyInstructions(st, min(quote), amount)
        : await amm.sellInstructions(st, amount, min(quote))
      : buy
        ? await amm.buyExactQuoteInV2Instructions(st, amount, min(quote))
        : await amm.sellV2Instructions(st, amount, min(quote))
  } else {
    const sdk = new P.OnlinePumpSdk(conn)
    const [global, feeConfig, curve] = await Promise.all([
      sdk.fetchGlobal(),
      sdk.fetchFeeConfig(),
      sdk.fetchBuyState(mint, user, tokenProgram, SOL),
    ])
    if (
      curve.bondingCurve.complete ||
      !!curve.bondingCurve.isCashbackCoin !== info.cashback
    )
      throw Error('Curve changed. Refresh.')
    const params = {
      ...curve,
      global,
      feeConfig,
      mintSupply: new BN(base.supply.toString()),
      amount,
      quoteMint: SOL,
    }
    quote = buy
      ? fixed
        ? P.getBuyTokenAmountFromSolAmount(params)
        : P.getBuyV3TokenAmountFromQuoteAmount(params)
      : P.getSellSolAmountFromTokenAmount(params)
    const order = {
      ...params,
      mint,
      user,
      tokenProgram,
      amount: buy ? min(quote) : amount,
      quoteAmount: buy ? amount : min(quote),
      slippage: 0,
    }
    const pump = P.PUMP_SDK
    ix = info.cashback
      ? buy
        ? await pump.buyV2Instructions(order)
        : await pump.sellV2Instructions(order)
      : buy
        ? await pump.buyExactQuoteInV3Instructions(order)
        : await pump.sellV3Instructions(order)
  }
  return {
    ix,
    side,
    input: amount.toString(),
    minimum: min(quote).toString(),
    estimate: quote.toString(),
    fixed,
    slip,
  }
}
export async function prepareOrder(conn, s, request) {
  const { ix, ...order } = await buildOrder(conn, s, request)
  const { user, baseAta, info } = s
  const block = await conn.getLatestBlockhash('confirmed')
  const tx = compile(ix, user, block)
  const [sim, fee] = await Promise.all([
    conn.simulateTransaction(tx, {
      commitment: 'confirmed',
      sigVerify: false,
      minContextSlot: info.slot,
      accounts: {
        encoding: 'base64',
        addresses: [String(user), String(baseAta)],
      },
    }),
    conn.getFeeForMessage(tx.message, 'confirmed'),
  ])
  if (sim.value.err)
    throw Error(
      'Simulation rejected. Check the SOL available for fees and account rent, then refresh the quote. ' +
        JSON.stringify(sim.value.err),
    )
  const [after, ataAfter] = sim.value.accounts || []
  if (
    !after ||
    !ataAfter ||
    !Number.isSafeInteger(fee.value) ||
    fee.value < PRIORITY ||
    !Number.isSafeInteger(after.lamports) ||
    !Number.isSafeInteger(Number(info.sol))
  )
    throw Error('Cannot verify the simulated wallet changes.')
  const tokenData = Buffer.from(ataAfter.data[0], 'base64')
  if (
    !tokenData.subarray(0, 32).equals(s.mint.toBuffer()) ||
    !tokenData.subarray(32, 64).equals(user.toBuffer())
  )
    throw Error('Simulation returned a different token account.')
  const tokenDelta = tokenData.readBigUInt64LE(64) - BigInt(info.tokens)
  const solDelta = BigInt(after.lamports) - BigInt(info.sol)
  if (
    order.side === 'buy'
      ? tokenDelta < BigInt(order.minimum) || solDelta >= 0n
      : -tokenDelta !== BigInt(order.input) ||
        solDelta + BigInt(fee.value + TIP) < BigInt(order.minimum)
  )
    throw Error('Unexpected simulated amounts. Refresh and check the order.')
  return {
    ...order,
    actor: info.actor,
    mint: info.mint,
    pair: info.pair,
    venue: info.venue,
    tokenProgram: info.tokenProgram,
    blockhash: block.blockhash,
    fee: fee.value,
    priority: PRIORITY,
    tip: TIP,
    solDelta: String(solDelta),
    tokenDelta: String(tokenDelta),
    raw: Buffer.from(tx.serialize()).toString('base64'),
    expires: Date.now() + 20000,
  }
}
export async function liveApi(mint, op, b) {
  await mainnetOnly()
  if (op === 'trade-status') {
    if (!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(b.signature))
      throw Error('Invalid signature')
    const record = (await rpc.getSignatureStatuses([b.signature])).value[0]
    return {
      state: record?.err ? 'failed' : record?.confirmationStatus || 'pending',
    }
  }
  if (!b.actor && op !== 'asset') throw Error('Connect a wallet.')
  const s = await readMarket(rpc, mint, b.pair, b.actor)
  return op === 'asset' ? s.info : prepareOrder(rpc, s, b)
}
