// Restore the exact public programs used by the offline bank. Never replace
// existing files or accept an upgraded program as the original fixture.
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { PublicKey } from '@solana/web3.js'
import { readConnection } from '../rpc.mjs'

const snapshot = JSON.parse(
  await readFile(new URL('snapshot.json', import.meta.url)),
)
const loader = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111')
const conn = readConnection()
for (const [id, expected] of Object.entries(snapshot.programs)) {
  const program = new PublicKey(id)
  const name = snapshot.accounts[id]
  if (![id + '.so', id + '-' + expected.deployed + '.so'].includes(name))
    throw Error('Unexpected fixture name for ' + id)
  const file = new URL(name, import.meta.url)
  const existing = await readFile(file).catch((err) => {
    if (err.code !== 'ENOENT') throw err
  })
  let bytes = existing
  if (!bytes) {
    const [address] = PublicKey.findProgramAddressSync(
      [program.toBuffer()],
      loader,
    )
    const data = await conn.getAccountInfo(address, 'finalized')
    if (
      !data?.owner.equals(loader) ||
      data.data.length <= 45 ||
      data.data.readUInt32LE(0) !== 3 ||
      data.data.readBigUInt64LE(4) !== BigInt(expected.deployed)
    )
      throw Error(
        'Expected archived deployment at slot ' +
          expected.deployed +
          ' for ' +
          id,
      )
    bytes = data.data.subarray(45)
  }
  if (createHash('sha256').update(bytes).digest('hex') !== expected.hash)
    throw Error('Snapshot hash mismatch for ' + id)
  if (!existing) await writeFile(file, bytes, { flag: 'wx' })
  console.log(existing ? 'Verified' : 'Restored', id)
}
