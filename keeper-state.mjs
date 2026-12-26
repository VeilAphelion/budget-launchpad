import { DatabaseSync } from 'node:sqlite'
import { verifiedSignature } from './authority.mjs'
import { verify } from './sandbox.mjs'
export async function eligibleLaunch(p, network, program) {
  if (
    !p?.launchSignature ||
    p.existing ||
    p.settings?.program !== program ||
    p.settings?.genesis !== network ||
    !p.author?.signature ||
    !p.author.text ||
    !p.messageHash ||
    !p.launchDigests?.includes(p.messageHash) ||
    !verify(p)
  )
    return false
  const lines = p.author.text.split('\n')
  if (
    ![
      'Network ' + network,
      'Program ' + program,
      'Owner ' + p.owner,
      'Mint ' + p.mint,
      'Terms SHA256 ' + p.author.digest,
    ].every((s) => lines.includes(s))
  )
    return false
  return verifiedSignature(p.owner, p.author.text, p.author.signature)
}
export function journal(path, limit, lamportLimit = null) {
  if (
    lamportLimit !== null &&
    (!Number.isSafeInteger(lamportLimit) || lamportLimit < 1)
  )
    throw Error('Invalid daily lamport budget')
  if (!Number.isSafeInteger(limit) || limit < 1)
    throw Error('Set a positive KEEPER_DAILY_TX_LIMIT')
  const db = new DatabaseSync(path, { timeout: 3500 })
  db.exec(`PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS operations(signature TEXT PRIMARY KEY,mint TEXT NOT NULL,action TEXT NOT NULL,lastHeight INTEGER NOT NULL,sent INTEGER NOT NULL,status TEXT NOT NULL);
 CREATE UNIQUE INDEX IF NOT EXISTS inflight ON operations(mint) WHERE status='pending';
 CREATE INDEX IF NOT EXISTS daily ON operations(sent);`)
  if (
    !db
      .prepare('PRAGMA table_info(operations)')
      .all()
      .some((x) => x.name === 'cost')
  )
    db.exec('ALTER TABLE operations ADD COLUMN cost INTEGER')
  const find = db.prepare(
    "SELECT * FROM operations WHERE mint=? AND status='pending'",
  )
  const finish = db.prepare(
    "UPDATE operations SET status=? WHERE signature=? AND status='pending'",
  )
  function usage(now = Date.now()) {
    const { sent, spent } = db
      .prepare(
        'SELECT COUNT(*) AS sent, COALESCE(SUM(COALESCE(cost, ?)),0) AS spent FROM operations WHERE sent>?',
      )
      .get(lamportLimit ?? 0, now - 86400000)
    return {
      sent,
      spent,
      remaining:
        lamportLimit === null ? null : Math.max(0, lamportLimit - spent),
      transactionsLeft: Math.max(0, limit - sent),
    }
  }
  function reserve(
    mint,
    action,
    signature,
    lastHeight,
    now = Date.now(),
    cost = null,
  ) {
    if (lamportLimit !== null && (!Number.isSafeInteger(cost) || cost <= 0))
      throw Error('Missing transaction cost')
    if (!Number.isSafeInteger(lastHeight) || lastHeight < 1)
      throw Error('Missing validity height')
    db.exec('BEGIN IMMEDIATE')
    try {
      if (find.get(mint)) throw Error('Previous transaction unresolved')
      const { sent, remaining } = usage(now)
      if (sent >= limit) throw Error('Daily operator transaction limit reached')
      if (lamportLimit !== null && cost > remaining)
        throw Error('Daily SOL budget reached')
      db.prepare(
        "INSERT INTO operations(signature,mint,action,lastHeight,sent,status,cost) VALUES(?,?,?,?,?,'pending',?)",
      ).run(signature, mint, action, lastHeight, now, cost)
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }
  async function reconcile(conn, mint) {
    const op = find.get(mint)
    if (!op) return 'idle'
    const get = async () =>
      (
        await conn.getSignatureStatuses([op.signature], {
          searchTransactionHistory: true,
        })
      ).value[0]
    let result = await get()
    if (!result && (await conn.getBlockHeight('finalized')) > op.lastHeight) {
      result = await get()
      if (!result) {
        finish.run('expired', op.signature)
        return 'expired'
      }
    }
    if (result?.confirmationStatus !== 'finalized') return 'pending'
    const state = result.err ? 'failed' : 'finalized'
    finish.run(state, op.signature)
    return state
  }
  return { reserve, reconcile, usage, close: () => db.close() }
}
export async function bounded(items, workers, task) {
  const work = items.values()
  await Promise.all(
    Array.from({ length: workers }, async () => {
      for (const item of work) await task(item)
    }),
  )
}
