import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const origin = 'http://127.0.0.1:' + (process.env.PORT || 4195)
try {
  const p = await browser.newPage({
    viewport: { width: 1440, height: 1024 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('requestfailed', (r) => {
    if (r.isNavigationRequest()) console.log(r.url().slice(0, 130), r.failure())
  })
  p.on('console', (e) => {
    if (e.type() === 'error' && errors.length < 8)
      console.log(e.text().slice(0, 100))
  })
  await p.goto(origin + '/#index')
  await p.waitForSelector('a.liveRow')
  console.log('rows', await p.locator('a.liveRow').count())
  await p.screenshot({ path: 'afterglow-preview/live.png' })
  await p.fill('.feedTop input', 'CJFoEkY1hMN4Am8ERgPdTCTuh81SVvn2VkcTgiBDpump')
  await p.press('.feedTop input', 'Enter')
  await p.click('[data-view=dex]')
  await p.waitForSelector('.dexview iframe')
  assert.match(
    await p.getAttribute('iframe', 'src'),
    /CKCGrrwTopcoFbKcRYsHdg8MTimyef63xsdV2XNTDC3S/,
  )
  async function waitForChart() {
    const canvas = p
      .frameLocator('.dexview iframe')
      .frameLocator('iframe')
      .locator('canvas:visible')
      .first()
    await canvas.waitFor({ state: 'visible', timeout: 24000 })
    await p.waitForTimeout(3200)
  }
  await waitForChart()
  console.log(
    'frames',
    p.frames().map((f) => f.url().slice(0, 65)),
  )
  await p.screenshot({ path: 'afterglow-preview/dex.png', fullPage: true })
  await p.setViewportSize({ width: 390, height: 844 })
  await p.waitForTimeout(1100)
  await waitForChart()
  assert(
    await p.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  )
  await p.screenshot({
    path: 'afterglow-preview/dex-mobile.png',
    fullPage: true,
  })
  await p.setViewportSize({ width: 1440, height: 1024 })
  await p.click('[data-view=bars]')
  await p.waitForSelector('.plot rect', { timeout: 14000 })
  await p.focus('.plot')
  await p.keyboard.press('ArrowLeft')
  await p.waitForSelector('.tracking')
  await p.screenshot({ path: 'afterglow-preview/bars.png', fullPage: true })
  for (const width of [320, 390, 768, 1440]) {
    await p.setViewportSize({ width, height: 860 })
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      'overflow at ' + width,
    )
  }
  await p.goto(origin + '/#index')
  await p.waitForSelector('a.liveRow')
  for (const width of [320, 390, 768, 1440]) {
    await p.setViewportSize({ width, height: 860 })
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      'overflow at ' + width,
    )
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
