import { fixtures } from './orders.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
try {
  const page = await browser.newPage({
    viewport: { width: 1350, height: 940 },
    reducedMotion: 'reduce',
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  let fixture = fixtures[0]
  const actor = fixture.req.actor
  await page.addInitScript((actor) => {
    localStorage.setItem('budget:chart', 'bars')
    window.prompted = 0
    window.solana = {
      publicKey: actor,
      connect: async () => ({ publicKey: actor }),
      signTransaction: async (tx) => {
        window.prompted++
        if (!tx.message) throw Error('No message')
        throw Object.assign(Error('Declined by test wallet'), { code: 4001 })
      },
    }
  }, actor)
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      op = new URL(req.url()).pathname.split('/')[2]
    const { asset, q } = fixture
    if (op === 'list') return route.continue()
    if (op === 'pair')
      return route.fulfill({
        json: {
          ...asset,
          name: 'Test token',
          symbol: 'TEST',
          mc: 12000,
          time: Date.now(),
          txns: {},
        },
      })
    if (op === 'asset') return route.fulfill({ json: asset })
    if (op === 'trade-quote') {
      const order = req.postDataJSON()
      assert.equal(order.actor, actor)
      assert.equal(order.side, fixture.req.side)
      assert.equal(order.tolerance, fixture.req.tolerance)
      return route.fulfill({
        json: { ...q, ticket: 'test-only', expires: Date.now() + 20000 },
      })
    }
    if (op === 'chart')
      return route.fulfill({
        json: { pair: asset.pair, bars: [[120, 10, 15, 9, 12]] },
      })
    return route.fulfill({ status: 204 })
  })
  page.setDefaultTimeout(4500)
  for (const item of fixtures) {
    fixture = item
    await page.goto('http://127.0.0.1:' + (process.env.PORT || '4195') + '/#market/' + item.req.mint)
    await page.reload()
    await page.waitForSelector('.externalTrade')
    await page.click('.tradeSubmit')
    await page.waitForSelector('.tradeBal .kv')
    await page.click(
      '.sides button:nth-child(' + (item.req.side === 'buy' ? 1 : 2) + ')',
    )
    await page.fill('#liveAmount', item.req.input)
    await page.fill('#limitPrice', item.req.tolerance)
    await page.click('.tradeSubmit')
    await page.waitForTimeout(220)
    console.log(
      item.req.venue,
      item.req.side,
      await page.innerText('.tradeStatus'),
    )
    const costs = await page.innerText('.quoteBox')
    for (const value of [
      '0.001 SOL',
      '0.0001 SOL',
      '0.000005 SOL',
      '0.001105 SOL',
    ])
      assert.ok(costs.includes(value), costs)
    if (item.req.side === 'sell' && BigInt(item.q.solDelta) <= 0n)
      assert.match(await page.innerText('.tradeStatus'), /fees exceed/)
    assert.equal(await page.evaluate(() => window.prompted), 0)
    assert.equal(
      await page.innerText('.tradeSubmit').then((s) => s.toLowerCase()),
      'confirm in wallet',
    )
    await page.click('.tradeSubmit')
    await page.waitForFunction(() =>
      document.querySelector('.tradeStatus').textContent.includes('declined'),
    )
    assert.equal(await page.evaluate(() => window.prompted), 1)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
