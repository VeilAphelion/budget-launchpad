import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--renderer-process-limit=2'],
})
const dest = 'afterglow-preview/'
mkdirSync(dest, { recursive: true })
try {
  for (const width of [1586, 390, 768, 320]) {
    const desktop = width === 1586
    const p = await browser.newPage({
      viewport: { width, height: desktop ? 992 : 844 },
      deviceScaleFactor: desktop ? 0.64 : 1,
      reducedMotion: 'reduce',
    })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('response', (res) => {
      if (res.status() >= 400) errors.push(res.url())
    })
    p.setDefaultTimeout(4500)
    const shot = async (name) => {
      await p.evaluate(() => document.fonts.ready)
      await p.waitForTimeout(60)
      const overflow = await p.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      )
      console.log(width, name, overflow)
      if (width === 390 || desktop)
        await p.screenshot({
          path: dest + name + (desktop ? '' : '-mobile') + '.png',
        })
      assert.equal(overflow, 0)
    }
    await p.goto('http://127.0.0.1:' + (process.env.PORT || 4195))
    await p.waitForSelector('.cover')
    await shot('home')
    assert.equal(await p.locator('.board, a[href^="#token/"]').count(), 0)
    await p.focus('.enter')
    await p.keyboard.press('Enter')
    await p.click('.sources a[href="#index/local"]')
    await p.waitForSelector('.cast')
    await shot('index')
    await p.click('.cast a')
    await p.waitForSelector('.plot')
    await shot('market')
    await p.focus('.plot')
    await p.keyboard.press('ArrowLeft')
    await p.waitForSelector('.tracking output')
    assert.match(await p.locator('.tracking output').innerText(), /\$/)
    await p.click('#proof')
    await p.waitForSelector('.proofTitle')
    await shot('proof')
    await p.keyboard.press('Escape')
    for (const [dest, sel] of [
      ['dashboard', '.dashboardPoster'],
      ['docs', '.docs'],
      ['rules', '.launchSheet .rulerow'],
      ['create', '#form'],
    ]) {
      await p.evaluate((hash) => (location.hash = hash), dest)
      await p.waitForSelector(sel)
      await shot(dest)
    }
    assert.deepEqual(errors, [])
    await p.close()
  }
} finally {
  await browser.close()
}
