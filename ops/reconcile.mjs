// Each witness rebuilds this instruction independently from finalized data.
// No inferred recipient, floating-point SOL conversion or automatic signing.
import bs58 from 'bs58'
import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
} from '@solana/web3.js'
import { PUMP_PROGRAM_ID } from '@pump-fun/pump-sdk'
import { NATIVE_MINT } from '@solana/spl-token'
import { addresses } from '../chain.mjs'
import { hash, pk, u } from '../engine.mjs'
import { assertNetwork } from '../authority.mjs'

export function recoveryInstruction(c, payer, mint, signature, amount) {
  const a = addresses(mint, c.program)
  const sig = bs58.decode(signature)
  if (
    sig.length !== 64 ||
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    c.witnesses?.length !== 2 ||
    String(c.witnesses[0]) === String(c.witnesses[1])
  )
    throw Error('Invalid distribution evidence')
  const digest = Buffer.from(hash(sig), 'hex')
  const [receipt] = PublicKey.findProgramAddressSync(
    [Buffer.from('budget-receipt'), digest],
    pk(c.program),
  )
  return new TransactionInstruction({
    programId: pk(c.program),
    keys: [
      payer,
      a.vault,
      a.curve,
      a.config,
      a.pool,
      a.treasury,
      receipt,
      SystemProgram.programId,
      ...c.witnesses,
    ].map((key, i) => ({
      pubkey: pk(key),
      isSigner: i === 0 || i >= 8,
      isWritable: [0, 1, 5, 6].includes(i),
    })),
    data: Buffer.concat([Buffer.from('BDGREC02'), u(amount), digest]),
  })
}

export async function reviewDirectDistribution(rpc, c, payer, mint, signature) {
  await assertNetwork(rpc)
  const a = addresses(mint, c.program)
  const tx = await rpc.getParsedTransaction(signature, {
    commitment: 'finalized',
    maxSupportedTransactionVersion: 0,
  })
  if (
    !tx?.meta ||
    tx.meta.err !== null ||
    tx.transaction.signatures[0] !== signature
  )
    throw Error('Missing finalized distribution')
  const msg = tx.transaction.message
  const position = msg.accountKeys.findIndex((k) => k.pubkey.equals(a.treasury))
  const uses = msg.instructions.filter((ix) =>
    ix.accounts?.some((key) => key.equals(a.treasury)),
  )
  const ix = uses[0]
  if (
    position < 0 ||
    uses.length !== 1 ||
    !ix.programId.equals(PUMP_PROGRAM_ID) ||
    ix.accounts.length !== 13 ||
    !ix.accounts[1].equals(pk(mint)) ||
    !ix.accounts[2].equals(a.curve) ||
    !ix.accounts[3].equals(a.config) ||
    !ix.accounts[9].equals(NATIVE_MINT) ||
    !ix.accounts[12].equals(a.treasury) ||
    !Buffer.from(bs58.decode(ix.data)).equals(
      Buffer.from([255, 203, 19, 79, 244, 68, 8, 159, 0]),
    ) ||
    msg.instructions.some(
      (k) =>
        k.parsed && JSON.stringify(k.parsed).includes(a.treasury.toBase58()),
    )
  )
    throw Error('Require one unambiguous direct Pump SOL distribution')
  const before = tx.meta.preBalances[position],
    after = tx.meta.postBalances[position]
  if (
    !Number.isSafeInteger(before) ||
    !Number.isSafeInteger(after) ||
    after <= before
  )
    throw Error('No exact positive treasury delta')
  return recoveryInstruction(c, payer, mint, signature, after - before)
}
