import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { settings } from '../sandbox.mjs'
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
})
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: width > 800 ? 1000 : 844 },
      deviceScaleFactor: width > 800 ? 0.75 : 1,
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(9000)
    const errors = []
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e.message)
    })
    const check = async (name) => {
      await page.evaluate(() => document.fonts.ready)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      )
      console.log(width, name, overflow)
      await page.screenshot({ path: 'legacy-preview/' + name + width + '.png', fullPage: true })
      assert.ok(overflow <= 0)
    }
    await page.goto('http://127.0.0.1:' + (process.env.PORT || 4187))
    if (await page.locator('#arrival').count()) await page.keyboard.press('Escape')
    await page.waitForSelector('.enter')
    await check('home')
    assert.equal(
      await page.locator('.row, .board, a[href^="#token/"]').count(),
      0,
    )
    await page.click('.enter')
    await page.click('.sources a[href="#index/local"]')
    await page.waitForSelector('a.row')
    await page.fill('#search', 'ORBT')
    assert.equal(await page.locator('a.row').count(), 1)
    await page.click('a.row')
    await page.waitForSelector('#verify')
    await check('token')
    await page.click('#verify')
    await page.waitForSelector('dialog[open]')
    await page.keyboard.press('Escape')
    await page.click('#nav a[href="#docs"]')
    await page.click('[data-jump=rules]')
    await page.click('.docs a[href="#rules"]')
    assert.equal(await page.locator('a[href="#create/6"]').count(), 0)
    await page.click('a[href="#create/8"]')
    await page.click('[data-step="2"]')
    assert.equal(await page.inputValue('[name=devBps]'), '6000')
    await page.click('[data-step="0"]')
    await page.fill('[name=name]', 'Test Token')
    await page.fill('[name=symbol]', 'TEST')
    await page.click('#next')
    await check('build')
    await page.click('[data-step="2"]')
    await page.fill('[name=community]', settings.community)
    await page.click('#submit')
    if (process.env.TEST_DB === 'yes') {
      await page.click('#confirmLaunch')
      await page.waitForSelector('#labActor')
      await page.click('[data-action=heartbeat]')
      await page.waitForSelector('.event:has-text("heartbeat")')
      for (const [id, val] of [
        ['buy', '1'],
        ['sell', '5'],
        ['distribute', ''],
        ['run', ''],
      ]) {
        const sel = '[data-action="' + id + '"]'
        if (val) await page.fill('#amount', val)
        const n = await page.locator('.event').count()
        await page.click(sel)
        await page.waitForFunction(
          (n) => document.querySelectorAll('.event').length > n,
          n,
        )
      }
      assert.match(await page.locator('#app').innerText(), /Sharing/)
      await page.click('#nav a[href="#dashboard"]')
      await page.waitForSelector('.pfRow[data-mint]')
      page.on('response', async (res) => {
        if (!res.ok())
          console.error(
            res.status(),
            res.url(),
            (await res.text()).slice(0, 160),
          )
      })
      await page.click('#nav a[href="#docs"]')
      await page.click('[data-jump=rules]')
      await page.click('.docs a[href="#rules"]')
      await page.click('a[href="#create/8"]')
      await page.fill('[name=name]', 'Workshop')
      await page.fill('[name=symbol]', 'SHOP')
      await page.click('#next')
      await page.click('[data-pick=access] [data-choice="1"]')
      await page.fill(
        '[name=invites]',
        (
          await (
            await page.request.get(new URL('/api/list', page.url()).href)
          ).json()
        ).config.voters[0],
      )
      await page.click('#addInvite')
      assert.equal(await page.inputValue('[name=lock]'), '0')
      await page.fill('[name=dev]', '0.1')
      await page.click('[data-pick=devAction] [data-choice="1"]')
      await page.fill('[data-unit=duration]', '1')
      await page.click('[data-step="2"]')
      await page.fill('[name=community]', settings.community)
      await page.click('#submit')
      await page.waitForSelector('#creationTax .kv')
      await page.click('#confirmLaunch')
      await page.waitForSelector('#labActor')
      const transact = async (index, sel) => {
        await page.selectOption('#labActor', { index })
        const ready = page.waitForResponse((r) =>
          r.url().includes('/api/action/'),
        )
        await page.click(sel)
        const res = await ready
        assert(res.ok(), (await res.text()).slice(0, 180))
        await page.waitForFunction(
          (n) => document.querySelectorAll('.event').length >= n,
          0,
        )
        await page.waitForTimeout(160)
      }
      await transact(1, '[data-campaign=join]')
      await transact(0, '.launchCard [data-action=launch]')
      await page.waitForSelector(
        '#deliveryInfo:has-text("All participant tokens delivered")',
        { timeout: 14000 },
      )
      await page.selectOption('#labActor', { index: 1 })
      assert.equal(await page.locator('[data-campaign=claim]').count(), 0)
      assert.match(
        await page.locator('#tradeInfo').innerText(),
        /[1-9][0-9]*\.\d+ SHOP held/,
      )
      await page.selectOption('#labActor', { index: 2 })
      assert.match(
        await page.locator('#tradeInfo').innerText(),
        /0\.000000 SHOP held/,
      )
      await page.selectOption('#labActor', { index: 1 })
      await page.waitForTimeout(2200)
      await check('allocation')
      await page.click('#proof')
      await page.waitForSelector('dialog[open]')
      assert.match(await page.locator('dialog').innerText(), /No mainnet receipt/)
      await page.keyboard.press('Escape')
      await page.click('a[href^="#profile/"]')
      await page.waitForSelector('#link')
      assert.match(await page.locator('#app').innerText(), /Workshop/i)
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser.close()
}
