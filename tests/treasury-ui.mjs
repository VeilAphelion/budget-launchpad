import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { platform, owner, seed, treasuryTransfer } from '../treasury.mjs'
import { demo } from '../engine.mjs'
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(7000)
  const address = demo('alternate'),
    blockhash = demo('hash')
  const state = { owner, platform, seed, balance: 10000000, minimum: 329600 }
  await page.route('**/status', (r) => r.fulfill({ json: state }))
  await page.route('**/preview', (r) =>
    r.fulfill({
      json: {
        ...state,
        blockhash,
        fee: 5000,
        total: 1000000,
        left: 9000000,
        list: [{ address, lamports: 1000000 }],
      },
    }),
  )
  await page.goto('http://127.0.0.1:4207/')
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  await page.evaluate((address) => {
    window.phantom = {
      solana: {
        publicKey: address,
        connect: async () => {},
        signAndSendTransaction: async (tx) => {
          window.previewBytes = Array.from(tx.serializeMessage())
          return { signature: 'offline' }
        },
      },
    }
  }, address)
  for (const width of [360, 1366]) {
    await page.setViewportSize({ width, height: 800 })
    await page.fill('#rows', address + ' 0.001')
    await page.click('#check')
    await page.waitForSelector('#send')
    assert.match(await page.locator('#result').innerText(), /Network fee/)
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    )
    await page.fill('#rows', address + ' 0.002')
    assert.equal(await page.isVisible('#send'), false)
  }
  await page.fill('#rows', address + ' 0.001')
  await page.click('#check')
  await page.click('#send')
  await page.waitForFunction(() =>
    document.querySelector('#notice').textContent.includes('treasury owner'),
  )
  assert.equal(await page.evaluate(() => window.previewBytes), undefined)
  await page.evaluate((key) => (window.phantom.solana.publicKey = key), owner)
  await page.click('#check')
  await page.click('#send')
  await page.waitForFunction(() => window.previewBytes)
  assert.deepEqual(
    await page.evaluate(() => window.previewBytes),
    Array.from(
      treasuryTransfer(
        [{ address, sol: '0.001' }],
        blockhash,
      ).serializeMessage(),
    ),
  )
  console.log(
    'PASS wallet mock, message bytes, wrong owner, draft reset, mobile + desktop',
  )
} finally {
  await browser.close()
}
