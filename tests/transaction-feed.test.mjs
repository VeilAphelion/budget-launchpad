import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import bs58 from 'bs58'
import { createFeed } from '../transaction-feed.mjs'

test('one confirmed stream handles shared markets, loaded keys, ping, reconnect and cleanup', async () => {
  const opened = [],
    writes = [],
    received = [],
    states = []
  const watch = createFeed(() => {
    const call = new EventEmitter()
    call.write = (data) => writes.push(data)
    call.cancel = () => {
      call.closed = true
    }
    opened.push(call)
    return call
  })
  const a = Buffer.alloc(32, 1),
    b = Buffer.alloc(32, 2),
    sig = Buffer.alloc(64, 3)
  const one = bs58.encode(a),
    two = bs58.encode(b)
  const observer = {
    status: (on) => states.push(on),
    log: (account, v) => received.push([account, v.signature]),
  }
  const off = watch([one, two], observer)
  const stop = watch([two], observer)
  try {
    await delay(140)
    assert.equal(opened.length, 1)
    assert.deepEqual(writes[0], {
      transactions: {
        budget: { vote: false, failed: false, accountInclude: [one, two] },
      },
      commitment: 1,
    })
    const current = opened[0]
    current.emit('data', { ping: {} })
    assert.deepEqual(writes.at(-1), { ping: { id: 1 } })
    const emit = (meta = {}) =>
      current.emit('data', {
        transaction: {
          slot: '123',
          transaction: {
            signature: sig,
            transaction: { message: { accountKeys: [a] } },
            meta: {
              loadedWritableAddresses: [b, a],
              logMessages: ['record'],
              ...meta,
            },
          },
        },
      })
    emit({ err: Buffer.from([1]) })
    assert.equal(received.length, 0)
    emit()
    assert.deepEqual(
      received.map((x) => x[0]),
      [one, two, two],
    )
    assert.ok(received.every((x) => x[1] === bs58.encode(sig)))
    off()
    await delay(140)
    assert.deepEqual(writes.at(-2).transactions.budget.accountInclude, [two])
    current.emit('error', Error('disconnected'))
    assert.equal(states.at(-1), false)
    emit()
    assert.equal(received.length, 3)
    await delay(650)
    assert.equal(opened.length, 2)
    assert.deepEqual(writes.at(-2).transactions.budget.accountInclude, [two])
  } finally {
    off()
    stop()
  }
  assert.ok(opened.every((s) => s.closed))
})
