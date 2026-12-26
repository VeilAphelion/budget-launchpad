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
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
  })
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  await p.goto('http://127.0.0.1:' + (process.env.PORT || 4195) + '/#index')
  await p.waitForSelector('a.liveRow')
  await p.waitForSelector('.boardStatus.active')
  await p.waitForTimeout(2400)
  const read = () =>
    p.locator('a.liveRow').evaluateAll((rows) =>
      rows.map((r) => ({
        key: r.dataset.pair,
        cap: r.children[1].textContent,
        vol: r.children[3].textContent,
        t: +r.dataset.last,
      })),
    )
  const before = await read()
  console.log(
    'rows',
    before.length,
    'sparks',
    await p.locator('a.liveRow .spark').count(),
    'stream',
    await p.locator('.boardStatus').innerText(),
  )
  await p.locator('.feedTop input').focus()
  let changed = []
  for (let n = 0; n < 35 && !changed.length; n++) {
    await p.waitForTimeout(1000)
    const after = await read()
    changed = before.filter((a) =>
      after.some(
        (b) =>
          a.key === b.key && a.cap !== b.cap && a.vol !== b.vol && b.t > a.t,
      ),
    )
  }
  console.log('cap and volume moved together', changed.length)
  assert.ok(changed.length)
  assert.ok(
    await p
      .locator('.feedTop input')
      .evaluate((n) => document.activeElement === n),
  )
  await p.keyboard.press('Tab')
  await p.locator('.mastIndex h1').click()
  assert.equal(
    await p.locator('.liveRow .spark, .liveRow .miniTrend').count(),
    0,
  )
  assert.doesNotMatch(await p.locator('.liveHead').innerText(), /trend/i)
  async function order(key, direction) {
    await p.selectOption('.sortChoice', key + ':' + direction)
    assert.equal(await p.inputValue('.sortChoice'), key + ':' + direction)
    await checkOrder(key, direction)
  }
  async function checkOrder(key, direction) {
    const values = await p
      .locator('a.liveRow')
      .evaluateAll(
        (nodes, k) =>
          nodes.map((n) => (n.dataset[k] ? Number(n.dataset[k]) : null)),
        key,
      )
    const known = values.filter((x) => x != null)
    assert.ok(known.length > 1)
    const sorted = known.sort((a, b) => (direction === 'desc' ? b - a : a - b))
    assert.deepEqual(values, [
      ...sorted,
      ...Array(values.length - known.length).fill(null),
    ])
  }
  for (const width of [1440, 320]) {
    await p.setViewportSize({ width, height: 950 })
    for (const key of ['mc', 'mintCreated', 'change', 'volume']) {
      await order(key, 'desc')
      await order(key, 'asc')
    }
    await order('volume', 'desc')
    for (const period of ['m5', 'h1', 'h6', 'h24']) {
      const button = p.locator('[data-period="' + period + '"]')
      await button.press('Enter')
      assert.equal(await button.getAttribute('aria-pressed'), 'true')
      assert.equal(
        await p.locator('.liveHead span').nth(2).textContent(),
        (await button.textContent()) + ' %',
      )
      assert.equal(
        await p.locator('.liveHead span').nth(3).textContent(),
        'Vol ' + (await button.textContent()) + ' ≈',
      )
      await checkOrder('volume', 'desc')
      const changes = await p
        .locator('a.liveRow > :nth-child(3)')
        .allTextContents()
      assert.ok(changes.some((x) => x.endsWith('%')))
      assert.ok(
        changes.every((x) => x === '—' || /^[+-]?[0-9]+[.][0-9]{2}%$/.test(x)),
      )
    }
    await order('change', 'desc')
    for (const period of ['m5', 'h1', 'h6', 'h24']) {
      await p.click('[data-period="' + period + '"]')
      await checkOrder('change', 'desc')
    }
    console.log('all sorts, directions and periods OK', width)
  }
  await p.click('[data-period="m5"]')
  await p.getByRole('button', { name: 'Table', exact: true }).click()
  assert.ok(await p.locator('.liveHead').isVisible())
  await p.mouse.move(0, 0)
  for (const width of [1440, 1100, 800, 760, 390, 320]) {
    await p.setViewportSize({ width, height: 950 })
    const problems = await p.evaluate(() => [
      document.documentElement.scrollWidth - innerWidth,
      ...Array.from(document.querySelectorAll('.liveRow'))
        .filter(
          (r) =>
            r.children[3].offsetWidth === 0 ||
            r.children.length !== 5 ||
            r.children[2].offsetWidth === 0 ||
            r.scrollWidth > r.clientWidth + 1,
        )
        .map((r) => r.dataset.pair),
    ])
    console.log(width, problems)
    await p
      .locator('.liveBoard')
      .evaluate((n) => window.scrollBy(0, n.getBoundingClientRect().top - 24))
    if ([1440, 390, 320].includes(width))
      await p.screenshot({ path: 'afterglow-preview/board-' + width + '.png' })
    assert.deepEqual(problems, [0])
  }
  const mint = (
    await p.locator('a.liveRow').first().getAttribute('href')
  ).split('/')[1]
  await p.fill('.feedTop input', mint)
  assert.equal(await p.locator('a.liveRow').count(), 1)
  await p.fill('.feedTop input', '')
  await p.selectOption('.venueChoice', 'PumpSwap')
  assert.ok(
    await p
      .locator('a.liveRow')
      .evaluateAll((rows) =>
        rows.every((r) => r.lastElementChild.textContent.includes('PumpSwap')),
      ),
  )
  await p.selectOption('.venueChoice', '')
  assert.equal(await p.inputValue('.sortChoice'), 'change:desc')
  assert.equal(
    await p.locator('[data-period=m5]').getAttribute('aria-pressed'),
    'true',
  )
  await p.locator('a.liveRow').first().click()
  await p.waitForSelector('.terminal')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
