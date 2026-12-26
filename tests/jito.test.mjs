import { withFees } from '../fee-instructions.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  Keypair,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import bs58 from 'bs58'
import { mainnet } from '../authority.mjs'
import { createRelay, sendJito } from '../jito.mjs'
import { signViaJito } from '../wallet-send.js'
import { readRPC } from '../rpc.mjs'

function prepare() {
  const signer = Keypair.generate()
  const tx = new VersionedTransaction(
    new TransactionMessage({
      payerKey: signer.publicKey,
      recentBlockhash: Keypair.generate().publicKey.toString(),
      instructions: withFees(
        [
          SystemProgram.transfer({
            fromPubkey: signer.publicKey,
            toPubkey: Keypair.generate().publicKey,
            lamports: 1,
          }),
        ],
        signer.publicKey,
      ),
    }).compileToV0Message(),
  )
  const raw = () => Buffer.from(tx.serialize()).toString('base64')
  const unsigned = raw()
  tx.sign([signer])
  return { unsigned, raw: raw(), tx, signature: bs58.encode(tx.signatures[0]) }
}
test('wallet signs once, all eight Jito regions receive identical bytes, one matching reply is enough', async () => {
  const p = prepare(),
    urls = []
  const request = async (url, options) => {
    urls.push(url)
    assert.equal(options.redirect, 'error')
    assert.deepEqual(JSON.parse(options.body), {
      jsonrpc: '2.0',
      id: 1,
      method: 'sendTransaction',
      params: [p.raw, { encoding: 'base64' }],
    })
    return url.includes('tokyo')
      ? Response.json({ result: p.signature })
      : new Response(null, { status: 429 })
  }
  const relay = createRelay((raw, n) => sendJito(raw, n, request))
  const { ticket } = relay.issue({ raw: p.unsigned }, mainnet)
  const result = await signViaJito(
    { signTransaction: async () => p.tx },
    p.tx,
    ticket,
    (url, payload) => {
      assert.equal(url, 'jito')
      return relay.submit(payload)
    },
    () => true,
  )
  assert.equal(result.signature, p.signature)
  assert.deepEqual(
    urls,
    [
      'amsterdam',
      'dublin',
      'frankfurt',
      'london',
      'ny',
      'slc',
      'singapore',
      'tokyo',
    ].map(
      (region) =>
        'https://' +
        region +
        '.mainnet.block-engine.jito.wtf/api/v1/transactions',
    ),
  )
  await assert.rejects(relay.submit({ raw: p.raw, ticket }), /used/)
})
test('relay rejects altered messages, unsigned data and expired requests before transport', async () => {
  const p = prepare(),
    other = prepare()
  let count = 0
  const relay = createRelay(async () => {
    count++
  })
  const { ticket } = relay.issue({ raw: p.unsigned }, mainnet)
  await assert.rejects(relay.submit({ ticket, raw: other.raw }), /changed/)
  await assert.rejects(relay.submit({ ticket, raw: p.unsigned }), /signature/)
  const old = relay.issue({ raw: p.unsigned, expires: 1 }, mainnet)
  await assert.rejects(
    relay.submit({ ticket: old.ticket, raw: p.raw }),
    /Expired/,
  )
  assert.throws(
    () => relay.issue({ raw: p.unsigned }, 'anotherNetwork'),
    /mainnet/,
  )
  assert.equal(count, 0)
})
test('Jito failure or wrong signature never falls back to read RPC', async () => {
  const p = prepare()
  let count = 0
  await assert.rejects(
    sendJito(p.raw, mainnet, async () => {
      count++
      return Response.json({ result: 'unexpected' })
    }),
    /No Jito/,
  )
  assert.equal(count, 8)
  await assert.rejects(
    readRPC(
      {
        body: JSON.stringify([
          { method: 'getSlot' },
          { method: 'sendTransaction' },
        ]),
      },
      () => {
        count++
      },
    ),
    /cannot submit/,
  )
  assert.equal(count, 8)
})
test('changed wallet and sign-and-send-only providers cannot broadcast', async () => {
  const p = prepare(),
    bad = () => assert.fail('unexpected submission')
  let connected = true
  await assert.rejects(
    signViaJito(
      {
        signTransaction: async () => {
          connected = false
          return p.tx
        },
      },
      p.tx,
      'test',
      bad,
      () => connected,
    ),
    /changed/,
  )
  await assert.rejects(
    signViaJito({}, p.tx, 'test', bad, () => true),
    /signTransaction/,
  )
})

test('fee instructions enforce the exact priority, a single static Jito tip and the fee payer', () => {
  const relay = createRelay()
  const mutations = [
    (ix) => {
      ix.at(-3).data[1] ^= 1
    },
    (ix) => {
      ix.at(-2).data[1] ^= 1
    },
    (ix) => {
      ix.at(-1).data[4] ^= 1
    },
    (ix) => {
      ix.at(-1).accountKeyIndexes[1] = 0
    },
    (ix) => {
      ix.at(-1).accountKeyIndexes[0] = 1
    },
    (ix) => {
      ix.unshift(ix.at(-1))
    },
    (ix) => {
      ix.pop()
    },
  ]
  for (const change of mutations) {
    const { tx } = prepare()
    change(tx.message.compiledInstructions)
    assert.throws(
      () =>
        relay.issue(
          { raw: Buffer.from(tx.serialize()).toString('base64') },
          mainnet,
        ),
      /priority fee or Jito tip/,
    )
  }
})
