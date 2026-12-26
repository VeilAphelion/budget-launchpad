import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const b = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
try {
  const p = await b.newPage({
    viewport: { width: 390, height: 840 },
    reducedMotion: 'reduce',
  })
  p.setDefaultTimeout(9000)
  const check = await (
    await p.request.get('http://127.0.0.1:39471/api/list')
  ).json()
  assert.equal(check.config.network, false)
  assert.equal(process.env.TEST_DB, 'yes')
  const url = 'http://127.0.0.1:39471/'
  await p.goto(url + '#create')
  p.on('response', async (r) => {
    if (r.status() === 400) console.log((await r.text()).slice(0, 150))
  })
  await p.fill('[name=name]', 'Level test')
  await p.fill('[name=symbol]', 'LVL')
  await p.click('#next')
  await p.click('[data-pick=access] [data-choice="2"]')
  await p.click('[value=later]')
  await p.fill('#delayFields input >> nth=1', '0')
  assert.equal(
    await p
      .locator('#delayFields input')
      .last()
      .evaluate((el) => el.checkValidity()),
    false,
  )
  await p.fill('#delayFields input:first-of-type >> nth=0', '2')
  await p.fill('#delayFields input >> nth=1', '15')
  assert.equal(await p.inputValue('[name=lock]'), '8100')
  await p.locator('#levelRows button').last().click()
  await p.locator('#levelRows button').last().click()
  await p.fill('#levelRows .levelRow:first-child input:first-child', '25000')
  await p.fill('#levelRows .levelRow:first-child input:nth-child(2)', '0.15')
  await p.click('[data-step="2"]')
  await p.fill('[name=community]', check.config.community)
  await p.click('#submit')
  await p.waitForSelector('#creationTax .kv')
  assert.match(await p.innerText('#review'), /25,000 BUDGET/)
  await p.click('#confirmLaunch')
  await p.waitForTimeout(1200)

  await p.waitForSelector('#labActor')
  console.log(await p.locator('select[name=stake]').innerText())
  await p.selectOption('#labActor', { index: 1 })
  const r = p.waitForResponse((r) => r.url().includes('/api/action/'))
  await p.click('[data-campaign=join]')
  const result = await r
  assert.equal(result.status(), 200)
  const item = await result.json()
  assert.equal(item.deployment.lock, 8100)
  assert.equal(item.deployment.s1, 25000000150)
  console.log('PASS custom pool, delayed delivery and deposit')
} finally {
  await b.close()
}
