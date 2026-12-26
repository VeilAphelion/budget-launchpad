import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
try {
  const p = await browser.newPage({
    viewport: { width: 1480, height: 1024 },
    deviceScaleFactor: 0.8,
  })
  p.setDefaultTimeout(14500)
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log('page error', e.message)
  })
  p.on('response', (r) => {
    if (!r.ok() && r.url().includes('4195')) console.log(r.status(), r.url())
  })
  const url = 'http://127.0.0.1:4195/'
  await p.goto(url + '#index')
  await p.waitForSelector('.assetCell img')
  await p.waitForTimeout(1700)
  console.log(
    'logos',
    await p
      .locator('.marketIcon img')
      .evaluateAll((imgs) => imgs.filter((i) => i.naturalWidth).length),
  )
  await p.screenshot({ path: 'afterglow-preview/new-board.png' })
  await p.evaluate(
    () =>
      (location.hash = 'market/7Ss8wpsgMk9963sgtdRsSUfV4KorpNsR4g3rxkbnpump'),
  )
  await p.waitForSelector('.externalTrade')
  assert.equal(await p.getAttribute('[data-view=bars]', 'aria-pressed'), 'true')
  await p.click('[data-view=bars]')
  await p.waitForSelector('.graph rect')
  await p.waitForSelector('.prints .tradeRow')
  await p.waitForSelector('.tickerState.active')
  await p.click('.saveAsset')
  assert.equal(await p.getAttribute('.saveAsset', 'aria-pressed'), 'true')
  await p.click('.saveAsset')
  await p.click('.expandChart')
  assert.equal(await p.isVisible('.externalTrade'), false)
  await p.keyboard.press('Escape')
  assert.ok(await p.isVisible('.externalTrade'))
  await p.click('.pauseLog')
  const frozen = await p.locator('.prints').innerText()
  await p.selectOption('.tradeFilters select', 'buy')
  const sides = await p.locator('.prints .tradeRow b').allTextContents()
  assert.ok(sides.every((s) => s === 'buy'))
  await p.selectOption('.tradeFilters select', '')
  await p.click('[data-log=wallets]')
  await p.waitForSelector('.walletList .walletRow')
  await p.click('[data-log=info]')
  assert.match(await p.innerText('.marketDetails'), /7Ss8wpsg/)
  await p.click('[data-log=trades]')
  assert.equal(await p.innerText('.prints'), frozen)
  await p.click('.pauseLog')
  for (const period of ['m5', 'h1', 'h6', 'h24']) {
    await p.click('[data-span=' + period + ']')
    assert.equal(
      await p.getAttribute('[data-span=' + period + ']', 'aria-pressed'),
      'true',
    )
    assert.ok(
      (await p.innerText('.activitySummary')).includes(
        period.slice(1) + period[0],
      ),
    )
  }
  await p.click('[data-slip="0.5"]')
  assert.equal(await p.inputValue('#limitPrice'), '0.5')
  await p.click('.quickAmount button:nth-child(2)')
  assert.equal(await p.inputValue('#liveAmount'), '0.5')
  const preset = p.locator('.quickAmount button[aria-pressed=true]')
  assert.equal(await preset.textContent(), '0.5')
  await p.fill('#liveAmount', '0.75')
  assert.equal(await preset.count(), 0)
  await p.fill('#liveAmount', '0.5')
  assert.equal(await preset.textContent(), '0.5')
  await p.waitForTimeout(1450)
  console.log(
    'chart',
    await p.locator('.barLegend').innerText(),
    await p.locator('.tickerState').innerText(),
    await p.locator('.barNote').innerText(),
  )
  await p.screenshot({ path: 'afterglow-preview/terminal.png', fullPage: true })
  for (const width of [
    320, 375, 390, 480, 621, 768, 801, 920, 1001, 1024, 1440,
  ]) {
    await p.setViewportSize({ width, height: 920 })
    await p.waitForTimeout(250)
    const overflow = await p.evaluate(() => [
      document.documentElement.scrollWidth - document.body.clientWidth,
      ...Array.from(
        document.querySelectorAll(
          '.marketReadout,.tradeGrid,.tradeRow,.chartBody,.timeStats,.quoteBox,.liveTitle,.terminal,.kv,.orderBox,.assetCell,.slippage,.belowMarket,.flowBox,.permissions',
        ),
      )
        .filter((x) => x.scrollWidth > x.clientWidth + 3)
        .map((x) => x.className)
        .slice(0, 3),
    ])
    console.log(width, overflow)
    assert.deepEqual(overflow, [0])
    if (width === 390)
      await p.screenshot({
        path: 'afterglow-preview/terminal-mobile.png',
        fullPage: true,
      })
  }
  await p.click('.sides button:nth-child(2)')
  assert.equal(await preset.count(), 0)
  assert.equal(await p.inputValue('#liveAmount'), '')
  assert.match(await p.locator('label[for=liveAmount]').innerText(), /Sell/)
  for (const tf of [5, 15, 60, 1]) {
    await p.click('[data-period="' + tf + '"]')
    await p.waitForSelector('[data-period="' + tf + '"][aria-pressed=true]')
    await p.waitForTimeout(360)
  }
  console.log('end', await p.locator('.barLegend').innerText())
  await p.click('[data-view=dex]')
  await p.waitForSelector('.dexview iframe')
  await p.click('[data-view=bars]')
  await p.waitForSelector('.graph rect')
  assert.equal(await p.locator('.graph').count(), 1)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
