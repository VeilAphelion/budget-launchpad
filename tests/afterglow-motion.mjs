import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--renderer-process-limit=2'],
})
const viewport = { width: 1152, height: 720 },
  dir = 'afterglow-preview/',
  capture = process.env.CAPTURE === 'yes'
mkdirSync(dir, { recursive: true })
try {
  const p = await browser.newPage({
    viewport,
    reducedMotion: 'no-preference',
    ...(capture ? { recordVideo: { dir, size: viewport } } : {}),
  })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(4500)
  await p.goto('http://127.0.0.1:' + (process.env.PORT || 4195))
  await p.waitForSelector('.cover')
  const metric = await p.context().newCDPSession(p)
  await metric.send('Performance.enable')
  const read = async () =>
    Object.fromEntries(
      (await metric.send('Performance.getMetrics')).metrics.map((x) => [
        x.name,
        x.value,
      ]),
    )
  const initial = await read()
  await p.mouse.move(925, 430, { steps: 32 })
  const sample = async () =>
    p.locator('.wind').evaluate((c) => c.toDataURL().slice(-2200))
  const a = await sample()
  await p.waitForTimeout(1300)
  const b = await sample()
  if (a === b) {
    const pixels = () => p.locator('.wind').evaluate((c) => c.toDataURL())
    const old = await pixels()
    await p.waitForTimeout(220)
    assert.notEqual(old === (await pixels()), true)
  }
  await p.waitForTimeout(1350)
  await p.screenshot({ path: dir + 'sun-motion.png' })
  const during = await read()
  console.log(
    'main thread task seconds',
    (during.TaskDuration - initial.TaskDuration).toFixed(3),
    'over',
    (during.Timestamp - initial.Timestamp).toFixed(2),
  )
  if (!capture) {
    // Inspect two cycles, including each loop boundary, in accelerated time.
    await p.evaluate(() => {
      for (const a of document
        .querySelector('.cover')
        .getAnimations({ subtree: true })) {
        if (a.effect.getTiming().iterations === Infinity)
          a.updatePlaybackRate(12)
      }
    })
    await p.waitForTimeout(3100)
    assert.ok(
      await p.evaluate(
        () =>
          document
            .querySelector('.cover .aura')
            .getAnimations()[0]
            .effect.getComputedTiming().currentIteration >= 2,
      ),
    )
  }
  await p.hover('.enter span')
  await p.waitForTimeout(640)
  await p.click('.enter span')
  await p.click('.sources a[href="#index/local"]')
  await p.waitForSelector('.cast')
  if (!capture) {
    await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await p.waitForSelector('.land.offscreen', { state: 'attached' })
    await p.evaluate(() => window.scrollTo(0, 0))
    await p.waitForSelector('.land:not(.offscreen)')
  }
  await p.waitForTimeout(1200)
  await p.hover('.cast a:nth-child(3)')
  await p.waitForTimeout(680)
  await p.click('.cast a:first-child')
  await p.waitForSelector('.graph')
  await p.waitForTimeout(1700)
  const box = await p.locator('.plot').boundingBox()
  await p.mouse.move(box.x + 6, box.y + box.height / 2)
  await p.mouse.move(box.x + box.width - 18, box.y + box.height / 2, {
    steps: 65,
  })
  assert.match(await p.locator('.plot output').innerText(), /^\$/)
  await p.waitForTimeout(450)
  await p.evaluate(() => (location.hash = 'rules'))
  await p.waitForSelector('.launchSheet .rulerow')
  const curve = () => p.locator('.rulerow .feeSpark').first().evaluate(e => getComputedStyle(e).transform)
  const start = await curve()
  await p.waitForTimeout(850)
  assert.notEqual(await curve(), start)
  await p.hover('[href="#create/2"]')
  await p.waitForTimeout(1550)
  await p.screenshot({ path: dir + 'rules-motion.png' })
  await p.click('[href="#create/2"]')
  await p.waitForSelector('#form')
  await p.waitForTimeout(1050)
  await p.click('[data-step="2"]')
  await p.waitForTimeout(950)
  await p.evaluate(() => (location.hash = ''))
  await p.waitForSelector('.cover')
  await p.waitForTimeout(900)
  const video = p.video()
  if (video) {
    await p.close()
    await video.saveAs(dir + 'Afterglow.webm')
    await video.delete()
  } else {
    await p.emulateMedia({ reducedMotion: 'reduce' })
    assert.equal(await p.evaluate(() => document.getAnimations().length), 0)
    await p.waitForTimeout(180)
    assert.equal(
      await p.locator('.wind').evaluate((c) =>
        c
          .getContext('2d')
          .getImageData(0, 0, c.width, c.height)
          .data.some((x) => x !== 0),
      ),
      false,
    )
    await p.emulateMedia({ reducedMotion: 'no-preference' })
    await p.waitForTimeout(550)
    assert.equal(await p.locator('.wind').count(), 1)
    await p.emulateMedia({ reducedMotion: 'reduce' })
    await p.waitForSelector('.still')
    assert.equal(await p.evaluate(() => document.getAnimations().length), 0)
    await p.close()
  }
  assert.deepEqual(errors, [])
  console.log(
    capture ? 'capture complete' : 'pause, resume and reduced motion OK',
  )
} finally {
  await browser.close()
}
