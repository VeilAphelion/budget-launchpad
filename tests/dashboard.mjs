import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const port = Number(process.env.PORT)
assert(
  port === 39471 && process.env.TEST_DB === 'yes',
  'Use the isolated preview test server',
)
const url = 'http://127.0.0.1:' + port + '/'
const b = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
try {
  const p = await b.newPage({ reducedMotion: 'reduce' })
  p.setDefaultTimeout(5000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const list = await (await fetch(url + 'api/list')).json()
  assert.equal(list.config.network, false)
  const orbit = list.items.find(
    (x) => x.symbol === 'ORBT' && x.owner === list.config.owner,
  )
  await p.route('**/api/**', (route) => {
    if (
      route.request().method() === 'POST' &&
      !route.request().url().includes('/api/action/')
    ) {
      errors.push('Unexpected POST')
      return route.abort()
    }
    return route.continue()
  })
  await p.goto(url + '#dashboard')
  await p.waitForSelector('.pfIdentity')
  await p.fill('#pfSearch', 'not-a-token')
  await p.waitForSelector('#pfClear')
  assert.equal(await p.locator('[data-fee]').count(), 0)
  await p.click('#pfClear')
  await p.click('[data-sort=paid]')
  await p.click('#pfFilterToggle')
  await p.selectOption('#pfMarket', 'PumpSwap')
  await p.selectOption('#pfRule', { label: 'Salary' })
  await p.fill('#pfSearch', orbit.mint)
  await p.click('.pfRow')
  await p.waitForSelector('.pfIdentity')
  assert.match(await p.innerText('.pfIdentity'), /ORBT/)
  for (let width of [320, 390, 600, 768, 940, 960, 1024, 1360, 1920]) {
    await p.setViewportSize({ width, height: 860 })
    assert.equal(
      await p.evaluate(
        () => document.documentElement.scrollWidth - document.body.clientWidth,
      ),
      0,
      'width ' + width,
    )
  }
  await p.setViewportSize({ width: 390, height: 844 })
  await p.click('.pfTools summary')
  await p.click('[data-fee=deposit]')
  await p.keyboard.press('Escape')
  await p.waitForSelector('#pfDialog', { state: 'hidden' })
  const token = async () =>
    await (await fetch(url + 'api/token/' + orbit.mint)).json()
  const before = await token()
  async function perform(action) {
    const pending = p.waitForResponse(
      (r) =>
        r.url().includes('/api/action/') && r.request().method() === 'POST',
    )
    await p.click('[data-fee=' + action + ']')
    await p.click('#pfDialog [type=submit]')
    const result = await pending
    assert(result.ok(), await result.text())
    await p.waitForSelector('.pfManage:not([inert]) .pfIdentity')
  }
  await perform('deposit')
  assert.equal((await token()).balance, before.balance + 1e9)
  await perform('run')
  const after = await token()
  assert.equal(after.balance, 0)
  assert.equal(after.events.length, before.events.length + 2)
  assert.equal(await p.isDisabled('[data-fee=run]'), true)
  await p.click('.pfActivity summary')
  assert.match(await p.innerText('#pfLog'), /Payout/)
  await perform('auto')
  assert.equal((await token()).auto, !before.auto)
  await perform('auto')
  assert.equal((await token()).auto, before.auto)
  await p.click('[data-view=all]')
  assert.match(await p.innerText('#pfLog'), /Launch/)
  await p.click('#reloadDesk')
  await p.waitForSelector('.pfManage:not([inert]) .pfIdentity')
  assert.equal(await p.inputValue('#pfSearch'), orbit.mint)
  await p.route('**/api/list', (route) =>
    route.fulfill({
      json: { ...list, config: { ...list.config, network: true } },
    }),
  )
  await p.reload()
  await p.waitForSelector('#pfConnect')
  assert.equal(await p.locator('.pfRow').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'Dashboard filters, 9 sizes, cancellation, test deposit, payout, zero balance, automation, history, refresh and disconnected wallet OK',
  )
} finally {
  await b.close()
}
