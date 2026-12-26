import { withFees } from './fee-instructions.mjs'
import { verifyFees } from './fee-policy.js'
import { readConnection } from './rpc.mjs'
import { ctoAddress, decodeReserve } from './cto.mjs'
import { CTO_SECONDS, paysHolders, sharedFees } from './compatibility.mjs'
import { campaignIx, readPlan } from './deployment.mjs'
import fs from 'node:fs'
import { keys, hash } from './engine.mjs'
import {
  AddressLookupTableProgram as ALT,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import * as P from '@pump-fun/pump-sdk'
import { OnlinePumpAmmSdk, PUMP_AMM_SDK as amm } from '@pump-fun/pump-swap-sdk'
import {
  PublicKey,
  TransactionInstruction,
  Transaction,
  SystemProgram,
} from '@solana/web3.js'
import {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  NATIVE_MINT,
  getAssociatedTokenAddressSync as ata,
  createTransferCheckedInstruction,
  createAssociatedTokenAccountIdempotentInstruction,
  getMint,
} from '@solana/spl-token'
import BN from 'bn.js'
import { pk, payload, u, decode, encode, shares, num, step } from './engine.mjs'
export const sdk = P.PUMP_SDK
export const conn = readConnection()
const online = new P.OnlinePumpSdk(conn)
export function addresses(m, program, quote = NATIVE_MINT) {
  const mint = pk(m)
  return {
    mint,
    cto: ctoAddress(program, mint),
    curve: P.bondingCurvePda(mint),
    pool: P.canonicalPumpPoolPdaWithQuote(mint, quote),
    config: P.feeSharingConfigPda(mint),
    treasury: PublicKey.findProgramAddressSync([Buffer.from('budget-treasury-v2')], pk(program))[0],
    vault: PublicKey.findProgramAddressSync(
      [Buffer.from('budget'), mint.toBuffer()],
      pk(program),
    )[0],
  }
}
export function instruction(program, actor, r, action, args = []) {
  const { mint, curve, pool, config, vault } = addresses(r.mint, program),
    user = pk(actor)
  const list =
    action === 'init'
      ? [SystemProgram.programId]
      : [r.platform, r.owner, r.community, r.worker].map(pk)
  if (action === 'run' && (r.timeout === CTO_SECONDS || paysHolders(r)))
    list.push(ctoAddress(program, mint), SystemProgram.programId)
  if (action === 'run' && sharedFees(r)) list.push(addresses(r.mint, program).treasury)
  if (action === 'burn')
    list.push(
      mint,
      ata(mint, user, false, TOKEN_2022_PROGRAM_ID),
      TOKEN_2022_PROGRAM_ID,
    )
  return new TransactionInstruction({
    programId: pk(program),
    keys: [user, vault, curve, config, pool, ...list].map((pubkey, i) => ({
      pubkey,
      isSigner: i === 0,
      isWritable:
        i <= 1 ||
        (action !== 'init' &&
          i >= 5 &&
          i < 12 &&
          !pubkey.equals(SystemProgram.programId)),
    })),
    data: Buffer.concat([u(r.nonce || 0), payload(action, r, args)]),
  })
}
export const SOL_USD_ACCOUNT = pk(
  '7AviUf9nL62mcxNbQGKm4nKDQnPjswo6c5MX4D57HmyE',
)
export const PYTH_RECEIVER = pk('rec2HHDDnjLfj4kE7VyEtFA1HPGQLK33259532cRyHp')
export function marketKeys(x) {
  if (!x.view.full || x.view.route === 'Migrating')
    throw Error('Verified market required')
  const empty = SystemProgram.programId
  return [
    x.a.mint,
    SOL_USD_ACCOUNT,
    x.poolData?.poolBaseTokenAccount || empty,
    x.poolData?.poolQuoteTokenAccount || empty,
  ].map((pubkey) => ({ pubkey, isWritable: false, isSigner: false }))
}
export const native = {
  quoteMint: NATIVE_MINT,
  quoteTokenProgram: TOKEN_PROGRAM_ID,
}
export async function update(
  mint,
  user,
  current,
  next,
  complete,
  quote = native,
) {
  return sdk.updateFeeSharesV2({
    ...quote,
    mint,
    authority: user,
    currentShareholders: current,
    newShareholders: next,
    bondingCurveComplete: complete,
  })
}
export async function distribute(mint, payer, sharingConfig, graduated) {
  const args = { ...native, mint, payer }
  return [
    ...(graduated ? [await sdk.transferCreatorFeesToPumpV2(args)] : []),
    await sdk.distributeCreatorFeesV2({
      ...args,
      sharingConfig,
      sharingConfigAddress: P.feeSharingConfigPda(mint),
      shouldInitializeAta: false,
    }),
  ]
}
export async function inspect(m, c, quoteMint = null) {
  const quote = quoteMint ? pk(quoteMint) : NATIVE_MINT
  if (quoteMint && quoteMint !== c.budgetMint) throw Error('Unknown quote mint')
  const a = addresses(m, c.program, quote)
  const {
    value: [curve, pool, config, vault, mint, prog, feed, cto],
    context,
  } = await conn.getMultipleAccountsInfoAndContext([
    ...['curve', 'pool', 'config', 'vault', 'mint'].map((k) => a[k]),
    pk(c.program),
    SOL_USD_ACCOUNT,
    a.cto,
  ])
  if (
    !curve?.owner.equals(P.PUMP_PROGRAM_ID) ||
    !mint?.owner.equals(TOKEN_2022_PROGRAM_ID) ||
    mint.data.length < 82 ||
    mint.data[44] !== 6 ||
    mint.data[45] !== 1 ||
    mint.data.readUInt32LE(46) !== 0
  )
    throw Error('Expected a Pump Token-2022 mint')
  const bc = sdk.decodeBondingCurve(curve)
  if (
    !P.normalizeQuoteMint(bc.quoteMint).equals(quote) ||
    bc.isCashbackCoin ||
    bc.isMayhemMode
  )
    throw Error('Mint or pairing mismatch')
  const poolData = pool?.owner.equals(P.PUMP_AMM_PROGRAM_ID)
    ? amm.decodePool(pool)
    : null
  const split = config?.owner.equals(P.PUMP_FEE_PROGRAM_ID)
    ? sdk.decodeSharingConfig(config)
    : null
  const state =
    vault?.owner.equals(pk(c.program)) && !vault.executable
      ? decode(vault.data)
      : null
  const matched = !!(
    split &&
    split.mint.equals(a.mint) &&
    split.adminRevoked &&
    config.data[10] === 1 &&
    bc.creator.equals(a.config) &&
    (!bc.complete ||
      (poolData?.coinCreator.equals(a.config) &&
        poolData.baseMint.equals(a.mint) &&
        poolData.quoteMint.equals(quote) &&
        !poolData.isCashbackCoin &&
        !poolData.isMayhemMode))
  )
  const identity = state ? await programIdentity(c.program, prog) : null
  const recipient = sharedFees(state) ? a.treasury : a.vault
  const full = !!(
    matched &&
    identity?.verified &&
    state?.mint === m &&
    split.shareholders.length === 1 &&
    split.shareholders[0].address.equals(recipient) &&
    split.shareholders[0].shareBps === 10000
  )
  const rent = state
    ? await conn.getMinimumBalanceForRentExemption(vault.data.length)
    : 0
  let q = bc.virtualQuoteReserves,
    b = bc.virtualTokenReserves,
    real = bc.realQuoteReserves
  if (bc.complete && poolData) {
    const accounts = await conn.getMultipleAccountsInfo([
      poolData.poolBaseTokenAccount,
      poolData.poolQuoteTokenAccount,
    ])
    b = new BN(accounts[0].data.readBigUInt64LE(64).toString())
    real = new BN(accounts[1].data.readBigUInt64LE(64).toString())
    q = real.add(poolData.virtualQuoteReserves || new BN(0))
  }
  let pending = 0
  if (matched && !quoteMint) {
    const vaults = await conn.getMultipleAccountsInfo([
      P.creatorVaultPda(a.config),
      ata(NATIVE_MINT, P.ammCreatorVaultPda(a.config), true),
    ])
    const floor = await conn.getMinimumBalanceForRentExemption(0)
    pending =
      Number(bc.creatorFee?.toString() || 0) +
      Number(poolData?.creatorFees?.toString() || 0) +
      Math.max(0, (vaults[0]?.lamports || 0) - floor) +
      (vaults[1]?.data.length >= 72
        ? Number(vaults[1].data.readBigUInt64LE(64))
        : 0)
  }
  const supply = new BN(mint.data.readBigUInt64LE(36).toString())
  const observation = readSolUsd(feed, conn.testTime?.() ?? Date.now() / 1000)
  let price = observation?.usd ?? null
  if (quoteMint) {
    const ref = await inspect(quoteMint, c)
    price =
      ref.view.mc && ref.supply.gtn(0)
        ? (ref.view.mc * 1e9) / Number(ref.supply.toString())
        : null
  }
  const mc =
    price && (!bc.complete || poolData) && !b.isZero()
      ? Math.floor((Number(q.mul(supply).div(b).toString()) * price) / 1e9)
      : null
  const liquidity = price
    ? Math.floor((Number(real.toString()) * price) / 1e9)
    : null
  return {
    a,
    bc,
    poolData,
    split,
    state,
    supply,
    quote,
    view: {
      identity,
      cto:
        state?.timeout === CTO_SECONDS || paysHolders(state)
          ? decodeReserve(c.program, m, cto, state.owner)
          : null,
      priceTime: observation?.stamp,
      source: String(SOL_USD_ACCOUNT),
      unitsPerSol: q.isZero()
        ? 0
        : Number(b.mul(new BN(1e9)).div(q).toString()),
      pending,
      slot: context.slot,
      full,
      matched,
      program: c.program,
      vault: String(recipient),
      ledger: String(a.vault),
      config: String(a.config),
      state,
      mc,
      liquidity,
      realSolLamports: quoteMint ? null : real.toString(),
      balance: sharedFees(state) ? state.proposed + state.reserved : state ? vault.lamports - rent : 0,
      route: bc.complete ? (poolData ? 'PumpSwap' : 'Migrating') : 'Pump.fun',
      creator: String(bc.creator),
      admin: split ? String(split.admin) : null,
      revoked: split?.adminRevoked,
      shares: split?.shareholders.map((s) => [String(s.address), s.shareBps]),
    },
  }
}
export function readSolUsd(account, now = Date.now() / 1000) {
  const d = account?.data
  if (
    !account?.owner?.equals(PYTH_RECEIVER) ||
    account.executable ||
    d?.length !== 134 ||
    d.subarray(0, 8).toString('hex') !== '22f123639d7ef4cd' ||
    d[40] !== 1 ||
    d.subarray(41, 73).toString('hex') !==
      'ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d' ||
    d.readInt32LE(89) !== -8
  )
    return null
  const stamp = Number(d.readBigInt64LE(93)),
    price = d.readBigInt64LE(73),
    conf = d.readBigUInt64LE(81)
  if (
    price <= 0n ||
    price > BigInt(Number.MAX_SAFE_INTEGER) ||
    conf * 50n >= price ||
    stamp > now + 5 ||
    now - stamp > 60
  )
    return null
  return { stamp, usd: Number(price - conf) / 1e8 }
}
export async function trade(x, user, action, amount, slippage = 1) {
  const {
      a: { mint, pool },
      bc,
      supply,
    } = x,
    buy = action === 'buy'
  if (amount.lten(0)) throw Error('Amount required')
  if (bc.complete) {
    if (!x.poolData) throw Error('Migration pending')
    const s = await new OnlinePumpAmmSdk(conn).swapSolanaState(pool, user)
    return buy
      ? amm.buyQuoteInput(s, amount, slippage, { v2: true })
      : amm.sellBaseInput(s, amount, slippage, { v2: true })
  }
  const [global, feeConfig, s] = await Promise.all([
    online.fetchGlobal(),
    online.fetchFeeConfig(),
    buy
      ? online.fetchBuyState(mint, user, TOKEN_2022_PROGRAM_ID, x.quote)
      : online.fetchSellState(mint, user, TOKEN_2022_PROGRAM_ID, x.quote),
  ])
  const input = { ...s, global, feeConfig, mintSupply: supply, amount }
  let result
  if (buy) result = P.getBuyV3TokenAmountFromQuoteAmount(input)
  else {
    // Probe is simulation-only. Never return a trade with the probe minimum.
    const probe = await sdk.sellV3Instructions({
      ...s,
      mint,
      user,
      amount,
      quoteAmount: new BN(1),
      slippage: 0,
    })
    const tx = compile(probe, user, await conn.getLatestBlockhash())
    const { value } = await conn.simulateTransaction(tx, {
      sigVerify: false,
      commitment: 'finalized',
    })
    if (value.err)
      throw Error('Sale quote failed: ' + JSON.stringify(value.err))
    const disc = Buffer.from(
      P.pumpIdl.events.find((x) => x.name === 'TradeEvent').discriminator,
    )
    for (const line of value.logs || []) {
      if (!line.startsWith('Program data: ')) continue
      const raw = Buffer.from(line.slice(14), 'base64')
      if (!raw.subarray(0, 8).equals(disc)) continue
      const event = sdk.decodeTradeEventBc(raw.subarray(8))
      if (!event.isBuy && event.mint.equals(mint) && event.user.equals(user))
        result = event.solAmount.sub(event.fee).sub(event.creatorFee)
    }
    if (!result) throw Error('No verified sale quote')
  }
  if (result.lten(1)) throw Error('Insufficient output')
  const params = {
    ...s,
    mint,
    user,
    slippage,
    amount: buy ? result : amount,
    quoteAmount: buy ? amount : result,
  }
  return buy
    ? sdk.buyExactQuoteInV3Instructions(params)
    : sdk.sellV3Instructions(params)
}
async function payment(c, user) {
  if (!c.priceRaw) return []
  const mint = pk(c.budgetMint),
    recipient = pk(c.platform),
    info = await conn.getAccountInfo(mint)
  if (!info?.owner.equals(TOKEN_2022_PROGRAM_ID))
    throw Error('BUDGET payment mint not found')
  const token = info.owner,
    dest = ata(mint, recipient, true, token),
    source = ata(mint, user, false, token)
  const meta = await getMint(conn, mint, 'finalized', token)
  if (meta.decimals !== 6) throw Error('Unexpected BUDGET decimals')
  return [
    createAssociatedTokenAccountIdempotentInstruction(
      user,
      dest,
      recipient,
      mint,
      token,
    ),
    createTransferCheckedInstruction(
      source,
      mint,
      dest,
      user,
      BigInt(c.priceRaw),
      meta.decimals,
      [],
      token,
    ),
  ]
}
export async function plan(c, f, actor, action, value) {
  const user = pk(actor),
    mint = pk(f.mint),
    r = f.policy
  if (
    ![
      'buy',
      'sell',
      'setup',
      'distribute',
      'heartbeat',
      'pause',
      'cancel',
      'accept',
      'approve',
      'burn',
      'run',
      'observe',
    ].includes(action)
  )
    throw Error('Unsupported operation')

  const x = await inspect(f.mint, c, f.quoteMint),
    { a, bc, split, state, view } = x
  if (['buy', 'sell'].includes(action))
    return trade(
      x,
      user,
      action,
      new BN(num(value, action === 'buy' && !f.quoteMint ? 9 : 6)),
    )
  if (action === 'setup') {
    if (!f.existing) throw Error('New tokens require atomic launch')
    if (bc.complete && !x.poolData) throw Error('Waiting for migration')
    if (actor !== f.owner) throw Error('Creator only')
    const flat = f.mode === 'Static Split'
    if (!flat && !state) {
      if (split) throw Error('Vault must be initialized before sharing')
      step('init', r, actor, 1, 0)
      return [
        ...(await payment(c, user)),
        instruction(c.program, actor, r, 'init'),
      ]
    }
    if (!flat && !encode(r).equals(encode(state)))
      throw Error('Registry differs from draft')
    if (!split)
      return [
        await sdk.createFeeSharingConfig({
          creator: user,
          mint,
          pool: bc.complete ? a.pool : null,
        }),
      ]
    if (view.revoked || view.admin !== actor)
      throw Error('Sharing admin revoked or unavailable')
    const sweeps = await sweep(x, user)
    if (sweeps.length) return sweeps
    return [
      await update(
        mint,
        user,
        split.shareholders.map((s) => s.address),
        shares(r, sharedFees(r) ? a.treasury : a.vault, flat),
        bc.complete,
      ),
    ]
  }
  if (action === 'distribute') {
    if (bc.complete && !x.poolData) throw Error('Waiting for migration')
    if (
      !view.matched ||
      (f.mode === 'Static Split'
        ? JSON.stringify(view.shares) !==
          JSON.stringify(
            shares(r, a.vault, true).map((s) => [
              String(s.address),
              s.shareBps,
            ]),
          )
        : !view.full || !encode(r).equals(encode(state)))
    )
      throw Error('Split not confirmed')
    if (
      !f.quoteMint &&
      !bc.creatorFee?.gtn(0) &&
      !x.poolData?.creatorFees?.gtn(0) &&
      !view.pending
    )
      throw Error('No distributable fees')
    if (f.quoteMint)
      return (
        await online.buildDistributeCreatorFeesInstructions(mint, {
          payer: user,
          quoteMint: x.quote,
          quoteTokenProgram: TOKEN_2022_PROGRAM_ID,
        })
      ).instructions
    const sweeps = await sweep(x, user)
    const shouldTransfer =
      bc.complete &&
      (x.poolData.creatorFees?.gtn(0) ||
        !!(await conn.getAccountInfo(
          ata(NATIVE_MINT, P.ammCreatorVaultPda(a.config), true),
        )))
    const transfers = await distribute(mint, user, split, shouldTransfer)
    if (sharedFees(r)) {
      const pump = transfers.pop()
      if (!pump.programId.equals(P.PUMP_PROGRAM_ID) || pump.keys.length !== 13 ||
          !pump.keys[12].pubkey.equals(a.treasury) || !pump.data.equals(Buffer.from([255,203,19,79,244,68,8,159,0])))
        throw Error('Unexpected Pump SOL distribution')
      transfers.push(new TransactionInstruction({
        programId: pk(c.program),
        keys: [
          {pubkey: user, isSigner:true, isWritable:true},
          {pubkey: a.vault, isSigner:false, isWritable:true},
          ...[a.curve,a.config,a.pool].map(pubkey=>({pubkey,isWritable:false,isSigner:false})),
          ...pump.keys,
        ],
        data: Buffer.from('BDGCOL02!'),
      }))
    }
    return [...sweeps, ...transfers]
  }
  if (!view.full || !encode(r).equals(encode(state)))
    throw Error('No verified vault route')
  let args = []
  if (action === 'observe') {
    const slotTime = await conn.getBlockTime(view.slot)
    if (!slotTime || Math.abs(Date.now() / 1000 - slotTime) > 75)
      throw Error('Stale RPC snapshot')
    if (actor !== state.oracle || view.mc == null || view.liquidity == null)
      throw Error('Missing oracle or fresh market observation')
    args = [0, 0]
  } else if (action === 'burn') args = [num(value, 6)]
  const ix = instruction(c.program, actor, state, action, args)
  if (action === 'observe') ix.keys.push(...marketKeys(x))
  if (f.deployment && ['run', 'cancel'].includes(action))
    ix.keys.splice(9, 0, {
      pubkey: pk(f.deployment.treasury),
      isWritable: true,
      isSigner: false,
    })
  return [ix]
}
async function sweep(x, payer) {
  const args = { ...native, mint: x.a.mint, payer },
    out = []
  if (x.bc.creatorFee?.gtn(0))
    out.push(
      await sdk.sweepCreatorFeeInstruction({ ...args, creator: x.bc.creator }),
    )
  if (x.poolData?.creatorFees?.gtn(0))
    out.push(
      await sdk.sweepPoolCreatorFeeInstruction({
        ...args,
        coinCreator: x.poolData.coinCreator,
      }),
    )
  return out
}

export async function programIdentity(program, account) {
  const info = account || (await conn.getAccountInfo(pk(program)))
  const loader = pk('BPFLoaderUpgradeab1e11111111111111111111111')
  if (
    !info?.executable ||
    !info.owner.equals(loader) ||
    info.data.readUInt32LE() !== 2
  )
    return { verified: false }
  const [key] = PublicKey.findProgramAddressSync(
    [pk(program).toBuffer()],
    loader,
  )
  if (!info.data.subarray(4, 36).equals(key.toBuffer()))
    return { verified: false }
  const data = await conn.getAccountInfo(key)
  if (
    !data?.owner.equals(loader) ||
    data.data.length < 45 ||
    data.data[12] > 1 ||
    data.data.readUInt32LE() !== 3
  )
    return { verified: false }
  const code = fs.readFileSync(new URL('./budget.so', import.meta.url)),
    deployed = data.data.subarray(45)
  return {
    verified:
      deployed.subarray(0, code.length).equals(code) &&
      !deployed.subarray(code.length).some(Boolean),
    hash: hash(code),
    upgradeAuthority: data.data[12]
      ? String(pk(data.data.subarray(13, 45)))
      : null,
  }
}
export async function launchIx(c, f) {
  const { mint, vault } = addresses(
      f.mint,
      c.program,
      f.quoteMint ? pk(f.quoteMint) : NATIVE_MINT,
    ),
    user = pk(f.owner),
    flat = f.mode === 'Static Split',
    r = f.policy
  if (
    f.existing ||
    !f.uri.startsWith('https://') ||
    r.owner !== f.owner ||
    r.mint !== f.mint
  )
    throw Error('Invalid launch draft')
  let quote = native
  if (f.quoteMint) {
    if (!flat || f.quoteMint !== c.budgetMint)
      throw Error('BUDGET pairs require direct shares')
    const resolved = await online.resolveQuoteMint(pk(f.quoteMint))
    if (
      resolved.decimals !== 6 ||
      !resolved.quoteTokenProgram.equals(TOKEN_2022_PROGRAM_ID)
    )
      throw Error('Expected standard Pump BUDGET mint')
    quote = {
      quoteMint: resolved.mint,
      quoteTokenProgram: resolved.quoteTokenProgram,
      pumpQuote: resolved.pumpQuote,
    }
  }
  const create = await sdk.createV2Instruction({
    ...quote,
    mint,
    user,
    creator: user,
    name: f.name,
    symbol: f.symbol,
    uri: f.uri,
    mayhemMode: false,
  })
  const instructions = [create]
  if (!flat) {
    const init = instruction(c.program, user, r, 'init')
    // Account indices carry policy addresses, including duplicate keys. All are signed in the v0 message.
    init.keys.push(
      ...keys.map((k) => ({
        pubkey: pk(r[k]),
        isSigner: false,
        isWritable: false,
      })),
    )
    init.data = Buffer.concat([
      u(0),
      Buffer.from([9]),
      encode(r).subarray(keys.length * 32),
    ])
    instructions.push(init, ...(await payment(c, user)))
  }
  instructions.push(
    await sdk.createFeeSharingConfig({ creator: user, mint, pool: null }),
    await update(mint, user, [user], shares(r, sharedFees(r) ? addresses(f.mint,c.program).treasury : vault, flat), false, quote),
  )
  if (f.deployment)
    instructions.push(...(await campaignIx(c, f, f.owner, 'activate')))
  return instructions
}
export function tableKeys(ix, user, mint) {
  const programs = new Set([
    ...ix.map((i) => String(i.programId)),
    String(SystemProgram.programId),
  ])
  return [
    ...new Map(
      ix.flatMap((i) =>
        i.keys
          .filter(
            (k) =>
              !k.isSigner &&
              ![String(user), String(mint)].includes(String(k.pubkey)) &&
              !programs.has(String(k.pubkey)),
          )
          .map((k) => [String(k.pubkey), k.pubkey]),
      ),
    ).values(),
  ]
}
export function compile(ix, user, block, tables = []) {
  const message = new TransactionMessage({
    payerKey: pk(user),
    recentBlockhash: block.blockhash,
    instructions: withFees(ix, user),
  }).compileToV0Message(tables)
  verifyFees(message)
  const tx = new VersionedTransaction(message)
  if (tx.serialize().length > 1232)
    throw Error('Transaction exceeds 1232 bytes. Shorten the metadata URL.')
  return tx
}
export async function unsigned(
  ix,
  user,
  tables = [],
  stage = 'transaction',
  extra = {},
) {
  const block = await conn.getLatestBlockhash()
  const tx = compile(ix, user, block, tables)
  const { value } = await conn.simulateTransaction(tx, {
    sigVerify: false,
    commitment: 'finalized',
  })
  if (value.err)
    throw Error(
      'Simulation blocked · ' +
        JSON.stringify(value.err) +
        ' ' +
        (value.logs || []).filter((s) => s.includes('Error Code')).at(-1),
    )
  const raw = Buffer.from(tx.serialize())
  return {
    raw: raw.toString('base64'),
    size: raw.length,
    stage,
    ...block,
    ...extra,
    programs: tx.message.compiledInstructions.map((i) =>
      String(tx.message.staticAccountKeys[i.programIdIndex]),
    ),
  }
}
export async function prepareLaunch(c, f, actor) {
  if (actor !== f.owner || f.existing)
    throw Error('Creator of new launch required')
  if (
    f.policy.platform !== c.platform ||
    f.policy.platformBps !== c.platformBps
  )
    throw Error('Platform settings changed. Rebuild policy.')
  const recipients = [
    f.policy.platform,
    f.policy.community,
    f.policy.worker,
    ...(f.deployment ? [f.deployment.treasury] : []),
  ].map(pk)
  if (
    (await conn.getMultipleAccountsInfo(recipients)).some((x) => x?.executable)
  )
    throw Error('Executable fee recipient')
  if (await conn.getAccountInfo(pk(f.mint)))
    throw Error('Mint already exists. Refresh to check final state.')
  if (f.mode !== 'Static Split' && !(await programIdentity(c.program)).verified)
    throw Error('BUDGET binary does not match deployment')
  if (f.deployment) {
    const registered = await readPlan(c, f, actor)
    if (!registered) {
      const probe = await launchIx(c, f)
      const table = {
        key: pk(c.program),
        state: { addresses: tableKeys(probe, f.owner, f.mint) },
      }
      compile(probe, f.owner, { blockhash: String(SystemProgram.programId) }, [
        table,
      ])
      return unsigned(
        await campaignIx(c, f, actor, 'register'),
        actor,
        [],
        'Register immutable plan',
        { mintSigner: true },
      )
    }
    if (!registered.match || registered.cancelled || registered.launched)
      throw Error('Plan mismatch, cancelled or already activated')
  }
  const ix = await launchIx(c, f),
    user = pk(actor),
    addresses = tableKeys(ix, user, f.mint)

  // Check the complete launch, including fees, before paying for a lookup table.
  compile(ix, actor, { blockhash: String(SystemProgram.programId) }, [
    { key: pk(c.program), state: { addresses } },
  ])
  const table = f.alt
    ? (await conn.getAddressLookupTable(pk(f.alt))).value
    : null
  if (table && (!table.isActive() || !table.state.authority?.equals(user)))
    throw Error('Invalid lookup table')
  const missing = addresses.filter(
    (k) => !table?.state.addresses.some((a) => a.equals(k)),
  )
  if (missing.length) {
    let key = table?.key,
      batch = []
    if (!key) {
      const slot = await conn.getSlot('finalized')
      if (f.alt && slot - f.altSlot < 400)
        throw Error('Waiting for lookup table finalization. Retry in a moment.')
      const [create, addr] = ALT.createLookupTable({
        authority: user,
        payer: user,
        recentSlot: slot,
      })
      key = addr
      batch.push(create)
    }
    batch.push(
      ALT.extendLookupTable({
        payer: user,
        authority: user,
        lookupTable: key,
        addresses: missing.slice(0, 26),
      }),
    )
    const rent = await conn.getMinimumBalanceForRentExemption(
      56 + addresses.length * 32,
    )
    return unsigned(
      batch,
      actor,
      [],
      table ? 'Extend lookup table' : 'Prepare lookup table',
      { alt: String(key), rent, altSlot: await conn.getSlot('finalized') },
    )
  }
  if ((await conn.getSlot('finalized')) <= table.state.lastExtendedSlot)
    throw Error('Lookup table warming up. Retry next slot.')
  return unsigned(ix, actor, [table], 'Atomic launch', { launch: true })
}
