import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const origin = 'http://127.0.0.1:' + (process.env.PORT || 4195) + '/'
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
try {
  const p = await browser.newPage({
    reducedMotion: 'reduce',
    viewport: { width: 1360, height: 920 },
  })
  p.setDefaultTimeout(12000)
  const errors = []
  p.on('pageerror', (err) => errors.push(err.message))
  await p.goto(origin + '#index')
  await p.waitForSelector('a.liveRow')
  const rows = p.locator('a.liveRow')
  const cards = p.locator('button[data-layout=grid]')
  const table = p.locator('button[data-layout=list]')
  const watch = p.locator('.watchOnly')
  const top = p.locator('.leader')
  await p.waitForFunction(
    () => document.querySelectorAll('.leader').length === 4,
  )
  assert.equal(await cards.getAttribute('aria-pressed'), 'true')
  assert.equal(await p.isVisible('.liveHead'), false)
  for (const width of [
    1920, 1360, 1100, 1061, 1024, 951, 820, 761, 680, 641, 490, 390, 375, 320,
  ]) {
    await p.setViewportSize({ width, height: 844 })
    await p.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    )
    const out = await p.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll(
          '#desktop,.leaderStrip,.leader,.sources,.liveBoard,.marketFilters,.marketEntry,.liveRow,.ratio,.feedTop',
        ),
      ]
        .filter((x) => x.scrollWidth > x.clientWidth + 2)
        .map((x) => x.className + ':' + (x.scrollWidth - x.clientWidth)),
    )
    assert.deepEqual(out, [], width + 'px overflow ' + out)
    const controls = await p.locator('.marketFilters').evaluate((n) => {
      const [sort, period] = ['.sortLabel', '.periodPick'].map((s) =>
        n.querySelector(s).getBoundingClientRect(),
      )
      return (
        sort.width >= 135 &&
        Math.abs(sort.top - period.top) < 3 &&
        sort.right <= period.left
      )
    })
    assert.ok(controls, 'Full sort and period controls at ' + width + 'px')
  }
  assert.equal(await top.count(), 1)
  await p.getByRole('button', { name: 'Next tokens' }).click()
  assert.equal(await top.locator('.rank').first().textContent(), '2')
  await p.getByRole('button', { name: 'Previous tokens' }).click()
  assert.equal(await top.locator('.rank').first().textContent(), '1')
  await p.click('[data-period=h1]')
  assert.equal(
    await rows
      .first()
      .locator(':scope > :nth-child(4)')
      .getAttribute('data-label'),
    'Vol 1h',
  )
  const interval = p.locator('.ratio:not([hidden])').first()
  await interval.locator('xpath=ancestor::a').focus()
  await p.waitForSelector('.ratio:not([hidden])')
  assert.equal(await interval.evaluate(el => getComputedStyle(el).opacity), '1')
  assert.match(
    await p.locator('.ratio:not([hidden])').first().getAttribute('title'),
    /^1h /,
  )
  await watch.click()
  await p.waitForSelector('.feedRows .empty')
  assert.equal(await rows.count(), 0)
  await watch.click()
  const href = await rows.first().getAttribute('href')
  const mint = href.split('/')[1]
  await p.fill('.feedTop input', mint)
  await p.locator('.marketEntry .star').first().press('Enter')
  await p.fill('.feedTop input', '')
  await watch.click()
  assert.equal(await rows.first().getAttribute('href'), href)
  await table.click()
  await p.reload()
  await p.waitForSelector('a.liveRow')
  assert.equal(await table.getAttribute('aria-pressed'), 'true')
  assert.ok(await p.isVisible('.liveHead'))
  await watch.click()
  assert.equal(await rows.first().getAttribute('href'), href)
  await cards.click()
  await p.locator('.marketEntry .star').first().click()
  assert.ok(await p.isVisible('.feedRows .empty'))
  await watch.click()
  await p.locator('a.liveRow').first().click()
  await p.waitForSelector('.terminal')
  await p.goto(origin + '#index/local')
  await p.waitForSelector('a.row')
  await table.click()
  assert.ok(await p.isVisible('.table .head'))
  await cards.click()
  assert.equal(await p.isVisible('.table .head'), false)
  await p.click('.mastIndex .actionLink')
  await p.waitForSelector('#form')
  assert.deepEqual(errors, [])
  console.log(
    'Discovery PASS · 14 widths, trending, interval, watchlist, reload, terminal, sandbox and create',
  )
} finally {
  await browser.close()
}
