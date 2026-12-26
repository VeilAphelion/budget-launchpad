import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const folder = 'afterglow-preview/resizes'
mkdirSync(folder, { recursive: true })
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
})
const p = await browser.newPage({
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 0.45,
  reducedMotion: 'reduce',
})
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
let lists = 0
p.on('request', (r) => {
  if (r.url().endsWith('/api/list')) lists++
})
const sizes = [
  [1280, 720],
  [1920, 1080],
  [2560, 1080],
  [3440, 1440],
  [3840, 1080],
  [1191, 740],
  [1024, 768],
  [921, 900],
  [844, 390],
  [721, 1024],
  [720, 1024],
  [640, 360],
  [430, 932],
  [375, 812],
  [320, 568],
  [768, 1024],
  [1440, 900],
]
try {
  await p.goto('http://127.0.0.1:' + (process.env.PORT || 4195))
  for (const [name, selector] of Object.entries({
    home: '.cover',
    index: '.cast',
    token: '.plot',
    create: '#form',
    rules: '.launchSheet .rulerow',
    dashboard: '.dashboardPoster',
    docs: '.docs',
  })) {
    if (name === 'token') await p.click('.cast a')
    else if (name !== 'home')
      await p.evaluate(
        (n) => (location.hash = n === 'index' ? 'index/local' : n),
        name,
      )
    await p.waitForSelector(selector)
    await p.evaluate(() => document.fonts.ready)
    if (name === 'home') assert.equal(lists, 0)
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height })
      const findings = await p.evaluate(async (n) => {
        await new Promise((res) =>
          requestAnimationFrame(() => requestAnimationFrame(res)),
        )
        const issues = [],
          box = (s) => document.querySelector(s).getBoundingClientRect()
        if (document.documentElement.scrollWidth > innerWidth)
          issues.push('width')
        if (n === 'home') {
          if (document.documentElement.scrollHeight !== innerHeight)
            issues.push('height')
          if (box('.enter b').width < 16) issues.push('arrow')
          const art = box('.sun'),
            x = art.x + art.width * 0.774,
            y = art.y + art.height * 0.5
          if (
            x > innerWidth - 8 ||
            x < box('.brand').right ||
            y < box('nav').bottom ||
            y > box('.enter').top
          )
            issues.push('crop')
        }
        if (
          n === 'token' &&
          box('.headline').right > box('.plot').left + 1 &&
          box('.headline').bottom > box('.plot').top
        )
          issues.push('plot')
        for (const el of document.querySelectorAll(
          'button, .cast a, h1, .headline strong, .title b, .phases, .line,.actions, .pair, .panel, .tools, .row, .directory, nav, .kv',
        )) {
          const r = el.getBoundingClientRect()
          if (!r.width) continue
          if (
            r.left < box('.brand').right - 1 ||
            r.right > innerWidth + 1 ||
            el.scrollWidth > el.clientWidth + 2
          )
            issues.push(el.className || el.nodeName)
        }
        return [...new Set(issues)]
      }, name)
      if (findings.length) errors.push([name, width, ...findings])
      if ([844, 721, 2560, 3840, 375].includes(width) && name !== 'docs')
        await p.screenshot({ path: folder + '/' + name + width + '.png' })
    }
    console.log(name, sizes.length, 'resizes')
  }
  console.log('issues', JSON.stringify(errors))
  assert.equal(errors.length, 0)
} finally {
  await browser.close()
}
