import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const dir = 'legacy-preview/'
mkdirSync(dir, { recursive: true })
const base = 'http://127.0.0.1:' + (process.env.PORT || 4195) + '/'
const errors = []
try {
  const p = await browser.newPage({
    viewport: { width: 1360, height: 920 },
    reducedMotion: 'reduce',
  })
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  p.setDefaultTimeout(5000)
  await p.goto(base)
  await p.waitForSelector('.feeCircuit')
  const film = p.locator('.orbitFilm')
  assert.equal(await film.evaluate((video) => video.paused), true)
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await film.scrollIntoViewIfNeeded()
  await p.waitForFunction(
    () =>
      !document.querySelector('.orbitFilm').paused &&
      document.querySelector('.orbitFilm').currentTime > 0.1,
  )
  assert.equal(await film.evaluate((video) => video.paused), false)
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.waitForFunction(() => document.querySelector('.orbitFilm').paused)
  assert.equal(await film.evaluate((video) => video.paused), true)
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  assert.equal(await p.locator('.directory,#minimize,#exitWindow').count(), 0)
  for (const width of [
    1360, 930, 820, 761, 760, 651, 600, 561, 560, 390, 320,
  ]) {
    await p.setViewportSize({ width, height: 844 })
    const clear = await p.evaluate(() => {
      const illustration = document
        .querySelector('.feeCircuit')
        .getBoundingClientRect()
      const action = document.querySelector('.pitch').getBoundingClientRect()
      return (
        action.right <= illustration.left || action.bottom <= illustration.top
      )
    })
    assert.ok(clear, 'Home buttons clear the illustration at ' + width + 'px')
    const links = p.locator('#nav nav a')
    assert.deepEqual(await links.allInnerTexts(), [
      'Explore',
      'Create',
      'My tokens',
      'FAQ',
      'Docs',
    ])
    for (const link of await links.all()) assert.ok(await link.isVisible())
  }
  assert.equal(
    await p.locator('#feePreview, #sampleShare, .wallpaper').count(),
    0,
  )
  assert.equal(await p.locator('.archiveNote p:visible').count(), 3)
  assert.match(await p.innerText('.pitch p'), /\$BUDGET/)
  await p.focus('.startActions [href="#create"]')
  await p.keyboard.press('Enter')
  await p.waitForSelector('#form')
  await p.click('.brand')
  await p.click('#nav [href="#docs"]')
  await p.click('[data-jump=buybacks]')
  assert.equal(await p.locator('.guideGroup:visible').count(), 1)
  await p.click('.docs summary')
  assert.ok(await p.isVisible('.docs details[open] p'))
  await p.click('[data-jump=rules]')
  await p.click('.docs a[href="#rules"]')
  await p.waitForSelector('.launchSheet .rulerow')
  assert.deepEqual(await p.locator('.rulerow h2').allTextContents(), [
    'Milestones', 'Limit', 'Zero', 'Sharing',
  ])
  for (const mode of [0, 2, 7, 8]) {
    await p.locator('.rulerow[href="#create/' + mode + '"]').press('Enter')
    await p.click('.phases [data-step="2"]')
    assert.equal(
      await p.getAttribute('[data-pick=pay] [aria-pressed=true]', 'data-choice'),
      String(mode),
    )
    await p.goto(base + '#rules')
    await p.waitForSelector('.rulerow')
  }
  await p.click('.brand')
  await p.waitForSelector('.feeCircuit')
  const shot = async (name) => {
    await p.evaluate(() => document.fonts.ready)
    for (const width of [1360, 820, 390, 320]) {
      await p.setViewportSize({ width, height: width > 900 ? 920 : 844 })
      await p.evaluate(() => scrollTo(0, 0))
      const bad = await p.evaluate(() =>
        [
          ...document.querySelectorAll(
            '#desktop,#nav,#app,.panel,.row,.liveRow,.marketFilters,.cover,.markets,.columns,.kv,.choices,.orderBox,.table,.feedRows,.phases,nav,.tradeRow,.historyScale',
          ),
        ]
          .filter((x) => x.scrollWidth > x.clientWidth + 2)
          .map((x) => [x.id || x.className, x.scrollWidth - x.clientWidth]),
      )
      if (bad.length) errors.push([name, width, bad.slice(0, 4)])
      if (width === 1360 || width === 390)
        await p.screenshot({
          path: dir + name + '-' + width + '.png',
          fullPage: !['live', 'token', 'trade'].includes(name),
        })
    }
    await p.setViewportSize({ width: 1360, height: 920 })
  }
  const shell = () =>
    p.evaluate(() =>
      ['#desktop', '#nav', '#wallet', 'nav'].map((selector) => {
        const el = document.querySelector(selector)
        const style = getComputedStyle(el)
        return [
          el.offsetWidth,
          style.backgroundColor,
          style.fontFamily,
          style.fontSize,
        ]
      }),
    )
  await shot('home')
  const homeShell = await shell()
  await p.click('.enter')
  await p.waitForSelector('.feedTop')
  assert.deepEqual(
    await shell(),
    homeShell,
    'The home screen uses the launchpad shell',
  )
  await p
    .waitForSelector('.liveRow:not(.liveHead)', { timeout: 4500 })
    .catch(() => {})
  await p
    .waitForSelector('.boardStatus.active', { timeout: 4000 })
    .catch(() => {})
  await p
    .waitForFunction(
      () =>
        [...document.querySelectorAll('a.liveRow .marketIcon img')]
          .slice(0, 9)
          .filter((i) => i.naturalWidth).length >= 8,
      undefined,
      { timeout: 3500 },
    )
    .catch(() => {})
  await p.evaluate(() =>
    Promise.allSettled(
      [...document.querySelectorAll('.marketIcon img')]
        .slice(0, 13)
        .map((img) => img.decode()),
    ),
  )
  await p.mouse.move(0, 0)
  await shot('live')
  await p.click('.sources a[href="#index/local"]')
  await p.waitForSelector('a.row')
  await shot('launchpad')
  await p.click('a.row')
  await p.waitForSelector('#verify')
  await shot('token')
  await p.click('a[href^="#profile/"]')
  await p.waitForSelector('.launchRecord .coinHead')
  assert.ok(await p.isVisible('.linkWallet [name=other]'))
  await shot('profile')
  for (const [page, wait] of [
    ['rules', '.launchSheet .rulerow'],
    ['docs', '.docs'],
    ['dashboard', '.pfIdentity, .pfEmpty'],
    ['create', '#form'],
  ]) {
    await p.goto(base + '#' + page)
    await p.waitForSelector(wait)
    await shot(page)
  }
  await p.fill('[name=name]', 'First Light')
  await p.fill('[name=symbol]', 'LIGHT')
  await p.click('#next')
  await p.fill('[name=dev]', '1')
  await p.click('[data-pick=devAction] [data-choice="2"]')
  await p.click('[data-dev-burn="25"]')
  await shot('burn')
  await p.click('#next')
  await shot('fees')
  console.log('Desktop QA', JSON.stringify(errors))
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
