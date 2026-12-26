import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const origin = 'http://127.0.0.1:' + (process.env.PORT || 4195) + '/'
const b = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
try {
  const page = await b.newPage({ viewport: { width: 1360, height: 810 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(9000)
  await page.goto(origin + '?quality=full')
  await page.waitForSelector('#arrival.ready')
  await page.waitForFunction(
    () => document.querySelector('.atmosphere').currentTime > 0.25,
  )
  assert.equal(
    await page.locator('.atmosphere').evaluate((v) => v.videoWidth),
    1920,
  )
  assert.deepEqual(await page.locator('.atmosphere').evaluate(v=>[v.loop,v.duration,v.videoHeight]),[true,20,720])
  assert.equal(await page.locator('.impact[src]').count(), 0)
  await page.mouse.move(30, 32)
  await page.mouse.move(510, 320, { steps: 10 })
  assert.equal(await page.locator('#starTrail').count(), 0)
  assert.equal(await page.locator('#skyFilm').evaluate((v) => v.paused), true)
  assert.equal(await page.locator('#desktop').evaluate((el) => el.inert), true)
  assert.equal(await page.locator('.ignite').innerText(), 'ENTER BUDGET')
  await page.keyboard.press('Enter')
  await page.waitForSelector('#arrival.playing')
  await page.waitForFunction(
    () => document.querySelector('#desktop').style.opacity > 0,
  )
  await page.waitForSelector('#arrival', { state: 'detached' })
  assert.equal(await page.locator('#desktop').evaluate((el) => el.inert), false)
  await page.mouse.move(301, 241)
  await page.waitForSelector('#starTrail')
  await page.waitForSelector('#starTrail', { state: 'detached' })
  await page.reload()
  await page.waitForSelector('.accessBox')
  assert.equal(await page.locator('#arrival').count(), 0)
  await page.setViewportSize({ width: 375, height: 810 })
  await page.goto(origin + '?intro=1')
  await page.waitForSelector('#arrival.ready')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('#arrival').count(), 0)
  await page.goto(origin + '#create')
  await page.waitForSelector('#form')
  assert.equal(await page.locator('#arrival').count(), 0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(origin + '?intro=1')
  await page.waitForSelector('.accessBox')
  await page.mouse.move(260, 149)
  assert.equal(await page.locator('#arrival,#starTrail').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'Entrance PASS · play, reveal, cursor, replay, escape, deep link, reduced motion',
  )
} finally {
  await b.close()
}
