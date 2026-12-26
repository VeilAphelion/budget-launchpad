import { PublicKey } from '@solana/web3.js'
import * as pump from '@pump-fun/pump-sdk'
const sol = 'So11111111111111111111111111111111111111112'
const cache = new Map()
const pending = new Map()
const positive = (x) => Number.isFinite(x) && x > 0
async function get(url) {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(6500),
    redirect: 'error',
  })
  if (!r.ok) throw Error('Market source unavailable. Try again later.')
  return r.json()
}
// Display only. A terminal estimate is never an input to a payout condition.
export async function marketFeed(
  mint,
  interval = '15',
  quote = sol,
  expected = 'auto',
) {
  if (
    !['1', '5', '15', '60'].includes(interval) ||
    !['auto', 'pumpfun', 'pumpswap'].includes(expected)
  )
    throw Error('Invalid market request')
  const data = await minuteHistory(mint, quote, expected)
  return { ...data, interval, bars: groupMinutes(data.bars, Number(interval)) }
}
export function groupMinutes(samples, period) {
  const width = 60 * period
  const rows = []
  for (const [t, o, h, l, c, volume] of samples) {
    const start = Math.floor(t / width) * width
    const row = rows.at(-1)
    if (!row || row[0] !== start)
      rows.push(
        volume === undefined
          ? [start, o, h, l, c]
          : [start, o, h, l, c, volume],
      )
    else {
      row[2] = Math.max(h, row[2])
      row[3] = Math.min(l, row[3])
      row[4] = c
      if (volume !== undefined || row.length > 5)
        row[5] =
          Number.isFinite(volume) && Number.isFinite(row[5])
            ? row[5] + volume
            : null
    }
  }
  return rows.slice(-96)
}
async function minuteHistory(mint, quote, expected) {
  const pk = new PublicKey(mint)
  if (pk.toBase58() !== mint) throw Error('Invalid mint')
  const key = [mint, quote, expected].join(':')
  const item = cache.get(key)
  if (item && Date.now() - item.time < 58000) return item
  if (pending.has(key)) return pending.get(key)
  if (pending.size >= 6) throw Error('Chart service busy. Try again shortly.')
  const job = (async () => {
    const {
      pair,
      mc: cap,
      price,
      venue,
      symbol,
    } = await pairInfo(mint, quote, expected)
    if (!positive(price) || !positive(cap) || !positive(cap / price))
      throw Error('No market cap estimate available for this pair.')
    const candles = await get(
      'https://api.geckoterminal.com/api/v2/networks/solana/pools/' +
        pair +
        '/ohlcv/minute?aggregate=1&limit=1000&currency=usd&token=base',
    )
    if (
      candles.meta?.base?.address !== mint ||
      candles.meta?.quote?.address !== quote
    )
      throw Error('Candle market mismatch.')
    const samples = candles.data?.attributes?.ohlcv_list
    if (!Array.isArray(samples) || !samples.length)
      throw Error('No candles yet.')
    const bars = samples
      .slice(0, 1000)
      .map(([t, o, h, l, c, volume]) => {
        const values = [o, h, l, c].map((v) => Number(v) * (cap / price))
        if (
          !Number.isSafeInteger(t) ||
          t < 1 ||
          t > Date.now() / 1000 + 60 ||
          !values.every(positive) ||
          Math.max(...values) !== values[1] ||
          Math.min(...values) !== values[2]
        )
          throw Error('Incomplete candle data.')
        // Volume is already denominated in USD. Only OHLC is scaled to cap.
        return [
          t,
          ...values,
          Number.isFinite(volume) && volume >= 0 ? volume : null,
        ]
      })
      .sort((a, b) => a[0] - b[0])
    const data = {
      mint,
      quote,
      pair,
      cap,
      venue,
      symbol,
      bars,
      time: Date.now(),
    }
    if (cache.size >= 64) cache.delete(cache.keys().next().value)
    cache.set(key, data)
    return data
  })().catch((err) => {
    if (item && Date.now() - item.time < 600000) return { ...item, stale: true }
    throw err
  })
  pending.set(key, job)
  try {
    return await job
  } finally {
    pending.delete(key)
  }
}

let board,
  refreshing,
  profilesAt = 0,
  profiles = []
