import { test } from 'node:test'
import assert from 'node:assert/strict'
import { creationDates } from '../market-feed.mjs'
import { MarketRow } from '../market-board.mjs'
const t = 1700000040
const item = {
  time: t * 1000,
  pair: 'test',
  volume: 300,
  mc: 1000,
  change: 20,
  txns: { h1: { change: 25 }, m5: { change: 0 } },
}
test('one confirmed fill per event, out-of-order volume without rewinding cap, rolling volume rebased', () => {
  const row = new MarketRow(item)
  const tick = { key: 'trade-1', cap: 1100, t: t + 2, sol: 0.1 }
  assert.equal(row.add(tick, 100), true)
  assert.equal(row.add(tick, 100), false)
  assert.equal(
    row.add({ ...tick, key: 'trade-2', cap: 990, t: t + 1 }, 100),
    true,
  )
  row.refresh({ ...item, time: (t + 15) * 1000 })
  let view = row.view()
  assert.equal(view.volume, 320)
  assert.equal(view.mc, 1100)
  assert.equal(view.change, 32)
  assert.deepEqual(view.changes, { m5: 10, h1: 37.5, h6: null, h24: 32 })
  assert.equal(view.last, t + 2)
  row.refresh({ ...item, volume: 317, time: (t + 30) * 1000 })
  assert.equal(row.view().volume, 317)
})
test('board updates contain quotes only, without candle history', () => {
  const row = new MarketRow(item)
  assert.deepEqual(Object.keys(row.view()).sort(), [
    'change',
    'changes',
    'last',
    'mc',
    'pair',
    'volume',
    'volumes',
  ])
})
test('missing data stays missing', () => {
  const row = new MarketRow({ ...item, mc: null, volume: null, change: null })
  assert.equal(row.add({ key: 'no_usd', cap: null, sol: 1, t }, null), false)
  const view = row.view()
  assert.equal(view.mc, null)
  assert.equal(view.volume, null)
  assert.equal(view.change, null)
})

test('token creation uses matching mint, rejects unknown and future dates', () => {
  const mint = 'test',
    date = '2025-01-01T01:55:00Z'
  const dates = creationDates(
    [
      { id: mint, createdAt: date },
      { id: 'other', createdAt: date },
      { id: 'unknown', createdAt: 'invalid' },
      { id: 'future', createdAt: '2050-01-01T00:00:00Z' },
    ],
    new Set([mint, 'unknown', 'future']),
    Date.parse('2026-01-01'),
  )
  assert.deepEqual([...dates], [[mint, Date.parse(date)]])
})
test('live windows stay relative to the latest snapshot and retain missing data', () => {
  const row = new MarketRow({
    ...item,
    txns: {
      m5: { change: -20 },
      h1: { change: 0 },
      h6: { change: 50 },
      h24: { change: 20 },
    },
  })
  for (const cap of [1100, 1200])
    row.add({ key: String(cap), cap, t: t + 1, sol: 1 }, 100)
  assert.deepEqual(row.view().changes, { m5: -4, h1: 20, h6: 80, h24: 44 })
  row.refresh({ ...item, time: (t + 10) * 1000, mc: 1200 })
  assert.deepEqual(row.view().changes, { m5: 0, h1: 25, h6: null, h24: 20 })
})

test('live volume tracks each period separately, including zero and missing snapshots', () => {
  const base = {
    ...item,
    txns: { m5: { volume: 0 }, h1: { volume: 60 }, h6: { volume: null } },
  }
  const row = new MarketRow(base)
  const tick = { key: 'fill', cap: 1000, t: t + 2, sol: 0.1 }
  row.add(tick, 100)
  row.add(tick, 100)
  assert.deepEqual(row.view().volumes, { m5: 10, h1: 70, h6: null, h24: 310 })
  row.refresh({
    ...base,
    time: (t + 18) * 1000,
    txns: { ...base.txns, h1: { volume: 68 } },
  })
  assert.deepEqual(row.view().volumes, { m5: 10, h1: 68, h6: null, h24: 310 })
  row.add({ ...tick, t: t + 302, key: 'second' }, 100)
  assert.deepEqual(row.view().volumes, { m5: 10, h1: 78, h6: null, h24: 320 })
})
