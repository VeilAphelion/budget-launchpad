import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { PublicKey } from '@solana/web3.js'
import { canonicalAddress } from './authority.mjs'
import { hash } from './engine.mjs'
import { dailyBudget } from './operator-budget.mjs'
import { platform } from './treasury.mjs'
import { remoteConfig } from './ops/remote.mjs'

export function releaseIssues(env, bytes, { operator = false } = {}) {
  const issues = []
  const add = (s) => issues.push(s)
  if (env.PLATFORM !== platform)
    add('Set the approved SOL treasury as PLATFORM')
  if (Number(env.BUDGET_RAW || 0) !== 0)
    add('SOL treasury cannot accept token payments')
  if (env.REQUIRE_HOLDERS === 'yes' && !env.BUDGET_MINT)
    add('Holders needs BUDGET_MINT')
  if (
    !env.PUBLIC_ORIGIN ||
    !/^https:\/\/[^/]+$/.test(env.PUBLIC_ORIGIN) ||
    URL.parse(env.PUBLIC_ORIGIN)?.origin !== env.PUBLIC_ORIGIN
  )
    add('Set an exact PUBLIC_ORIGIN over HTTPS')
  const keys = [
    'PROGRAM_ID',
    'PLATFORM',
    'ORACLE',
    'OPERATOR',
    'CTO_SNAPSHOT_A',
    'CTO_SNAPSHOT_B',
  ]
  const seen = new Set()
  for (const name of keys) {
    try {
      const key = env[name]
      if (
        !key ||
        String(new PublicKey(key)) !== key ||
        key === String(PublicKey.default)
      )
        throw Error()
      if (name !== 'PLATFORM' && name !== 'PROGRAM_ID') canonicalAddress(key)
      if (seen.has(key) && !(name === 'OPERATOR' && key === env.ORACLE))
        throw Error()
      seen.add(key)
      if (
        name.startsWith('CTO_') &&
        !bytes.includes(new PublicKey(key).toBuffer())
      )
        add('Rebuild with ' + name)
    } catch {
      add('Invalid or missing ' + name)
    }
  }
  if (
    [
      'HCVekNLcSj651gxBtWFN3mfT7EVF1qwqx6f7b82hV7LX',
      'JBxao2jJwGmt2shtqWzCuA4aGdP5PcA3j6iQe935yEa2',
    ].includes(env.PROGRAM_ID)
  )
    add('Use a production program identity')
  if (
    [env.CTO_SNAPSHOT_A, env.CTO_SNAPSHOT_B].some((k) =>
      [
        'HN2kDq1Q2wq8JetvxcrSKGRUFAbN93X8Bgq1ZETTFSZ3',
        '9Q51sUGmeAnvfYJshWoskbpBG8Pc7wnEFRv6XuvEVxNN',
      ].includes(k),
    )
  )
    add('Remove test witnesses')
  if (hash(bytes) !== env.RELEASE_SHA256) add('Pin reviewed RELEASE_SHA256')
  if (!env.UPGRADE_AUTHORITY) add('Pin UPGRADE_AUTHORITY or set immutable')
  else if (env.UPGRADE_AUTHORITY !== 'immutable') {
    try {
      if (
        String(new PublicKey(env.UPGRADE_AUTHORITY)) !== env.UPGRADE_AUTHORITY
      )
        throw Error()
    } catch {
      add('Invalid upgrade authority')
    }
  }
  if (operator) {
    if (
      env.SIGNER_MODULE &&
      resolve(env.SIGNER_MODULE) === resolve('ops/operator.mjs')
    ) {
      try {
        remoteConfig(env)
      } catch (err) {
        add(err.message)
      }
    }
    try {
      dailyBudget(env)
    } catch (err) {
      add(err.message)
    }
    const paths = new Set()
    for (const name of ['SIGNER_MODULE', 'CTO_MODULE_A', 'CTO_MODULE_B']) {
      const path = env[name] && resolve(env[name])
      if (!path || !existsSync(path) || paths.has(path))
        add('Missing or reused ' + name)
      paths.add(path)
    }
    if (
      !Number.isSafeInteger(+env.KEEPER_DAILY_TX_LIMIT) ||
      +env.KEEPER_DAILY_TX_LIMIT < 1
    )
      add('Set KEEPER_DAILY_TX_LIMIT')
    if (!env.KEEPER_MINTS) add('Missing keeper scope')
    for (const key of ['KEEPER_CTO', 'KEEPER_DELIVERY', 'KEEPER_SEND'])
      if (env[key] !== 'enabled') add(key + ' disabled')
  }
  return issues
}
export function checkIdentity(identity, e) {
  return (
    !!identity?.verified &&
    identity.hash === e.RELEASE_SHA256 &&
    (identity.upgradeAuthority ?? 'immutable') === e.UPGRADE_AUTHORITY
  )
}
