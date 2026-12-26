import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ceiling,
  estimateDeployment,
  launchBudget,
} from '../ops/deploy-cost.mjs'

const bytes = 217248
const rent = Object.fromEntries(
  [0, 16, 36, 728, bytes + 37, bytes + 45].map((n) => [n, (n + 128) * 2575]),
)
test('deployment reuses the loader buffer and includes the full program reserve once', () => {
  const result = estimateDeployment(bytes, rent, 5000)
  assert.equal(result.writes, 248)
  assert.equal(result.transactions, 250)
  assert.equal(result.tips, 250000000)
  assert.equal(result.priority, 25000000)
  assert.equal(result.reserve, 560281375)
  assert.equal(result.temporaryBuffer, 559838475)
  assert.equal(result.estimate, 836536375)
  assert.equal(result.overBy, result.estimate - ceiling)
  assert.equal(result.reserveExceedsCeiling, true)
  const start = launchBudget(result, rent, 0)
  assert.equal(start.subtotal, 839440975)
  assert.equal(start.shortfall, start.subtotal - ceiling)
  assert.equal(launchBudget(result, rent, rent[0]).platformTopUp, 0)
})
test('missing or imprecise cost data cannot pass a budget check', () => {
  for (const fee of [null, NaN, -1, 0, 1.5, Number.MAX_SAFE_INTEGER])
    assert.throws(() => estimateDeployment(bytes, rent, fee))
  assert.throws(() => estimateDeployment(bytes, {}, 5000))
  assert.throws(() => launchBudget({ estimate: 1 }, rent, -1))
})
