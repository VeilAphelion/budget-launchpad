import test from 'node:test'
import assert from 'node:assert/strict'
import bs58 from 'bs58'
import { TOKEN_2022_PROGRAM_ID } from '@solana/spl-token'
import { demo, pk } from '../engine.mjs'
import { mainnet } from '../authority.mjs'
import { SHARED_RETAIN, SHARED_FEES } from '../compatibility.mjs'
import { createdBy, nextMint } from '../next-mint.mjs'
import { bindBudgetMint } from '../ops/budget-binding.mjs'
import pump from '../idl/pump.json' with { type: 'json' }

const wallet = demo('wallet')
const mint = demo('primary')
function tx(
  slot,
  {
    user = wallet,
    creator = wallet,
    name = 'create_v2',
    signer = true,
    inner = false,
  } = {},
) {
  const ix = pump.instructions.find((i) => i.name === name)
  const text = Buffer.from([1, 0, 0, 0, 65])
  const create = {
    programId: pk(pump.address),
    accounts: ix.accounts.map((k) =>
      pk(k.name === 'user' ? user : k.name === 'mint' ? mint : demo('account')),
    ),
    data: bs58.encode(
      Buffer.concat([
        Buffer.from(ix.discriminator),
        text,
        text,
        text,
        pk(creator).toBuffer(),
        Buffer.alloc(6),
      ]),
    ),
  }
  return {
    slot,
    transaction: {
      signatures: [String(slot)],
      message: {
        accountKeys: [{ pubkey: pk(user), signer }],
        instructions: inner ? [{ programId: pk(demo('wrapper')) }] : [create],
      },
    },
    meta: {
      err: null,
      innerInstructions: inner ? [{ index: 0, instructions: [create] }] : [],
    },
  }
}
test('match a signed Pump create or create_v2 including CPI, ignoring unrelated creators and failed transactions', () => {
  for (const name of ['create', 'create_v2']) {
    for (const inner of [false, true])
      assert.equal(createdBy(tx(9, { name, inner }), wallet)[0].mint, mint)
  }
  for (const overrides of [
    { creator: demo('other') },
    { user: demo('other') },
    { signer: false },
  ])
    assert.deepEqual(createdBy(tx(9, overrides), wallet), [])
  const failed = tx(9)
  failed.meta.err = { InstructionError: 1 }
  assert.deepEqual(createdBy(failed, wallet), [])
})
test('wallet tracking chooses the first successful issue after the checkpoint, across pages', async () => {
  const rpc = {
    getSlot: async () => 200,
    getFirstAvailableBlock: async () => 1,
    getSignaturesForAddress: async (_, opts, commitment) => {
      assert.equal(commitment, 'finalized')
      return Array.from({ length: 100 }, (_, i) => {
        const slot = (opts.before ? 100 : 200) - i
        return { signature: String(slot), slot, err: slot === 99 ? {} : null }
      })
    },
    getParsedTransaction: async (sig) => tx(Number(sig)),
  }
  const { first, through } = await nextMint(rpc, wallet, 98)
  assert.equal(first.slot, 100)
  assert.equal(through, 200)
  rpc.getParsedTransaction = async () => null
  await assert.rejects(nextMint(rpc, wallet, 98), /Missing finalized/)
  rpc.getFirstAvailableBlock = async () => 105
  await assert.rejects(nextMint(rpc, wallet, 98), /archival/)
})
test('production binding checks the signed launch and a final verified route on the pinned release', async () => {
  const data = Buffer.alloc(82)
  data[44] = 6
  data[45] = 1
  data.writeBigUInt64LE(1000n, 36)
  const rpc = {
    getGenesisHash: async () => mainnet,
    getParsedTransaction: async () => tx(20),
    getAccountInfo: async () => ({ owner: TOKEN_2022_PROGRAM_ID, data }),
  }
  const load = () => ({
    wallet,
    start: 19,
    first: { mint, owner: wallet, slot: 20, signature: '20' },
  })
  const env = {
    BUDGET_DEV_WALLET: wallet,
    PROGRAM_ID: demo('program'),
    PLATFORM: demo('platform'),
    RELEASE_SHA256: 'code',
    UPGRADE_AUTHORITY: wallet,
  }
  const view = {
    full: true,
    revoked: true,
    state: {
      owner: wallet,
      terms: SHARED_RETAIN,
      platform: env.PLATFORM,
      platformBps: 500,
    },
    identity: { verified: true, hash: 'code', upgradeAuthority: wallet },
  }
  const bind = () => bindBudgetMint(env, rpc, async () => ({ view }), load)
  assert.equal(await bind(), mint)
  view.state.terms = SHARED_FEES
  await assert.rejects(bind(), /reserve/)
  view.state.terms = SHARED_RETAIN
  view.revoked = false
  await assert.rejects(bind(), /permanent/)
  env.BUDGET_MINT = demo('unrelated')
  await assert.rejects(bind(), /differs/)
})
