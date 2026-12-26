import assert from 'node:assert/strict'
if (process.env.TEST_DB !== 'yes' || !process.env.PORT)
  throw Error('Use the isolated test server')
// Accelerate only this test process and its isolated VM. No system clock changes.
const fast = process.env.FAST_LAB === 'yes'
if (fast) {
  const now = Date.now
  const epoch = now()
  Date.now = () => epoch + (now() - epoch) * 20
  const schedule = globalThis.setInterval
  globalThis.setInterval = (cb, ms, ...args) =>
    schedule(cb, ms === 12000 ? 600 : ms, ...args)
  process.env.MODE = 'sandbox'
  await import('../server.mjs')
}
const host = 'http://127.0.0.1:' + process.env.PORT
async function api(path, body) {
  const response = await fetch(
    host + '/api/' + path,
    body
      ? {
          method: 'POST',
          headers: { 'content-type': 'application/json', Origin: host },
          body: JSON.stringify(body),
        }
      : {},
  )
  const data = await response.json()
  if (!response.ok) throw Error(path + ' ' + data.error)
  return data
}
const { config } = await api('list')
assert.equal(config.network, false)

let token = await api('create', {
  name: 'Automatic buys',
  symbol: 'ABUY',
  kind: 'Public',
  mode: 'Zero Dev',
  devBps: 0,
  buyback: 1,
  window: 120,
  floor: 5000,
  deadlineLaunch: Math.floor(Date.now() / 1000) + 86400,
})
const act = async (action, actor, value) =>
  (token = await api('action/' + token.mint, {
    action,
    actor,
    value,
    seq: token.events.length,
  }))
await act('launch', config.owner, {})
await act('buy', config.voters[0], '55')
console.log('Trade done, pending fees', token.chain.pending, token.mint)
assert.ok(token.chain.pending > 110000000)
assert.equal(token.deployment.slip, 300)
let previous = ''
for (let i = 0; i < 64; i++) {
  await new Promise((resolve) => setTimeout(resolve, fast ? 250 : 5000))
  token = await api('token/' + token.mint)
  const { buyFund, lastBuyAt, repurchased, burned } = token.campaign
  const state = [
    token.events.at(-1).type,
    buyFund,
    token.campaign.last,
    lastBuyAt,
    repurchased,
  ].join(' ')
  if (state !== previous) console.log(state)
  previous = state
  if (lastBuyAt) {
    assert.ok(repurchased > 0)
    assert.equal(repurchased, burned)
    assert.equal(buyFund, 0)
    assert.equal(token.state.paid, 0)
    console.log('PASS automatic burn without manual calls')
    break
  }
}
assert.ok(token.campaign.lastBuyAt)
if (fast) process.exit(0)
