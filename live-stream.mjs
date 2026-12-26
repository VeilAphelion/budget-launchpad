import { marketSocket } from './rpc.mjs'
import { PublicKey } from '@solana/web3.js'
import {
  PUMP_AMM_PROGRAM_ID,
  PUMP_PROGRAM_ID,
  pumpIdl,
} from '@pump-fun/pump-sdk'
import { pumpAmmJson } from '@pump-fun/pump-swap-sdk'
import { rpc, mainnetOnly, readMarket } from './live-chain.mjs'
import { pairInfo } from './market-feed.mjs'
const routes = new Map()
const disc = (idl, name) =>
  Buffer.from(idl.events.find((e) => e.name === name).discriminator)
const buy = disc(pumpAmmJson, 'BuyEvent'),
  sell = disc(pumpAmmJson, 'SellEvent'),
  trade = disc(pumpIdl, 'TradeEvent')
const key = (raw, n) => new PublicKey(raw.subarray(n, n + 32)).toString()
export function ticks(logs, signature, m) {
  const events = [],
    stack = []
  const amm = m.venue === 'PumpSwap'
  const id = String(amm ? PUMP_AMM_PROGRAM_ID : PUMP_PROGRAM_ID)
  for (const [i, line] of logs.entries()) {
    const invoke = line.match(/^Program (\w+) invoke \[\d+\]$/)
    if (invoke) {
      stack.push(invoke[1])
      continue
    }
    if (/^Program \w+ (success|failed:)/.test(line)) {
      stack.pop()
      continue
    }
    if (stack.at(-1) !== id || !line.startsWith('Program data: ')) continue
    const data = Buffer.from(line.slice(14), 'base64')
    const tag = data.subarray(0, 8)
    if (
      amm
        ? data.length < 184 ||
          (!tag.equals(buy) && !tag.equals(sell)) ||
          key(data, 120) !== m.pair
        : data.length < 97 || !tag.equals(trade) || key(data, 8) !== m.mint
    )
      continue
    const t = Number(data.readBigInt64LE(amm ? 8 : 89))
    const qty = Number(data.readBigUInt64LE(amm ? 16 : 48)) / 1e6
    const sol = Number(data.readBigUInt64LE(amm ? 64 : 40)) / 1e9
    if (!(qty > 0 && sol > 0 && Number.isSafeInteger(t) && t > 0)) continue
    const cap = m.solUsd
      ? ((sol / qty) * m.solUsd * Number(m.supply)) / 1e6
      : null
    events.push({
      key: signature + '-' + i,
      signature,
      t,
      sol,
      qty,
      cap,
      side: (amm ? tag.equals(buy) : data[56]) ? 'buy' : 'sell',
      wallet: key(data, amm ? 152 : 57),
    })
  }
  return events
}
async function recent(m) {
  const url =
    'https://api.geckoterminal.com/api/v2/networks/solana/pools/' +
    m.pair +
    '/trades'
  const result = await fetch(url, {
    signal: AbortSignal.timeout(6000),
    redirect: 'error',
  })
  if (!result.ok) return []
  const rows = (await result.json()).data
  return rows.slice(0, 100).flatMap(({ attributes: a }, i) => {
    const b = a.kind === 'buy',
      base = b ? 'to' : 'from',
      quote = b ? 'from' : 'to'
    if (
      !['buy', 'sell'].includes(a.kind) ||
      a[base + '_token_address'] !== m.mint ||
      a[quote + '_token_address'] !==
        'So11111111111111111111111111111111111111112' ||
      a.is_anomalous ||
      !/^[a-zA-Z0-9]{80,90}$/.test(a.tx_hash)
    )
      return []
    const qty = +a[base + '_token_amount'],
      sol = +a[quote + '_token_amount'],
      t = Date.parse(a.block_timestamp) / 1000
    const cap = (+a['price_' + base + '_in_usd'] * Number(m.supply)) / 1e6
    if (!(qty > 0 && sol > 0 && t > 0 && cap > 0)) return []
    return [
      {
        t,
        cap,
        qty,
        sol,
        side: a.kind,
        signature: a.tx_hash,
        key: a.tx_hash + '-history' + i,
        wallet: a.tx_from_address,
      },
    ]
  })
}
function channel(mint, pair) {
  const clients = new Set(),
    rows = [],
    seen = new Set()
  let ws,
    timer,
    closed = false,
    market,
    state = 'Connecting',
    lastSol = 0,
    checking = false
  function send(client, msg) {
    if (!client.destroyed) client.write('data: ' + JSON.stringify(msg) + '\n\n')
  }
  function broadcast(msg) {
    for (const client of clients) send(client, msg)
  }
  function status(x) {
    state = x
    broadcast({ state })
  }
  function insert(events, history = false) {
    const before = history ? new Set(rows.map((x) => x.signature)) : null
    const added = events.filter(
      (e) => !seen.has(e.key) && !before?.has(e.signature),
    )
    if (!added.length) return
    for (const e of added) {
      seen.add(e.key)
      rows.push(e)
    }
    rows.sort((a, b) => b.t - a.t)
    if (rows.length > 220) for (const e of rows.splice(220)) seen.delete(e.key)
    broadcast({ trades: added })
  }
  async function refresh() {
    if (checking) return
    checking = true
    try {
      await mainnetOnly()
      const next = (await readMarket(rpc, mint, pair)).info
      market = next
      lastSol = Date.now()
      if (ws?.readyState === 1)
        status(next.solUsd ? 'Live' : 'USD price delayed')
      broadcast({ market })
    } finally {
      checking = false
    }
  }
  async function start() {
    try {
      await refresh()
      if (closed) return
      recent(market)
        .then((data) => insert(data, true))
        .catch(() => {})
      const socket = (ws = new WebSocket(marketSocket()))
      socket.onopen = () =>
        socket.send(
          JSON.stringify({
            id: 1,
            jsonrpc: '2.0',
            method: 'logsSubscribe',
            params: [{ mentions: [pair] }, { commitment: 'confirmed' }],
          }),
        )
      socket.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data)
          if (msg.error) {
            socket.close()
            return
          }
          if (msg.id === 1) {
            status(market.solUsd ? 'Live' : 'USD price delayed')
            return
          }
          const v = msg.params?.result?.value
          if (!v || v.err) return
          const safe =
            Date.now() - lastSol < 45000 ? market : { ...market, solUsd: null }
          insert(ticks(v.logs, v.signature, safe))
        } catch {}
      }
      socket.onclose = () => {
        if (!closed) {
          status('Reconnecting')
          timer = setTimeout(start, 4500)
        }
      }
      socket.onerror = () => socket.close()
    } catch {
      if (!closed) {
        status('Checking market')
        timer = setTimeout(start, 8000)
      }
    }
  }
  const pulse = setInterval(() => {
    if (closed) return
    for (const client of clients) client.write(': pulse\n\n')
    if (market && Date.now() - lastSol > 18000)
      refresh().catch(() => {
        status('Data delayed')
        ws?.close()
      })
  }, 12000)
  const stop = () => {
    if (clients.size || closed) return
    closed = true
    clearInterval(pulse)
    clearTimeout(timer)
    ws?.close()
    routes.delete(pair)
  }
  start()
  return {
    join(client) {
      clients.add(client)
      send(client, { state, market, trades: rows })
      client.once('close', () => {
        clients.delete(client)
        stop()
      })
      if (client.destroyed) {
        clients.delete(client)
        stop()
      }
    },
  }
}
export async function stream(mint, pair, res) {
  const p = await pairInfo(mint)
  if (p.pair !== pair) throw Error('Pair changed')
  if (res.destroyed) return
  if (!routes.has(pair)) {
    if (routes.size >= 12) throw Error('Market stream busy.')
    routes.set(pair, channel(mint, pair))
  }
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'X-Accel-Buffering': 'no',
    'Cache-Control': 'no-store',
  })
  routes.get(pair).join(res)
}
