import { marketSocket } from './rpc.mjs'
import { PublicKey } from '@solana/web3.js'
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from '@solana/spl-token'
import { markets } from './market-feed.mjs'
import { ticks } from './live-stream.mjs'
import { rpc, mainnetOnly } from './live-chain.mjs'
import { SOL_USD_ACCOUNT, readSolUsd } from './chain.mjs'

// Display estimates only. Re-anchor to each changed DEX rolling volume.
// A repeat of the same cached DEX snapshot should not erase live fills.
const windows = { m5: 300, h1: 3600, h6: 21600, h24: 86400 }
const volumeAt = (x, k) =>
  x.txns?.[k]?.volume ?? (k === 'h24' ? x.volume : null)
export class MarketRow {
  seen = new Set()
  extra = Object.fromEntries(Object.keys(windows).map((k) => [k, new Map()]))
  last = 0
  constructor(x) {
    this.refresh(x)
  }
  refresh(x) {
    if (this.base && this.base.time >= x.time) return
    for (const [key, seconds] of Object.entries(windows)) {
      const pending = this.extra[key]
      if (
        !this.base ||
        volumeAt(this.base, key) !== volumeAt(x, key) ||
        x.time - this.base.time > 60000
      )
        pending.clear()
      else
        for (const t of pending.keys())
          if (t <= x.time / 1000 - seconds) pending.delete(t)
    }
    if (
      !this.last ||
      (x.time / 1000 - this.last > 45 &&
        (this.base.mc !== x.mc ||
          this.base.volume !== x.volume ||
          x.time - this.base.time > 60000))
    ) {
      this.mc = x.mc
    }
    this.base = x
  }
  add(tick, usd) {
    if (
      this.seen.has(tick.key) ||
      !(tick.cap > 0 && tick.sol > 0 && usd > 0) ||
      !Number.isSafeInteger(tick.t) ||
      tick.t < Math.floor(this.base.time / 1000) - 2
    )
      return false
    this.seen.add(tick.key)
    if (this.seen.size > 4096) this.seen.delete(this.seen.values().next().value)
    for (const pending of Object.values(this.extra))
      pending.set(tick.t, (pending.get(tick.t) ?? 0) + tick.sol * usd)
    if (tick.t >= this.last) {
      this.last = tick.t
      this.mc = tick.cap
    }
    return true
  }
  view() {
    const b = this.base
    const mc = this.mc
    // Reprice each DEX reference once from the snapshot, never from the last tick.
    const changes = {}
    const volumes = {}
    for (const k of Object.keys(windows)) {
      const baseVolume = volumeAt(b, k)
      volumes[k] = baseVolume
      if (baseVolume != null)
        for (const [t, amount] of this.extra[k])
          if (t > Math.max(this.last, b.time / 1000) - windows[k])
            volumes[k] += amount
      const pct = b.txns?.[k]?.change ?? (k === 'h24' ? b.change : null)
      changes[k] =
        pct == null
          ? null
          : b.mc > 0 && mc > 0 && mc !== b.mc
            ? ((100 + pct) * mc) / b.mc - 100
            : pct
    }
    return {
      pair: b.pair,
      mc,
      volume: volumes.h24,
      volumes,
      change: changes.h24,
      changes,
      last: this.last,
    }
  }
}
const clients = new Set(),
  rows = new Map(),
  dirty = new Set()
let ws,
  flushTimer,
  pollTimer,
  stopTimer,
  reconnectTimer,
  lastMessage = 0,
  stamp = 0,
  usd = 0,
  boardTime = 0,
  busy = false
