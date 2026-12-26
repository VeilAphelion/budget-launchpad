import { releaseIssues, checkIdentity } from './release-config.mjs'
import { checkBudgetMint } from './budget-mint.mjs'
import { bindBudgetMint } from './ops/budget-binding.mjs'
import { treasuryStatus } from './treasury.mjs'
import { configuredRPC, redact } from './rpc.mjs'
// Read only. Does not build, sign or submit transactions.
import { readFileSync } from 'node:fs'
import { PublicKey } from '@solana/web3.js'
import { conn, inspect, programIdentity, readSolUsd, SOL_USD_ACCOUNT } from './chain.mjs'
import { pk, hash } from './engine.mjs'
import { assertNetwork, mainnet } from './authority.mjs'
import { blockTax } from './deployment.mjs'
const bytes = readFileSync('budget.so')
const e = { ...process.env }
const report = {
  readOnly: true,
  digest: hash(bytes),
  size: bytes.length,
  checks: {},
  unverified: [],
}
const check = async (label, f) => {
  try {
    const value = await f()
    if (!value) throw Error('Unavailable or mismatch')
    report.checks[label] = value
  } catch (err) {
    report.unverified.push(label)
    report.checks[label] = redact(err.message)
  }
}
const files = ['pump', 'pump_fees', 'pump_amm']
const idls = files.map((name) =>
  JSON.parse(readFileSync('idl/' + name + '.json')),
)
const bank = JSON.parse(readFileSync('bank/snapshot.json'))
const snapshot = bank.programs
const programs = [...new Set([...idls.map((idl) => idl.address), ...Object.keys(snapshot)])]
for (const id of programs)
  await check(
    'fixture ' + id,
    () =>
      hash(readFileSync('bank/' + bank.accounts[id])) === snapshot[id].hash,
  )
await check(
  'Matching VM binary',
  () => hash(readFileSync('bank/budget.so')) === report.digest,
)
if (process.argv.includes('--rpc')) {
  await check('Genesis', () => assertNetwork(conn, e.SOLANA_GENESIS || mainnet))
  if (report.checks.Genesis === (e.SOLANA_GENESIS || mainnet)) {
    await check('Finalized slot', () => conn.getSlot())
    await check('SOL treasury', async () => {
      const status = await treasuryStatus(conn)
      if (status.balance < status.minimum)
        report.unverified.push('Treasury below minimum balance')
      return status
    })
    if (e.BUDGET_DEV_WALLET)
      await check('Developer launch and permanent route', async () => {
        e.BUDGET_MINT = await bindBudgetMint(e, conn, inspect)
        return e.BUDGET_MINT
      })
    if (e.BUDGET_MINT)
      await check('Holders mint', () => checkBudgetMint(conn, e.BUDGET_MINT))
    await check('Pyth SOL/USD', async () =>
      readSolUsd(await conn.getAccountInfo(SOL_USD_ACCOUNT)),
    )
    await check('Block zero bps', async () => ({
      bps: await blockTax('11111111111111111111111111111111'),
    }))
    await check('Rent in lamports', async () => {
      const entries = []
      for (const n of [728, 1056, 192, 208, 920, bytes.length + 45, 36])
        entries.push([n, await conn.getMinimumBalanceForRentExemption(n)])
      return Object.fromEntries(entries)
    })
    const loader = pk('BPFLoaderUpgradeab1e11111111111111111111111')
    await check('Pump program versions', async () => {
      const keys = programs.map((id) => pk(id))
      const pds = keys.map(
        (k) => PublicKey.findProgramAddressSync([k.toBuffer()], loader)[0],
      )
      const infos = await conn.getMultipleAccountsInfo([...keys, ...pds], {
        dataSlice: { offset: 0, length: 45 },
        commitment: 'finalized',
      })
      return Object.fromEntries(
        keys.map((k, i) => {
          const pr = infos[i],
            data = infos[i + keys.length]
          if (
            !pr?.executable ||
            !pr.owner.equals(loader) ||
            !pr.data.subarray(4, 36).equals(pds[i].toBuffer()) ||
            !data?.owner.equals(loader) ||
            data.data.readUInt32LE(0) !== 3
          )
            throw Error('Program identity mismatch ' + k)
          const slot = Number(data.data.readBigUInt64LE(4))
          if (slot !== snapshot[k].deployed)
            throw Error(
              'Refresh the local program fixture ' + k + ' at ' + slot,
            )
          return [k, slot]
        }),
      )
    })
    for (const [i, name] of files.entries())
      await check(name + ' IDL', async () => {
        const x = await fetch(
          'https://raw.githubusercontent.com/pump-fun/pump-public-docs/main/idl/' +
            name +
            '.json',
          { signal: AbortSignal.timeout(12000) },
        )
        return (
          x.ok && JSON.stringify(await x.json()) === JSON.stringify(idls[i])
        )
      })
    if (e.PROGRAM_ID)
      await check('BUDGET program', async () => {
        const x = await programIdentity(e.PROGRAM_ID)
        return checkIdentity(x, e) && x
      })
  }
}
report.unverified.push(...releaseIssues(e, bytes, { operator: true }))
if (!configuredRPC) report.unverified.push('HELIUS_KEY not configured')
if (e.CTO_SNAPSHOT_A && e.CTO_SNAPSHOT_B)
  await check(
    'Independent CTO witnesses',
    () =>
      e.CTO_SNAPSHOT_A !== e.CTO_SNAPSHOT_B &&
      [e.CTO_SNAPSHOT_A, e.CTO_SNAPSHOT_B].every(
        (k) =>
          PublicKey.isOnCurve(pk(k).toBytes()) &&
          bytes.includes(pk(k).toBuffer()) &&
          ![
            'HN2kDq1Q2wq8JetvxcrSKGRUFAbN93X8Bgq1ZETTFSZ3',
            '9Q51sUGmeAnvfYJshWoskbpBG8Pc7wnEFRv6XuvEVxNN',
          ].includes(k),
      ),
  )
if (
  [
    'HCVekNLcSj651gxBtWFN3mfT7EVF1qwqx6f7b82hV7LX',
    'JBxao2jJwGmt2shtqWzCuA4aGdP5PcA3j6iQe935yEa2',
  ].includes(e.PROGRAM_ID)
)
  report.unverified.push('Local VM identity forbidden in production')
if (!e.PINATA_JWT)
  report.metadata = 'Supply a permanent HTTPS URI or configure IPFS'
if (!e.BUDGET_MINT) report.optionalToken = 'Disabled'
if (e.MODE !== 'wallet' || e.TEST_DB === 'yes')
  report.unverified.push('Production wallet mode required')
if (!process.argv.includes('--rpc'))
  report.unverified.push('RPC checks skipped')
report.technicalChecks = report.unverified.length ? 'INCOMPLETE' : 'PASS'
report.outsideScope = [
  'Independent review',
  'Real wallet acceptance',
  'Governance of upgrade authority',
  'Production signing service',
]
report.release = report.unverified.length
  ? 'NOT CLEARED FOR LIVE FUNDS'
  : 'Technical checks only. Independent review still required.'
console.log(JSON.stringify(report, null, 2))
if (process.argv.includes('--strict') && report.unverified.length)
  process.exitCode = 1
