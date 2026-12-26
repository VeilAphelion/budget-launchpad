import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { motionClock } from '../motion-clock.js'

for (const hz of [60, 90, 120, 144, 165, 180, 240]) {
  const update = motionClock()
  let count = 0
  for (let i = 0; i < hz * 5; i++)
    if (update(Math.round((i * 10000) / hz) / 10) !== null) count++
  assert.equal(count, 300, 'animation cadence at ' + hz + 'Hz')
}
const base = 'http://127.0.0.1:' + (process.env.PORT || 4195) + '/'
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
try {
  const p = await browser.newPage({ reducedMotion: 'reduce' })
  const errors = []
  p.on('pageerror', (err) => errors.push(err.message))
  p.setDefaultTimeout(6000)
  await p.goto(base)
  const coords = () =>
    p.evaluate(() =>
      ['#nav', '#nav nav', '#nav .brand', '#wallet'].map((k) => {
        const n = document.querySelector(k)
        return [n.offsetLeft, n.offsetTop, n.offsetWidth, n.offsetHeight]
      }),
    )
  for (const width of [320, 390, 761, 930, 951, 1360]) {
    await p.setViewportSize({ width, height: 875 })
    await p.goto(base + '#home')
    await p.waitForSelector('.feeCircuit')
    await p.evaluate(() => document.fonts.ready)
    const pos = await coords()
    for (const page of ['faq', 'docs', 'dashboard', 'create', 'index']) {
      await p.goto(base + '#' + page)
      await p.waitForSelector('body[data-page="' + page + '"]')
      assert.deepEqual(await coords(), pos, page + ' at ' + width)
      if (page === 'faq') {
        assert.equal(await p.locator('.statusbar').count(), 0)
        await p.locator('.guide summary').first().press('Enter')
        assert.deepEqual(await coords(), pos)
      }
    }
  }
  await p.goto(base)
  await p.waitForSelector('.accessBox')
  await p.click('.tryLaunch')
  assert.equal(await p.locator('#ruleLabel').textContent(), '$50K goal')
  assert.equal(await p.locator('#launchLabel').textContent(), 'Up to 0.5 SOL')
  const example = (sel, name) =>
    p.locator(sel).getByRole('button', { name, exact: true }).press('Enter')
  assert.equal(await p.locator('.feeStatus').textContent(), 'Locked')
  await example('.turnOptions', 'Target reached')
  assert.equal(await p.locator('.feeStatus').textContent(), 'Unlocked')
  await example('.ruleOptions', 'Limit')
  await example('.turnOptions', '5 SOL earned')
  assert.equal(await p.locator('.feeStatus').textContent(), 'Cap reached')
  await example('.ruleOptions', 'Zero')
  assert.equal(await p.locator('.feeStatus').textContent(), '0 SOL')
  assert.match(await p.locator('.zeroFlow').textContent(), /Holders/)
  await example('.turnOptions', 'Buy & burn')
  assert.equal(await p.locator('.feeStatus').textContent(), '0 SOL')
  assert.match(await p.locator('.zeroFlow').textContent(), /Buy & burn/)
  await example('.turnOptions', 'Buy & lock')
  assert.match(await p.locator('.zeroFlow').textContent(), /Buy & lock/)
  assert.deepEqual(await p.locator('.ruleOptions button').allTextContents(), [
    'Milestones',
    'Limit',
    'Zero',
    'Sharing',
  ])
  await example('.ruleOptions', 'Sharing')
  assert.equal(await p.locator('.feeStatus').textContent(), '0.57 SOL')
  await example('.turnOptions', '50 / 50')
  assert.equal(await p.locator('.feeStatus').textContent(), '0.475 SOL')
  assert.deepEqual(await p.locator('.lockOptions button').allTextContents(), [
    'Vesting',
    'Lock',
    'Burn',
  ])
  assert.equal(
    await p.locator('.lockOptions [aria-pressed=true]').textContent(),
    'Vesting',
  )
  assert.equal(await p.locator('#lockLabel').textContent(), '30d vest')
  for (const [name, amounts] of [
    ['Lock', [0, 0, 100]],
    ['Vesting', [0, 50, 100]],
    ['Burn', [100, 100, 0]],
  ]) {
    await example('.lockOptions', name)
    assert.deepEqual(
      await p.locator('.readouts strong').allTextContents(),
      amounts.map((n) => n + '%'),
    )
  }
  for (const width of [320, 390, 720, 760, 820, 1051, 1360, 2310]) {
    await p.setViewportSize({ width, height: 860 })
    for (const name of ['Limit', 'Milestones', 'Zero', 'Sharing']) {
      await example('.ruleOptions', name)
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        'layout at ' + width,
      )
    }
  }
  for (const path of ['', '#docs/purchase']) {
    await p.goto(base + path)
    await p.waitForSelector('.purchaseDemo .modeExamples')
    assert.deepEqual(await p.locator('.purchaseDemo .modeExamples button').allTextContents(), ['Holders','Invite','Public'])
    assert.equal(await p.locator('.purchaseDemo [data-bid]').count(), 0)
    const mode = (name) =>
      p
        .locator('.purchaseDemo .modeExamples')
        .getByRole('button', { name, exact: true })
        .click()
    await mode('Public')
    assert.equal(
      await p.locator('.openMarket strong').innerText(),
      'Open to all',
    )
    await mode('Invite')
    await p.locator('[data-step="1"]').press('Enter')
    assert.equal(
      await p.locator('.entryStage .entryResult strong').innerText(),
      '1.2 SOL',
    )
    await mode('Holders')
    for (const [level, amount] of [0.1, 0.5, 1, 2].entries()) {
      await p.locator('[data-level]').nth(level).press('Enter')
      assert.equal(
        await p.locator('.entryStage .entryResult strong').innerText(),
        amount + ' SOL',
      )
    }
    await mode('Invite')
    assert.equal(
      await p.locator('.entryStage .entryResult strong').innerText(),
      '1.2 SOL',
    )
  }
  await p.click('[data-jump=overview]')
  for (const amount of [10, 5, 1, 0]) {
    await p.locator('[data-sol="' + amount + '"]').click()
    const values = await p.locator('.labAmounts strong').allInnerTexts()
    assert.equal(
      values.reduce((total, v) => total + parseFloat(v), 0),
      amount,
    )
    assert.equal(await p.locator('.feeLab.dry').count(), amount === 0 ? 1 : 0)
  }
  await p.goto(base)
  await p.waitForSelector('.accessBox')
  assert.equal(await p.locator('#signalField').count(), 1)
  // Let the final resize paint its static frame before measuring paused time.
  await p.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      ),
  )
  await p.evaluate(() => {
    const ctx = document.querySelector('#signalField').getContext('2d'),
      orig = ctx.clearRect
    window.count = 0
    ctx.clearRect = function (...a) {
      window.count++
      orig.apply(this, a)
    }
  })
  const frames = async () => {
    const start = await p.evaluate(() => window.count)
    await p.waitForTimeout(240)
    return (await p.evaluate(() => window.count)) - start
  }
  assert.equal(await frames(), 0)
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  assert.ok((await frames()) > 0)
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.waitForSelector('html.still')
  await p.evaluate(() => new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
  assert.equal(await frames(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'Motion PASS · timing, pause, header across six pages, FAQ, launch modes and gross fee totals',
  )
} finally {
  await browser.close()
}