const detailCache = new Map()
function formatPair(p, quote = sol) {
  try {
    if (
      p.chainId !== 'solana' ||
      !['pumpfun', 'pumpswap'].includes(p.dexId) ||
      p.quoteToken?.address !== quote
    )
      return null
    const mint = p.baseToken.address,
      pk = new PublicKey(mint)
    if (
      pk.toBase58() !== mint ||
      p.pairAddress !==
        String(
          p.dexId === 'pumpfun'
            ? pump.bondingCurvePda(pk)
            : pump.canonicalPumpPoolPdaWithQuote(pk, new PublicKey(quote)),
        )
    )
      return null
    const num = (v) => (Number.isFinite(v) ? v : null)
    return {
      mint,
      pair: p.pairAddress,
      quote,
      price: num(Number(p.priceUsd)),
      mc: positive(p.marketCap) ? p.marketCap : null,
      name: String(p.baseToken.name).slice(0, 42),
      symbol: String(p.baseToken.symbol).slice(0, 16),
      venue: p.dexId === 'pumpswap' ? 'PumpSwap' : 'Pump.fun',
      dex: p.dexId,
      volume: num(p.volume?.h24),
      change: num(p.priceChange?.h24),
      liquidity: num(p.liquidity?.usd),
      txns: Object.fromEntries(
        ['m5', 'h1', 'h6', 'h24'].map((k) => [
          k,
          {
            buys: num(p.txns?.[k]?.buys),
            sells: num(p.txns?.[k]?.sells),
            change: num(p.priceChange?.[k]),
            volume: num(p.volume?.[k]),
          },
        ]),
      ),
      created: num(p.pairCreatedAt),
      logo: /^https:\/\/cdn\.dexscreener\.com\/cms\/images\/[\w-]+(\?|$)/.test(
        p.info?.imageUrl,
      )
        ? p.info.imageUrl
        : null,
      links: [...(p.info?.websites || []), ...(p.info?.socials || [])]
        .flatMap((l) => {
          try {
            const url = new URL(l.url)
            return url.protocol === 'https:' && !url.username && !url.password
              ? [[url.host, url.href]]
              : []
          } catch {
            return []
          }
        })
        .slice(0, 4),
      time: Date.now(),
    }
  } catch {
    return null
  }
}
export function pickMarkets(pairs, quote = sol) {
  const found = new Map()
  for (const pair of pairs) {
    const current = formatPair(pair, quote)
    if (current && (!found.has(current.mint) || current.dex === 'pumpswap'))
      found.set(current.mint, current)
  }
  return [...found.values()].sort((a, b) => (b.volume || 0) - (a.volume || 0))
}
// A PumpSwap pair can be much younger than its mint. Never substitute pairCreatedAt.
const mintDates = new Map()
export function creationDates(tokens, requested, now = Date.now()) {
  const dates = new Map()
  for (const token of tokens) {
    if (!requested.has(token?.id) || typeof token.createdAt !== 'string')
      continue
    const ms = Date.parse(token.createdAt)
    if (ms > 0 && ms <= now) dates.set(token.id, ms)
  }
  return dates
}
async function attachDates(rows) {
  const now = Date.now()
  const missing = new Set(
    rows
      .map((x) => x.mint)
      .filter((mint) => (mintDates.get(mint)?.until ?? 0) <= now),
  )
  if (missing.size) {
    let dates = new Map()
    try {
      const res = await fetch(
        'https://api.jup.ag/tokens/v2/search?query=' + [...missing].join(','),
        {
          headers: process.env.JUP_API_KEY
            ? { 'x-api-key': process.env.JUP_API_KEY }
            : {},
          signal: AbortSignal.timeout(2600),
          redirect: 'error',
        },
      )
      if (res.ok) dates = creationDates(await res.json(), missing)
    } catch {
      /* Sorting by cap and volume remains available if metadata is delayed. */
    }
    for (const mint of missing) {
      const date = dates.get(mint) ?? null
      mintDates.set(mint, { date, until: date ? Infinity : now + 60000 })
    }
    while (mintDates.size > 1024)
      mintDates.delete(mintDates.keys().next().value)
  }
  for (const row of rows)
    row.mintCreated = mintDates.get(row.mint)?.date ?? null
}
export async function markets() {
  if (board && Date.now() - board.time < 15000) return board
  if (refreshing) return refreshing
  refreshing = (async () => {
    const host = 'https://api.dexscreener.com/'
    const known = ['CJFoEkY1hMN4Am8ERgPdTCTuh81SVvn2VkcTgiBDpump']
    if (Date.now() - profilesAt > 90000) {
      const list = await get(host + 'token-profiles/latest/v1').catch(
        () => null,
      )
      if (Array.isArray(list)) {
        profiles = list
        profilesAt = Date.now()
      }
    }
    const addresses = [
      ...new Set([
        ...known,
        ...profiles
          .filter(
            (p) =>
              p.chainId === 'solana' &&
              /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(p.tokenAddress),
          )
          .map((p) => p.tokenAddress),
      ]),
    ].slice(0, 30)
    const rows = pickMarkets(
      await get(host + 'tokens/v1/solana/' + addresses.join(',')),
    ).filter((x) => addresses.includes(x.mint))
    if (!rows.length) throw Error('No indexed Pump markets are available.')
    await attachDates(rows)
    board = { items: rows, time: Date.now() }
    return board
  })()
  try {
    return await refreshing
  } finally {
    refreshing = null
  }
}
export async function pairInfo(mint, quote = sol, expected = 'auto') {
  if (
    !mint ||
    new PublicKey(mint).toBase58() !== mint ||
    !['pumpfun', 'pumpswap', 'auto'].includes(expected)
  )
    throw Error('Invalid mint or market.')
  const match = (x) =>
    x.mint === mint &&
    x.quote === quote &&
    (expected === 'auto' || x.dex === expected) &&
    Date.now() - x.time < 45000
  const recent = board?.items.find(match) ?? detailCache.get(mint)
  if (recent && match(recent)) return recent
  const rows = await get(
    'https://api.dexscreener.com/token-pairs/v1/solana/' + mint,
  )
  const result = pickMarkets(rows, quote).find(match)
  if (!result) throw Error('No matching Pump pair indexed yet.')
  if (detailCache.size >= 64)
    detailCache.delete(detailCache.keys().next().value)
  detailCache.set(mint, result)
  return result
}