const subscriptions = new Map()
const send = (res, data) => {
  if (res.destroyed || res.writableEnded) return
  if (res.writableLength > 512000) {
    res.end()
    return
  }
  res.write('data: ' + JSON.stringify(data) + '\n\n')
}
function status() {
  const active = Date.now() / 1000 - stamp < 60 && ws?.readyState === 1
  let count = 0
  if (active) for (const row of subscriptions.values()) if (row.supply) count++
  return { count, total: rows.size, time: boardTime }
}
function flush() {
  if (!dirty.size) return
  const data = { ...status(), updates: [...dirty].map((row) => row.view()) }
  dirty.clear()
  for (const res of clients) send(res, data)
}
function disconnect() {
  clearTimeout(reconnectTimer)
  const old = ws
  ws = null
  subscriptions.clear()
  old?.close()
}
function connect() {
  if (ws || !clients.size || !rows.size) return
  const socket = (ws = new WebSocket(marketSocket())),
    list = [...rows.values()]
  lastMessage = Date.now()
  socket.onopen = () => {
    let n = 0
    const subscribe = () => {
      if (ws !== socket || socket.readyState !== 1 || n >= list.length) return
      const pair = list[n++].base.pair
      socket.send(
        JSON.stringify({
          jsonrpc: '2.0',
          id: n,
          method: 'logsSubscribe',
          params: [{ mentions: [pair] }, { commitment: 'confirmed' }],
        }),
      )
      setTimeout(subscribe, 85)
    }
    subscribe()
  }
  socket.onmessage = (e) => {
    if (ws !== socket) return
    try {
      lastMessage = Date.now()
      const msg = JSON.parse(e.data)
      if (msg.id) {
        if (Number.isInteger(msg.result) && list[msg.id - 1]) {
          subscriptions.set(msg.result, list[msg.id - 1])
          dirty.add(list[msg.id - 1])
        }
        return
      }
      const row = subscriptions.get(msg.params?.subscription),
        v = msg.params?.result?.value
      if (!row?.supply || !v || v.err || Date.now() / 1000 - stamp >= 60) return
      for (const t of ticks(v.logs, v.signature, {
        ...row.base,
        supply: row.supply,
        solUsd: usd,
      }))
        if (row.add(t, usd)) dirty.add(row)
    } catch {}
  }
  socket.onclose = () => {
    if (ws !== socket) return
    disconnect()
    for (const row of rows.values()) dirty.add(row)
    if (clients.size) reconnectTimer = setTimeout(connect, 6000)
  }
  socket.onerror = () => socket.close()
}
async function poll() {
  if (busy || !clients.size) return
  busy = true
  try {
    const data = await markets().catch(() => null)
    if (!clients.size) return
    if (data && data.time !== boardTime) {
      const next = new Set(data.items.map((x) => x.pair))
      if (
        rows.size !== next.size ||
        [...rows.keys()].some((key) => !next.has(key))
      ) {
        disconnect()
        for (const key of rows.keys()) if (!next.has(key)) rows.delete(key)
        dirty.clear()
      }
      boardTime = data.time
      for (const x of data.items) {
        if (!rows.has(x.pair)) rows.set(x.pair, new MarketRow(x))
        else rows.get(x.pair).refresh(x)
      }
      for (const res of clients)
        send(res, {
          ...status(),
          items: data.items,
          updates: [...rows.values()].map((r) => r.view()),
        })
    }
    await mainnetOnly()
    const list = [...rows.values()]
    const [pyth, ...mints] = await rpc.getMultipleAccountsInfo([
      SOL_USD_ACCOUNT,
      ...list.map((r) => new PublicKey(r.base.mint)),
    ])
    const price = readSolUsd(pyth)
    if (price) {
      stamp = price.stamp
      usd = Number(pyth.data.readBigInt64LE(73)) / 1e8
    }
    for (const [i, m] of mints.entries()) {
      const row = list[i]
      row.supply =
        m &&
        !m.executable &&
        (m.owner.equals(TOKEN_PROGRAM_ID) ||
          m.owner.equals(TOKEN_2022_PROGRAM_ID)) &&
        m.data.length >= 82 &&
        m.data[44] === 6 &&
        m.data[45] === 1
          ? Number(m.data.readBigUInt64LE(36))
          : 0
    }
    if (
      ws &&
      (Date.now() - lastMessage > 60000 ||
        (ws.readyState === 1 && !subscriptions.size))
    )
      disconnect()
    connect()
  } catch {
  } finally {
    busy = false
    for (const res of clients) send(res, status())
  }
}
export function streamBoard(res) {
  if (res.destroyed) return
  clearTimeout(stopTimer)
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'X-Accel-Buffering': 'no',
    'Cache-Control': 'no-store',
  })
  clients.add(res)
  send(res, {
    ...status(),
    updates:
      Date.now() - boardTime < 45000
        ? [...rows.values()].map((row) => row.view())
        : [],
  })
  if (!pollTimer) {
    flushTimer = setInterval(flush, 350)
    pollTimer = setInterval(poll, 18000)
    poll()
  }
  res.once('close', () => {
    clients.delete(res)
    if (!clients.size)
      stopTimer = setTimeout(() => {
        disconnect()
        clearInterval(flushTimer)
        clearInterval(pollTimer)
        pollTimer = null
        dirty.clear()
      }, 3500)
  })
}
