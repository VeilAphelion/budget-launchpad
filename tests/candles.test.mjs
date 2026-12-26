import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeCandles } from '../candles.js'
import { displayUnits, units } from '../order-review.js'
test('current candle changes on trades, next minute starts at the first real fill', () => {
  const cached = [[60, 101, 102, 98, 100]]
  const trades = [
    { t: 165, cap: 110 },
    { t: 145, cap: 90 },
    { t: 120, cap: 111 },
    { t: 116, cap: 95 },
    { t: 87, cap: 109 },
  ]
  assert.deepEqual(mergeCandles(cached, trades, 1), [
    [60, 101, 109, 95, 95],
    [120, 111, 111, 90, 110],
  ])
  assert.deepEqual(cached, [[60, 101, 102, 98, 100]])
})
test('newest fill wins on equal timestamps, no invented values for empty periods', () => {
  const trades = [
    { t: 3600, cap: 53 },
    { t: 3600, cap: 51 },
    { t: 1000, cap: null },
    { t: 602, cap: 50 },
  ]
  assert.deepEqual(mergeCandles([], trades, 5), [
    [600, 50, 50, 50, 50],
    [3600, 51, 53, 51, 53],
  ])
  assert.deepEqual(mergeCandles([], trades, 60), [
    [0, 50, 50, 50, 50],
    [3600, 51, 53, 51, 53],
  ])
})
test('wallet amounts keep exact precision', () => {
  for (const scale of [6, 9])
    for (const input of ['0', '0.000001', '1.237', '1000', '999999999.123456'])
      assert.equal(displayUnits(units(input, scale), scale), input)
  for (const value of ['0.00000001', '1e3', '-1', '50%'])
    assert.throws(() => units(value, 6))
})

import { groupMinutes } from '../market-feed.mjs'
import { participants } from '../desk.js'
test('wallet totals rank by observed SOL turnover and omit trades without a wallet', () => {
  const a = '1'.repeat(32),
    b = '2'.repeat(32)
  assert.deepEqual(
    participants([
      { wallet: a, side: 'buy', sol: 2 },
      { wallet: b, side: 'sell', sol: 5 },
      { wallet: a, side: 'sell', sol: 1 },
      { wallet: null, side: 'buy', sol: 17 },
    ]),
    [
      { key: b, buy: 0, sell: 5, count: 1 },
      { key: a, buy: 2, sell: 1, count: 2 },
    ],
  )
})
test('USD volume sums over the chosen interval and stays unknown if a sample is missing', () => {
  const samples = [
    [300, 2, 4, 1, 3, 125],
    [360, 3, 6, 2, 4, 50],
    [600, 4, 5, 3, 3, null],
  ]
  assert.deepEqual(groupMinutes(samples, 5), [
    [300, 2, 6, 1, 4, 175],
    [600, 4, 5, 3, 3, null],
  ])
  assert.equal(groupMinutes(samples, 15)[0][5], null)
})
test('minute history is grouped by UTC, with correct open, extremes and last close', () => {
  const input = [
    [300, 2, 4, 1, 3],
    [360, 3, 6, 2, 4],
    [600, 4, 5, 3, 3],
  ]
  assert.deepEqual(groupMinutes(input, 1), input)
  assert.deepEqual(groupMinutes(input, 5), [
    [300, 2, 6, 1, 4],
    [600, 4, 5, 3, 3],
  ])
  for (const period of [15, 60])
    assert.deepEqual(groupMinutes(input, period), [[0, 2, 6, 1, 3]])
})
