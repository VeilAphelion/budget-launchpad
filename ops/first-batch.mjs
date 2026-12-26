// Instruction builders only. There is no wallet, RPC sender or keeper hook here.
import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  SYSVAR_CLOCK_PUBKEY,
  SYSVAR_RENT_PUBKEY,
} from '@solana/web3.js'
import {
  NATIVE_MINT,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountInstruction,
  ASSOCIATED_TOKEN_PROGRAM_ID,
} from '@solana/spl-token'
import {
  PUMP_SDK,
  OnlinePumpSdk,
  creatorVaultPda,
  ammCreatorVaultPda,
  canonicalPumpPoolPda,
  PUMP_PROGRAM_ID,
} from '@pump-fun/pump-sdk'
import { PUMP_AMM_SDK } from '@pump-fun/pump-swap-sdk'
import { hash } from '../engine.mjs'
import { ceiling, estimateDeployment, writeSize } from './deploy-cost.mjs'
import { withFees } from '../fee-instructions.mjs'
import { TIP, PRIORITY } from '../fee-policy.js'

const loader = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111')
const meta = (pubkey, isWritable = false, isSigner = false) => ({
  pubkey,
  isWritable,
  isSigner,
})
const ix = (keys, data) =>
  new TransactionInstruction({ programId: loader, keys, data })

