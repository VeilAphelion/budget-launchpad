import { DatabaseSync, backup } from 'node:sqlite'
import {
  existsSync,
  readFileSync,
  mkdirSync,
  renameSync,
  copyFileSync,
  readdirSync,
} from 'node:fs'
import { join, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
export function registry(path, seed, { readOnly = false } = {}) {
  if (!readOnly) mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path, { readOnly, timeout: 3500 })
  if (!readOnly)
    db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS launches(mint TEXT PRIMARY KEY NOT NULL,position INTEGER NOT NULL,record TEXT NOT NULL CHECK(json_valid(record) AND json_extract(record,'$.mint') IS mint));
 CREATE TABLE IF NOT EXISTS revision(id INTEGER PRIMARY KEY CHECK(id=1), seq INTEGER NOT NULL);
 INSERT OR IGNORE INTO revision VALUES(1,0);`)
  const integrity = () => {
    if (db.prepare('PRAGMA quick_check').get().quick_check !== 'ok')
      throw Error('Database health check failed')
  }
  integrity()
  const seq = () => db.prepare('SELECT seq FROM revision WHERE id=1').get().seq
  let generation = seq()
  function list() {
    return db
      .prepare('SELECT record FROM launches ORDER BY position')
      .all()
      .map((x) => JSON.parse(x.record))
  }
  function save(items) {
    if (readOnly) throw Error('Read-only registry')
    db.exec('BEGIN IMMEDIATE')
    try {
      if (generation !== seq())
        throw Error('Registry changed in another process. Restart the writer.')
      const seen = new Set()
      const write = db.prepare(
        `INSERT INTO launches VALUES(?,?,?) ON CONFLICT(mint) DO UPDATE SET position=excluded.position, record=excluded.record WHERE record!=excluded.record OR position!=excluded.position`,
      )
      for (const [index, p] of items.entries()) {
        if (!p.mint || seen.has(p.mint))
          throw Error('Duplicate or missing mint')
        seen.add(p.mint)
        write.run(p.mint, index, JSON.stringify(p))
      }
      if (
        db.prepare('SELECT count(*) AS n FROM launches').get().n !== seen.size
      )
        throw Error('Refusing to drop launch records')
      db.exec('UPDATE revision SET seq=seq+1;COMMIT')
      generation++
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  if (!generation && !readOnly) save(seed?.() ?? [])
  return {
    list,
    save,
    close: () => db.close(),
    integrity,
    async snapshot(dest) {
      if (existsSync(dest)) throw Error('Backup already exists')
      const temp = dest + '.partial'
      await backup(db, temp)
      const verify = registry(temp, null, { readOnly: true })
      try {
        verify.list()
      } finally {
        verify.close()
      }
      renameSync(temp, dest)
    },
  }
}
export async function backupRegistry(dir, dest) {
  const store = registry(join(dir, 'wallet.sqlite'), null, { readOnly: true })
  try {
    mkdirSync(dest, { recursive: false })
    for (const folder of ['', 'cto']) {
      const src = join(dir, folder)
      if (!existsSync(src)) continue
      if (folder) mkdirSync(join(dest, folder))
      for (const f of readdirSync(src)) {
        if (
          folder
            ? /^v3-[a-zA-Z0-9]+-\d+-\d+\.json$/.test(f)
            : /^(?:[0-9a-f]{64}\.(?:png|webp|jpeg)|links\.json)$/.test(f)
        )
          copyFileSync(join(src, f), join(dest, folder, f))
      }
    }
    const journal = join(dir, 'operator.sqlite')
    if (existsSync(journal)) {
      const op = new DatabaseSync(journal, { readOnly: true, timeout: 3500 })
      try {
        await backup(op, join(dest, 'operator.sqlite'))
      } finally {
        op.close()
      }
      const snapshot = new DatabaseSync(join(dest, 'operator.sqlite'), {
        readOnly: true,
      })
      try {
        if (snapshot.prepare('PRAGMA quick_check').get().quick_check !== 'ok')
          throw Error('Invalid operator backup')
      } finally {
        snapshot.close()
      }
    }
    await store.snapshot(join(dest, 'wallet.sqlite'))
  } finally {
    store.close()
  }
}
export const openWallet = (file) =>
  registry(file.replace(/\.json$/, '.sqlite'), () =>
    existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [],
  )
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  mkdirSync('data/backups', { recursive: true })
  await backupRegistry('data', 'data/backups/' + Date.now())
  console.log('Verified wallet backup written')
}
