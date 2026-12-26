import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
try {
  const origin = 'http://127.0.0.1:' + (process.env.PORT || 4195)
  const rows = (await (await fetch(origin + '/api/markets')).json()).items.sort(
    (a, b) =>
      b.txns.m5.buys + b.txns.m5.sells - a.txns.m5.buys - a.txns.m5.sells,
  )
  await Promise.all(
    ['pumpfun', 'pumpswap'].map(async (venue) => {
      const x = rows.find((p) => p.dex === venue)
      const p = await browser.newPage({
        viewport: { width: 1420, height: 970 },
        deviceScaleFactor: 0.8,
        reducedMotion: 'reduce',
      })
      p.on('pageerror', (e) => console.log(e.message))
      await p.addInitScript(() => localStorage.setItem('budget:chart', 'bars'))
      await p.goto(origin + '/#market/' + x.mint)
      await p.waitForSelector('.tickerState.active', { timeout: 12000 })
      await p.waitForSelector('.graph rect')
      await p.waitForSelector('[data-period="1"][aria-pressed=true]')
      await p.waitForSelector('.prints .tradeRow')
      await p.waitForTimeout(2100)
      const get = () =>
        p.evaluate(() => ({
          value: document.querySelector('.barLegend').textContent,
          first: document.querySelector('.prints a')?.href,
          cap: document.querySelector('.headline strong').textContent,
        }))
      const before = await get()
      await p.waitForFunction(
        (start) =>
          start.first !== document.querySelector('.prints a')?.href &&
          start.value !== document.querySelector('.barLegend').textContent,
        before,
        { timeout: 45000 },
      )
      const after = await get()
      console.log(
        x.name,
        x.mint,
        venue,
        'confirmed change',
        before.value,
        '→',
        after.value,
        before.cap,
        after.cap,
      )
      await p.screenshot({ path: 'afterglow-preview/' + venue + '-live.png' })
      await p.click('[data-zoom=in]')
      assert((await p.locator('.plot rect').count()) <= 24)
      await p.click('[data-zoom=reset]')
      assert((await p.locator('.plot rect').count()) <= 96)
      await p.close()
    }),
  )
} finally {
  await browser.close()
}
