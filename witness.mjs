// Run separately at each witness. All dependencies and addresses here are
// trusted local configuration, never values provided by the payout operator.
import {
  buildSnapshot,
  checkCommitMessage,
  ctoAddress,
  decodeReserve,
} from './cto.mjs'
import { pk } from './engine.mjs'
import { assertNetwork } from './authority.mjs'
import { VersionedMessage } from '@solana/web3.js'
import { TOKEN_2022_PROGRAM_ID } from '@solana/spl-token'

export function witness({
  rpc,
  network,
  program,
  payer,
  attestors,
  actor,
  archive,
  sign,
  verifyProgram,
}) {
  if (!attestors.includes(actor) || new Set([payer, ...attestors]).size !== 3)
    throw Error('Unexpected witness set')
  return {
    async attest(bytes, request) {
      const { mint, manifest } = request
      if (
        request.program !== program ||
        request.network !== network ||
        request.actor !== actor ||
        !Number.isSafeInteger(manifest?.slot) ||
        manifest.slot <= 0 ||
        manifest.mint !== mint ||
        bytes.length > 1232
      )
        throw Error('Wrong witness request')
      await assertNetwork(rpc, network)
      const slot = manifest.slot
      const head = await rpc.getSlot('finalized')
      if (
        slot > head ||
        head - slot > 600 ||
        !(await verifyProgram(program, head))
      )
        throw Error('Untrusted program or slot')
      const message = Buffer.from(bytes)
      const hash = VersionedMessage.deserialize(message).recentBlockhash
      if (
        !(await rpc.isBlockhashValid(hash, { commitment: 'finalized' })).value
      )
        throw Error('Expired blockhash')
      const [snapshotTime, now, res, record] = await Promise.all([
        rpc.getBlockTime(slot),
        rpc.getBlockTime(head),
        rpc.getAccountInfo(ctoAddress(program, mint), {
          commitment: 'finalized',
          minContextSlot: head,
        }),
        archive(mint, slot),
      ])
      if (
        !record?.complete ||
        record.network !== network ||
        record.slot !== slot ||
        record.mint !== mint ||
        !record.mintAccount?.owner.equals(TOKEN_2022_PROGRAM_ID) ||
        record.mintAccount.data.length < 82 ||
        record.mintAccount.data[45] !== 1 ||
        !res ||
        res.data.length !== 208
      )
        throw Error('Incomplete historical state')
      const creator = String(pk(res.data.subarray(40, 72)))
      const reserve = decodeReserve(program, mint, res, creator)
      const scan = buildSnapshot(mint, creator, slot, record.accounts)
      const supply = record.mintAccount.data.readBigUInt64LE(36)
      if (
        !supply ||
        supply !==
          record.accounts.reduce(
            (n, x) => n + x.account.data.readBigUInt64LE(64),
            0n,
          )
      )
        throw Error('Missing token balances')
      checkCommitMessage(message, {
        program,
        payer,
        creator,
        mint,
        attestors,
        reserve,
        scan,
        now,
        snapshotTime,
      })
      return sign(message, { actor, mint, slot })
    },
  }
}
