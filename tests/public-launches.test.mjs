import test from 'node:test'
import assert from 'node:assert/strict'
import {
  publishedLaunch,
  registryEntry,
  launchIndexer,
} from '../public-launches.mjs'
import { mainnet } from '../authority.mjs'
import { SHARED_FEES, SHARED_RETAIN } from '../compatibility.mjs'

const config = {
  network: true,
  genesis: mainnet,
  program: 'program',
  platform: 'platform',
}
const release = { RELEASE_SHA256: 'build', UPGRADE_AUTHORITY: 'authority' }
const record = {
  mint: 'mint',
  owner: 'issuer',
  author: { signature: 'signed' },
  settings: config,
  launchSignature: 'issued',
  messageHash: 'hash',
  vault: 'treasury',
  chain: {
    program: config.program,
    checkedAt: 1,
    full: true,
    atomic: true,
    ruleMatch: true,
    revoked: true,
    vault: 'treasury',
    shares: [['treasury', 10000]],
    state: {
      mint: 'mint',
      owner: 'issuer',
      terms: SHARED_FEES,
      platform: config.platform,
    },
    identity: { verified: true, hash: 'build', upgradeAuthority: 'authority' },
  },
}
const visible = (p) => publishedLaunch(p, config, release)
test('only finalized BUDGET launches appear on the public board', () => {
  assert.ok(visible(record))
  assert.ok(!publishedLaunch(record, { ...config, network: false }, release))
  const draft = { ...record, chain: undefined, launchSignature: undefined }
  assert.ok(registryEntry(draft, config))
  assert.ok(!visible(draft))
  for (const change of [
    { labId: 'fixture' },
    { simCto: true },
    { existing: true },
    { author: null },
    { settings: { ...config, genesis: 'other' } },
    { settings: null },
    { messageHash: null },
    { launchSignature: null },
    { deployment: {} },
    { deployment: {}, campaign: { launched: 123, cancelled: true } },
  ])
    assert.ok(!visible({ ...record, ...change }))
  for (const change of [
    { atomic: false },
    { ruleMatch: false },
    { full: false },
    { revoked: false },
    { shares: [['another', 10000]] },
    { shares: [['treasury', 9000]] },
    { identity: null },
    { program: 'other' },
    { state: null },
  ])
    assert.ok(!visible({ ...record, chain: { ...record.chain, ...change } }))
})

test('a linked mint must be the approved retained BUDGET issuance', () => {
  const primary = {
    ...record,
    existing: true,
    launchSignature: undefined,
    chain: {
      ...record.chain,
      atomic: false,
      state: { ...record.chain.state, terms: SHARED_RETAIN },
    },
  }
  assert.ok(!visible(primary))
  assert.ok(
    publishedLaunch(primary, { ...config, budgetMint: primary.mint }, release),
  )
})

test('confirmed events trigger verification only for saved launches, recovery survives a restart', async () => {
  const pending = {
    ...record,
    chain: null,
    launchSignature: null,
    messageHash: null,
    pendingIssue: { signature: 'issue' },
  }
  const draft = { ...pending, mint: 'draft', pendingIssue: null }
  const items = [pending, draft, { ...record, labId: 'old', mint: 'fixture' }]
  const attempts = []
  let time = 1
  const configIndex = {
    items,
    config,
    release,
    now: () => time,
    sync: async (p) => {
      attempts.push(p.mint)
      if (attempts.length === 1) throw Error('offline')
      if (attempts.length === 2) return
      Object.assign(p, record, { pendingIssue: null })
    },
  }
  const watch = launchIndexer(configIndex)
  await watch.notify('unrelated')
  assert.deepEqual(attempts, [])
  await watch.notify('issue')
  await watch.tick()
  assert.deepEqual(attempts, ['mint'])
  await launchIndexer(configIndex).tick()
  assert.equal(items.filter(visible).length, 0)
  time += 3000
  const restarted = launchIndexer(configIndex)
  await Promise.all([restarted.tick(), restarted.tick()])
  assert.deepEqual(attempts, ['mint', 'mint', 'mint'])
  assert.deepEqual(items.filter(visible), [pending])
  await restarted.tick()
  assert.equal(attempts.length, 3)
})