// The first launch uses a dedicated creator. Never pool other creators' income.
// Count only the selected mint's unswept, native SOL curve or pool fees.
export async function firstBatch(
  rpc,
  market,
  { mint, creator, program, code, digest, fee },
) {
  if (
    !Buffer.isBuffer(code) ||
    code.length < 64 ||
    code.readUInt32BE(0) !== 0x7f454c46 ||
    hash(code) !== digest
  )
    throw Error('Release binary mismatch')
  if (creator.equals(program) || creator.equals(mint) || program.equals(mint))
    throw Error('Expected distinct issuer, mint and program')
  const { a, bc, split, state, view, quote, poolData } = market
  if (
    !a.mint.equals(mint) ||
    !bc.creator.equals(creator) ||
    split ||
    state ||
    !quote.equals(NATIVE_MINT) ||
    view.program !== String(program) ||
    bc.isCashbackCoin ||
    bc.isMayhemMode ||
    bc.isHolderReward
  )
    throw Error('Expected an unlinked native BUDGET curve')
  if (
    bc.complete &&
    (!poolData ||
      !a.pool.equals(canonicalPumpPoolPda(mint)) ||
      !poolData.coinCreator.equals(creator) ||
      !poolData.baseMint.equals(mint) ||
      !poolData.quoteMint.equals(NATIVE_MINT) ||
      poolData.isCashbackCoin ||
      poolData.isMayhemMode ||
      poolData.isHolderReward)
  )
    throw Error('Waiting for the canonical native PumpSwap pool')
  const size = code.length
  const seed = 'bdgt-' + hash(mint.toBuffer()).slice(0, 27)
  const buffer = await PublicKey.createWithSeed(creator, seed, loader)
  const [data] = PublicKey.findProgramAddressSync([program.toBuffer()], loader)
  const authority = ammCreatorVaultPda(creator)
  const vaultAta = getAssociatedTokenAddressSync(NATIVE_MINT, authority, true)
  const creatorAta = getAssociatedTokenAddressSync(NATIVE_MINT, creator)
  const [live, staging, deployed, vault, amm, wsol] =
    await rpc.getMultipleAccountsInfo([
      program,
      buffer,
      data,
      creatorVaultPda(creator),
      vaultAta,
      creatorAta,
    ])
  if (live || staging || deployed) throw Error('Deployment already started')
  const rent = {}
  for (const n of [0, 36, 37 + size, 45 + size])
    rent[n] = await rpc.getMinimumBalanceForRentExemption(n)
  if (
    (!bc.complete &&
      vault &&
      (vault.lamports > rent[0] ||
        vault.data.length ||
        !vault.owner.equals(SystemProgram.programId))) ||
    (amm &&
      (!bc.complete ||
        !amm.owner.equals(TOKEN_PROGRAM_ID) ||
        amm.data.readBigUInt64LE(64))) ||
    wsol
  )
    throw Error('Use an isolated creator with no unrelated fee balances')
  const cost = estimateDeployment(size, rent, fee)
  const accrued = (
    bc.complete ? poolData.creatorFees : bc.creatorFee
  ).toNumber()
  if (!Number.isSafeInteger(accrued) || accrued < 0)
    throw Error('Invalid fee amount')
  const missing = Math.max(0, cost.estimate - accrued)
  const quoteOnly = { accrued, missing, cost, digest, buffer, data }
  if (missing) return quoteOnly
  const wallet = await rpc.getAccountInfo(creator)
  if (
    !wallet ||
    wallet.executable ||
    wallet.data.length ||
    !wallet.owner.equals(SystemProgram.programId) ||
    wallet.lamports > ceiling ||
    wallet.lamports <
      TIP +
        PRIORITY +
        fee +
        rent[0] +
        2 * (await rpc.getMinimumBalanceForRentExemption(165))
  )
    throw Error('Expected a dedicated low-balance launch wallet')
  const claim = bc.complete
    ? [
        await PUMP_SDK.sweepPoolCreatorFeeInstruction({
          mint,
          payer: creator,
          coinCreator: creator,
          quoteMint: NATIVE_MINT,
          quoteTokenProgram: TOKEN_PROGRAM_ID,
        }),
        // Fail atomically if a pre-existing wrapped SOL account would be closed.
        createAssociatedTokenAccountInstruction(
          creator,
          creatorAta,
          creator,
          NATIVE_MINT,
        ),
        ...(
          await PUMP_AMM_SDK.collectCoinCreatorFee(
            {
              coinCreator: creator,
              quoteMint: NATIVE_MINT,
              quoteTokenProgram: TOKEN_PROGRAM_ID,
              coinCreatorVaultAuthority: authority,
              coinCreatorVaultAta: vaultAta,
              coinCreatorTokenAccount: creatorAta,
              coinCreatorVaultAtaAccountInfo: amm,
              coinCreatorTokenAccountInfo: null,
            },
            creator,
          )
        ).filter((i) => !i.programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID)),
      ]
    : [
        await PUMP_SDK.sweepCreatorFeeInstruction({
          mint,
          payer: creator,
          creator,
          quoteMint: NATIVE_MINT,
          quoteTokenProgram: TOKEN_PROGRAM_ID,
        }),
        (
          await new OnlinePumpSdk(rpc).collectCoinCreatorFeeInstructions(
            creator,
            creator,
          )
        )[0],
      ]
  if (!bc.complete && !claim[1].programId.equals(PUMP_PROGRAM_ID))
    throw Error('Unexpected creator collection program')
  const fund = [
    ...claim,
    SystemProgram.createAccountWithSeed({
      fromPubkey: creator,
      basePubkey: creator,
      seed,
      newAccountPubkey: buffer,
      space: size + 37,
      lamports: cost.temporaryBuffer,
      programId: loader,
    }),
    ix([meta(buffer, true), meta(creator)], Buffer.alloc(4)),
  ]
  // Loader-v3 writes use a u32 offset followed by a length-prefixed byte slice.
  const writes = []
  for (let offset = 0; offset < size; offset += writeSize) {
    const chunk = code.subarray(offset, offset + writeSize)
    const header = Buffer.alloc(16)
    header.writeUInt32LE(1)
    header.writeUInt32LE(offset, 4)
    header.writeBigUInt64LE(BigInt(chunk.length), 8)
    writes.push(
      withFees(
        [
          ix(
            [meta(buffer, true), meta(creator, false, true)],
            Buffer.concat([header, chunk]),
          ),
        ],
        creator,
      ),
    )
  }
  const deploy = Buffer.alloc(12)
  deploy.writeUInt32LE(2)
  deploy.writeBigUInt64LE(BigInt(size), 4)
  const finish = [
    SystemProgram.createAccount({
      fromPubkey: creator,
      newAccountPubkey: program,
      lamports: cost.program,
      space: 36,
      programId: loader,
    }),
    ix(
      [
        meta(creator, true, true),
        meta(data, true),
        meta(program, true),
        meta(buffer, true),
        meta(SYSVAR_RENT_PUBKEY),
        meta(SYSVAR_CLOCK_PUBKEY),
        meta(SystemProgram.programId),
        meta(creator, false, true),
      ],
      deploy,
    ),
  ]
  return {
    ...quoteOnly,
    fund: withFees(fund, creator),
    writes,
    finish: withFees(finish, creator),
  }
}
