import test from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { pk } from '../engine.mjs'
import { passport } from '../passport.mjs'
process.env.TEST_DB = 'yes'
const { profile, link } = await import('../reputation.mjs')
test('Profile needs signatures from both wallets over the exact same addresses', async () => {
  const keys = await Promise.all(
    [1, 2, 3].map(() =>
      webcrypto.subtle.generateKey('Ed25519', false, ['sign', 'verify']),
    ),
  )
  const addresses = await Promise.all(
    keys.map(async (k) =>
      String(
        pk(
          new Uint8Array(await webcrypto.subtle.exportKey('raw', k.publicKey)),
        ),
      ),
    ),
  )
  const stranger = addresses.pop()
  const text =
    'BUDGET / Solana / public developer link / v1\n' + addresses.join('\n')
  const signatures = await Promise.all(
    keys
      .slice(0, 2)
      .map(async (k) =>
        Buffer.from(
          await webcrypto.subtle.sign(
            'Ed25519',
            k.privateKey,
            Buffer.from(text),
          ),
        ).toString('base64'),
      ),
  )
  await assert.rejects(
    link({ addresses, signatures: [signatures[0], signatures[0]] }),
  )
  await assert.rejects(
    link({ addresses: [addresses[0], stranger], signatures }),
  )
  await link({ addresses, signatures })
  assert.deepEqual(profile([], addresses[0], true).wallets, addresses)
  assert.deepEqual(profile([], stranger, true).wallets, [stranger])
})
test('Unconfirmed drafts are excluded from wallet history', () => {
  const info = profile([{ owner: 'draft' }], 'draft', true)
  assert.equal(info.projects.length, 0)
})
