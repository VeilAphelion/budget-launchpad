import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const origin = 'http://127.0.0.1:' + (process.env.PORT || 4195)
const sample = {
  name: 'test.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a49kAAAAASUVORK5CYII=',
    'base64',
  ),
}
const errors = []
try {
  const p = await browser.newPage({ locale: 'ru-RU', reducedMotion: 'reduce' })
  p.setDefaultTimeout(4000)
  p.on('pageerror', (e) => errors.push(e.message))
  const data = await (await fetch(origin + '/api/list')).json()
  let created = 0
  await p.route('**/api/create', (route) => {
    created++
    return route.abort()
  })
  await p.addInitScript((actor) => {
    window.solana = {
      publicKey: actor,
      connect: async () => ({ publicKey: actor }),
    }
  }, data.config.owner)
  await p.goto(origin + '/#create')
  const file = p.locator('[name=file]')
  const step = (n) => p.click('[data-step="' + n + '"]')
  const pick = (key, value) =>
    p.click('[data-pick=' + key + '] [data-choice="' + value + '"]')
  const sizes = [
    320, 375, 390, 480, 530, 620, 760, 768, 820, 950, 1024, 1360, 1920,
  ]
  const check = async (where) => {
    for (const width of sizes) {
      await p.setViewportSize({ width, height: 880 })
      const bad = await p.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll(
            '#desktop,#app,#form,.pair,.panel,.choices,.picker,.buyAmount,#summary,.actions,.phases,.monitor,.previewFacts,.studioHeading',
          ),
        ]
          .filter((x) => x.scrollWidth > x.clientWidth + 2)
          .map((x) => [x.className || x.id, x.scrollWidth - x.clientWidth]),
      )
      assert.deepEqual(bad, [], where + ' ' + width + ' ' + JSON.stringify(bad))
    }
  }
  await p.click('#next')
  assert.ok(await p.isVisible('#warning-name'))
  await p.fill('[name=name]', '🚀'.repeat(9))
  await p.click('#next')
  assert.equal(await p.getAttribute('#form', 'data-number'), '01')
  await p.fill('[name=name]', 'First Light')
  await p.fill('[name=symbol]', 'bad#')
  await p.click('#next')
  assert.ok(await p.isVisible('#warning-symbol'))
  await p.fill('[name=symbol]', '$light')
  assert.equal(await p.inputValue('[name=symbol]'), 'LIGHT')
  await file.setInputFiles({ ...sample, buffer: Buffer.from('corrupt image') })
  await p.waitForSelector('#warning-file')
  await file.setInputFiles(sample)
  await p.waitForSelector('#summary img')
  await check('image')
  await p.click('#clearImage')
  assert.equal(await p.locator('#summary img').count(), 0)
  await p.evaluate(async (base64) => {
    const transfer = new DataTransfer()
    const bytes = Uint8Array.from(atob(base64), (s) => s.charCodeAt(0))
    transfer.items.add(new File([bytes], 'logo.png', { type: 'image/png' }))
    document.querySelector('.imageDrop').dispatchEvent(
      new DragEvent('drop', {
        bubbles: true,
        cancelable: true,
        dataTransfer: transfer,
      }),
    )
  }, sample.buffer.toString('base64'))
  await p.waitForSelector('#summary img')
  await p.click('#wallet')
  assert.equal(await p.inputValue('[name=name]'), 'First Light')
  assert.equal(await file.evaluate((n) => n.files[0].name), 'logo.png')
  await p.click('#next')
  await pick('access', 1)
  await p.fill('[name=invites]', 'wrong')
  await p.click('#next')
  await p.waitForSelector('#warning-invites')
  const invite = data.config.voters[0]
  await p.fill('[name=invites]', invite)
  await p.click('#addInvite')
  await p.fill('[name=invites]', invite + ',' + data.config.voters[1])
  await p.click('#addInvite')
  assert.equal(await p.locator('#inviteList button').count(), 2)
  await p.locator('#inviteList button').last().click()
  await p.fill('[name=maximum]', '3')
  await pick('access', 2)
  await pick('access', 1)
  assert.equal(await p.inputValue('[name=maximum]'), '3')
  assert.equal(await p.locator('#inviteList span').innerText(), invite)
  assert.equal(
    await p.evaluate(() =>
      new FormData(document.querySelector('#form')).get('invites'),
    ),
    invite,
  )
  await p.click('[data-dev="1"]')
  await pick('devAction', 1)
  await p.selectOption('#lockMode', '3')
  await check('invite')
  await p.click('#next')
  await p.focus('#feeRange')
  await p.keyboard.press('ArrowRight')
  assert.equal(await p.inputValue('[name=devBps]'), '6100')
  assert.match(await p.innerText('.receipt'), /57.95%/)
  await p.fill('[name=community]', 'missing')
  await p.click('#submit')
  assert.ok(await p.isVisible('#warning-community'))
  await pick('route', 1)
  await pick('pay', 7)
  const destination = () =>
    p.evaluate(() => {
      const d = new FormData(document.querySelector('#form'))
      return [d.get('holderFees'), d.get('community'), d.get('buyback')]
    })
  assert.deepEqual(await destination(), ['1', null, '0'])
  assert.match(await p.innerText('.receipt'), /Token holders/)
  for (const id of [1, 2]) {
    await pick('route', id)
    assert.deepEqual(await destination(), [null, null, String(id)])
  }
  await pick('route', 0)
  await p.click('#submit')
  await p.waitForSelector('#launchDialog')
  assert.match(await p.innerText('#review'), /Token holders/)
  await p.keyboard.press('Escape')
  await pick('pay', 0)
  assert.equal(await p.inputValue('[name=sustain]'), '0')
  assert.ok(await p.isVisible('[name=community]'))
  await pick('route', 1)
  await pick('pay', 2)
  await check('fees')
  await p.click('#submit')
  await p.waitForSelector('#launchDialog')
  await p.keyboard.press('Escape')
  assert.equal(created, 0)
  await step(0)
  assert.equal(await p.inputValue('[name=symbol]'), 'LIGHT')
  await p.route('**/api/list', (route) =>
    route.fulfill({
      json: {
        ...data,
        config: { ...data.config, network: true, community: '' },
      },
    }),
  )
  await p.reload()
  await p.fill('[name=name]', 'Example')
  await p.fill('[name=symbol]', 'EX')
  await p.click('#next')
  await p.waitForSelector('#warning-file')
  await file.setInputFiles(sample)
  await p.waitForSelector('#summary img')
  await step(2)
  await p.click('#submit')
  await p.waitForFunction(
    () => document.querySelector('#submit').innerText.trim() === 'REVIEW DRAFT',
  )
  assert.equal(await p.inputValue('[name=name]'), 'Example')
  assert.equal(await file.evaluate((n) => n.files[0].name), 'test.png')
  assert.equal(created, 0)
  assert.deepEqual(errors, [])
  console.log(
    'Studio PASS · validation, image, wallet change, Invite, fees and cancellation · ' +
      sizes.length +
      ' widths',
  )
} finally {
  await browser.close()
}
