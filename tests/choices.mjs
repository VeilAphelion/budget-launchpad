import { launch, settings } from '../sandbox.mjs'
import { makePlan } from '../deployment.mjs'
import { demo } from '../engine.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
})
try {
  for (const width of [1440, 390, 320]) {
    const p = await browser.newPage({
      locale: 'ru-RU',
      timezoneId: 'America/New_York',
      viewport: { width, height: 960 },
      deviceScaleFactor: width > 900 ? 0.78 : 1,
      reducedMotion: 'reduce',
    })
    p.setDefaultTimeout(3500)
    const errors = []
    p.on('pageerror', (e) => {
      console.error(e.message)
      errors.push(e.message)
    })
    await p.goto('http://127.0.0.1:' + (process.env.PORT || 4195) + '/#create')
    const step = (n) => p.click('[data-step="' + n + '"]')
    const select = async (k, n) => {
      const key = '[data-pick="' + k + '"] [data-choice="' + n + '"]'
      await p.click(key)
      assert.equal(await p.getAttribute(key, 'aria-pressed'), 'true')
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        k + ' ' + n + ' ' + width,
      )
      assert.doesNotMatch(
        await p.locator('#form').innerText(),
        /bps|basis points/i,
      )
    }
    const snap = async (k) => {
      if (width === 320) return
      await p.evaluate(() => {
        document.querySelector('#toast').textContent = ''
        scrollTo(0, 0)
      })
      await p.locator('#form>div>.panel:visible').screenshot({
        path:
          'afterglow-preview/' + k + (width === 390 ? '-mobile' : '') + '.png',
      })
    }
    let payload,
      creates = 0
    await p.route('**/api/create', (route) => {
      creates++
      payload = route.request().postDataJSON()
      return route.fulfill({
        status: 400,
        json: { error: 'Local test capture' },
      })
    })
    await p.fill('[name=name]', 'Sunset')
    await p.fill('[name=symbol]', 'DUSK')
    await step(1)
    await snap('launch-type')
    assert.equal(
      await p
        .locator(
          'input[type="datetime-local"], input[type=date],input[type=time]',
        )
        .count(),
      0,
    )
    assert.equal(
      await p
        .locator(
          '#timing,[name=gate],[name=team],[name=previous],[name=collateral],[name=collection]',
        )
        .count(),
      0,
    )
    await step(2)
    assert.equal(await p.inputValue('#mode'), '8')
    assert.equal(await p.locator('#burn,#autoCto,[name=salary]').count(), 0)
    await snap('pay-simple')
    const checkSteps = async () => {
      assert.deepEqual(await p.locator('.phases button').allTextContents(), [
        '01Token',
        '02Launch type',
        '03Fees',
      ])
      assert.equal(await p.locator('#form > div > .panel').count(), 3)
      assert.equal(
        await p.locator('[data-pick=pay] [data-choice="9"]').count(),
        0,
      )
    }
    await checkSteps()
    const open = async () => {
      if (await p.isVisible('#buyLock')) await step(2)
      await p.click('#submit')
      await p.waitForSelector('#launchDialog[open]')
      assert.equal(await p.getAttribute('#form', 'data-number'), '03')
      assert.ok(
        await p
          .locator('#launchDialog')
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      )
    }
    const cancel = async () => {
      await p.click('#cancelLaunch')
      assert.equal(await p.locator('#launchDialog').count(), 0)
    }
    const ready = () =>
      p.waitForFunction(
        () => document.querySelector('#confirmLaunch')?.disabled === false,
      )
    const confirm = async () => {
      const before = creates
      await p.click('#confirmLaunch')
      await p.waitForFunction(() => !document.querySelector('#submit').disabled)
      assert.equal(creates, before + 1)
      assert.equal(Object.hasOwn(payload, 'future'), false)
      assert.equal(Object.hasOwn(payload, 'futureBps'), false)
    }
    assert.ok(await p.isVisible('[name=community]'))
    assert.equal(await p.inputValue('[name=community]'), '')
    await p.fill('[name=community]', settings.community)
    await p.fill('[data-unit=devBps]', '65')
    await p.click('#feeExample summary')
    assert.match(await p.locator('#splitSample').innerText(), /0.6175 SOL/)
    await open()
    assert.match(await p.locator('#review').innerText(), /61.75% to you/)
    await cancel()
    assert.equal(creates, 0)
    assert.equal(await p.inputValue('[data-unit=devBps]'), '65')
    await p.fill('[data-unit=devBps]', '60')
    await p.focus('#submit')
    await p.keyboard.press('Enter')
    assert.ok(await p.isVisible('#review'))
    await p.keyboard.press('Escape')
    assert.equal(await p.locator('#launchDialog').count(), 0)
    assert.equal(creates, 0)
    await open()
    await p.locator('#launchDialog').screenshot({
      path: 'afterglow-preview/launch-confirm-' + width + '.png',
    })
    assert.match(await p.locator('#launchTitle').innerText(), /sunset.*dusk/i)
    assert.match(await p.locator('#review').innerText(), /57% to you/)
    assert.doesNotMatch(
      await p.locator('#review').innerText(),
      /Standard|Automatic CTO|No developer buy|Team approvals|Signatures|Future launch|No participant pool|tax|Remaining fees/i,
    )
    await confirm()
    assert.equal(payload.devBps, '6000')
    assert.equal(payload.mode, 'Dynamic Fees')
    assert.equal(payload.timeout, 604800)
    assert.equal(payload.community, settings.community)
    await step(1)
    assert.deepEqual(
      await p.locator('[data-pick=access] button').allTextContents(),
      ['Public', 'Invite', 'Holders'],
    )
    assert.equal(await p.locator('[name=kind] option').count(), 3)
    for (const n of [1, 2, 0]) {
      await select('access', n)
      if (n === 1) {
        await p.fill('[name=invites]', settings.voters[0])
        await p.click('#addInvite')
      }
      if (n) await snap(n === 1 ? 'invite-simple' : 'holders-simple')
      await step(2)
      await select('pay', 8)
      assert.equal(await p.isDisabled('#submit'), false)
      if (n === 1) await snap('creator-split')
      await open()
      await ready()
      assert.match(
        await p.locator('#review').textContent(),
        /BUDGET fee/,
      )
      if (width === 1440) {
        payload = null
        await confirm()
        assert.ok(payload)
        if (n) {
          assert.ok(payload.rate > 1000000)
          assert.equal(+payload.maxTax, 100)
          assert.ok(
            Math.abs(+payload.deadlineLaunch - Date.now() / 1000 - 86400) < 10,
          )
        }
        const c = { ...settings, budgetMint: demo('budget') }
        const token = launch(
          { ...payload, owner: c.owner, mint: demo('test-ui') },
          c,
        )
        const plan = makePlan(c, token, payload)
        assert.equal(plan?.mode || 0, n)
        assert.equal(token.mode, 'Dynamic Fees')
        assert.equal(payload.timeout, 604800)
        assert.equal(token.policy.timeout, 604800)
        assert.deepEqual(token.shares, [[token.vault, 10000]])
      } else await cancel()
      await step(1)
    }
    await step(2)
    assert.deepEqual(
      await p
        .locator('[data-pick] button')
        .evaluateAll((nodes) =>
          nodes
            .filter(
              (x) =>
                x.closest('[data-pick]').dataset.pick !== 'route' &&
                /\s/.test(x.textContent.trim()),
            )
            .map((x) => x.textContent),
        ),
      [],
    )
    await step(2)
    assert.deepEqual(
      await p.locator('[data-pick=pay] button').allTextContents(),
      ['Sharing', 'Milestones', 'Limit', 'Zero'],
    )
    for (const n of [0, 2, 7, 8]) {
      await select('pay', n)
      await checkSteps()
      assert.equal(await p.isVisible('[name=community]'), n !== 7)
      assert.equal(await p.isVisible('[data-unit=devBps]'), n !== 7)
      assert.equal(await p.isVisible('[name=target]'), n === 0)
      assert.equal(await p.isVisible('[name=cap]'), n === 2)
      if (n === 0 || n === 2) {
        await select('route', 4)
        assert.equal(await p.isVisible('[name=community]'), false)
        assert.equal(await p.inputValue('[name=devBps]'), '10000')
        await open()
        assert.match(await p.innerText('#review'), /Creator wallet/)
        assert.doesNotMatch(await p.innerText('#review'), /second creator/i)
        await confirm()
        assert.equal(payload.community, undefined)
        assert.equal(payload.devBps, '10000')
        await select('route', 0)
        assert.equal(await p.inputValue('[name=devBps]'), '6000')
        assert.equal(await p.inputValue('[name=community]'), settings.community)
      }
      assert.ok(await p.isVisible('[data-pick=route]'))
      assert.equal(await p.locator('#useLimit').count(), 0)
      for (const route of [1, 2]) {
        await select('route', route)
        assert.equal(await p.isVisible('[name=community]'), false)
        assert.equal(await p.isDisabled('[name=community]'), true)
        assert.equal(await p.isVisible('#bands'), n === 2)
        assert.equal(await p.isDisabled('#submit'), false)
        await open()
        assert.doesNotMatch(
          await p.textContent('#review'),
          /community wallet|"community"|other wallet|shared with/i,
        )
        assert.match(
          await p.innerText('#review'),
          route === 1 ? /Buy & burn/ : /Buy & lock/,
        )
        await confirm()
        assert.equal(+payload.buyback, route)
        assert.equal(Object.hasOwn(payload, 'community'), false)
        const c = { ...settings, budgetMint: demo('budget') }
        const project = launch(
          { ...payload, owner: c.owner, mint: demo('ui-route') },
          c,
        )
        const plan = makePlan(c, project, payload)
        assert.equal(plan.buyback, n === 2 ? route : route + 2)
      }
      await select('route', n === 7 ? 0 : 3)
      assert.ok(await p.isDisabled('[name=community]'))
      assert.match(await p.innerText('.receipt'), /Token holders/)
      await open()
      await confirm()
      assert.equal(payload.holderFees,'1')
      assert.equal(+payload.buyback,0)
      assert.equal(payload.community,undefined)
      if(n === 7) continue
      await select('route', 0)
      assert.ok(await p.isVisible('[name=community]'))
      assert.ok(
        await p
          .locator('[name=community]')
          .evaluate((el) => el.required && !el.disabled),
      )
      assert.equal(
        await p
          .locator(
            '#futureHelp, [name=future], [name=futureBps], [data-unit=futureBps]',
          )
          .count(),
        0,
      )
      assert.equal(await p.isVisible('#feeExample'), true)
      await open()
      assert.ok(await p.isVisible('#review'))
      assert.equal(await p.isVisible('#checkNotice'), n !== 7)
      assert.doesNotMatch(
        await p.textContent('#review'),
        /Future launch|Future token|"future"/i,
      )
      assert.doesNotMatch(
        await p.locator('#review').innerText(),
        /Holder payouts|Automatic CTO|Team approvals|No developer buy/,
      )
      await cancel()
    }
    assert.equal(
      await p.locator('[name=timeout],[name=takeover],#teamRelease').count(),
      0,
    )
    assert.equal(
      await p
        .locator('[data-opt],[data-unit=start],[name=age],[name=minimum]')
        .count(),
      0,
    )
    await select('pay', 8)
    assert.equal(await p.inputValue('[name=devBps]'), '6000')
    await p.fill('[data-unit=devBps]', '100')
    assert.equal(await p.isDisabled('#submit'), true)
    await p.fill('[data-unit=devBps]', '60')
    await step(2)
    await p.focus('[data-pick=pay] [data-choice="2"]')
    await p.keyboard.press('Enter')
    assert.equal(await p.inputValue('#mode'), '2')
    assert.equal(await p.inputValue('[name=buyback]'), '0')
    for (const n of [0, 1, 2, 1]) await select('route', n)
    const set = async (k, a, b) => {
      await p.fill('[data-unit="' + k + '"]', a)
      assert.equal(await p.inputValue('[name="' + k + '"]'), b)
    }
    await set('devBps', '100.1', '')
    await set('devBps', '12.345', '')
    await set('devBps', '12.34', '1234')
    await set('devBps', '60', '6000')
    await snap('split')
    assert.equal(await p.isVisible('#marketOptions'), false)
    assert.match(await p.innerText('#bands'), /70% at \$100,000/)
    assert.equal(await p.locator('[data-unit=slip]').count(), 0)
    assert.equal(await p.inputValue('[name=slip]'), '300')
    await open()
    assert.equal(await p.locator('#review .extra').count(), 0)
    assert.doesNotMatch(
      await p.locator('#form').innerText(),
      /bps|basis points/i,
    )
    assert.equal(await p.isDisabled('#submit'), false)
    await cancel()
    await select('pay', 8)
    assert.equal(await p.inputValue('[name=buyback]'), '0')
    await select('route', 0)
    assert.ok(await p.isVisible('#feeRoutes'))
    assert.equal(await p.isVisible('#buyLock'), false)
    await step(1)
    assert.ok(await p.isVisible('[name=dev]'))
    for (const amount of ['0.1', '0.5', '1', '0']) {
      await p.click('[data-dev="' + amount + '"]')
      assert.equal(+(await p.inputValue('[name=dev]')), +amount)
      assert.equal(await p.isVisible('#devOptions'), +amount > 0)
      assert.equal(await p.isVisible('#lockTerms'), false)
    }
    assert.equal(await p.isVisible('[name=vest]'), false)
    await p.fill('[name=dev]', '0.1')
    assert.equal(await p.inputValue('[name=vest]'), '4')
    const devButtons = p.locator('[data-pick=devAction] button')
    assert.deepEqual(await devButtons.allTextContents(), ['Lock', 'Burn'])
    const unselected = async () => {
      assert.deepEqual(
        await devButtons.evaluateAll((buttons) =>
          buttons.map((b) => b.ariaPressed),
        ),
        ['false', 'false'],
      )
      assert.equal(await p.inputValue('[name=vest]'), '4')
      assert.equal(await p.isVisible('#lockTerms'), false)
    }
    await unselected()
    await snap('dev-buy')
    await select('devAction', 1)
    await devButtons.first().press('Space')
    await unselected()
    await select('devAction', 1)
    await select('devAction', 2)
    assert.equal(await devButtons.first().getAttribute('aria-pressed'), 'false')
    assert.equal(await p.isVisible('#lockTerms'), false)
    await devButtons.last().click()
    await unselected()
    for (const [choice, id, copy] of [
      [0, '4', /Sent to your wallet at launch/],
      [2, '5', /100% permanently burned at launch/],
    ]) {
      if (choice) await select('devAction', choice)
      await open()
      await ready()
      assert.match(await p.textContent('#review'), copy)
      await confirm()
      assert.equal(payload.vest, id)
      assert.equal(payload.devBurnPct, choice ? '100' : undefined)
      for (const key of ['duration', 'expiry', 'forfeit', 'thresholds'])
        assert.ok(!Object.hasOwn(payload, key))
      await step(1)
    }
    const burnInput = p.locator('[name=devBurnPct]')
    for (const share of [25, 50, 75, 100]) {
      await p.click('[data-dev-burn="' + share + '"]')
      assert.equal(await burnInput.inputValue(), String(share))
      assert.equal(
        await p.innerText('#devBurnResult'),
        share + '% burned · ' + (100 - share) + '% to your wallet',
      )
    }
    await p.click('[data-dev-burn="25"]')
    await snap('dev-burn')
    for (const invalid of ['0', '100.01', '0.001', '']) {
      await burnInput.fill(invalid)
      assert.equal(await p.isDisabled('#submit'), true)
    }
    await burnInput.fill('33.33')
    await open()
    await ready()
    assert.match(
      await p.textContent('#review'),
      /33.33% burned · 66.67% to your wallet/,
    )
    await confirm()
    assert.equal(payload.vest, '6')
    assert.equal(payload.devBurnPct, '33.33')
    await step(1)
    await p.click('[data-dev="0"]')
    await p.click('[data-dev="0.1"]')
    assert.equal(await p.inputValue('[name=vest]'), '4')
    await select('devAction', 1)
    assert.equal(await p.isVisible('#lockMode'), true)
    assert.deepEqual(
      await p
        .locator('#lockMode option')
        .evaluateAll((options) => options.map((x) => [x.value, x.textContent])),
      [
        ['0', 'Time lock'],
        ['1', 'Linear vesting'],
        ['3', 'Earn by milestones'],
      ],
    )
    assert.equal(await p.locator('[name=steps],#stepsGroup').count(), 0)
    await p.selectOption('#lockMode', '1')
    assert.match(
      await p.innerText('[data-pick=devAction] .choiceHelp'),
      /second by second/,
    )
    assert.match(
      await p.innerText('#releaseHint'),
      /50% after 15 days · 100% after 30 days/,
    )
    await snap('dev-linear')
    await p.fill('[data-unit=duration]', '7')
    assert.match(
      await p.innerText('#releaseHint'),
      /50% after 3\.5 days · 100% after 7 days/,
    )
    await p.fill('[data-unit=duration]', '30')
    await step(2)
    await select('pay', 2)
    const recipient = demo('saved-recipient')
    await p.fill('[name=community]', recipient)
    for (const route of [1, 2]) {
      await select('route', route)
      await open()
      await ready()
      const review = await p.innerText('#review')
      assert.match(review, /Dev buy\s+0[.,]1 SOL/)
      assert.match(review, route === 1 ? /Buy & burn/ : /Buy & lock/)
      await confirm()
      assert.equal(payload.dev, '0.1')
      assert.equal(payload.vest, '1')
      assert.equal(payload.devBurnPct, undefined)
      assert.equal(+payload.buyback, route)
    }
    await select('pay', 8)
    assert.equal(await p.inputValue('[name=buyback]'), '0')
    assert.ok(await p.isVisible('[name=community]'))
    await select('route', 0)
    assert.equal(await p.inputValue('[name=community]'), recipient)
    await open()
    await ready()
    assert.match(await p.textContent('#review'), /Released over 30 days/)
    assert.ok((await p.textContent('#review')).includes(recipient))
    await cancel()
    await step(1)
    await p.selectOption('#lockMode', '3')
    assert.equal(await p.isVisible('#releaseHint'), false)
    assert.ok(await p.isVisible('#marketOptions'))
    assert.equal(await p.isVisible('[data-unit=expiry]'), false)
    assert.match(await p.innerText('#marketOptions'), /10% unlocks/)
    const goal = p.locator('#thresholdsGroup input').first()
    await snap('dev-milestones')
    await goal.fill('500000')
    assert.equal(await p.isDisabled('#submit'), true)
    await goal.fill('150000')
    await p.selectOption('[name=forfeit]', '1')
    await p.fill('[data-unit=expiry]', '45')
    await open()
    await ready()
    assert.match(await p.textContent('#review'), /Earn by milestones/)
    assert.match(await p.textContent('#review'), /25% at \$150,000/)
    await confirm()
    assert.equal(payload.vest, '3')
    assert.equal(payload.thresholds, '150000,500000,1000000,5000000')
    assert.equal(payload.expiry, '3888000')
    assert.equal(payload.forfeit, '1')
    assert.equal(Object.hasOwn(payload, 'steps'), false)
    await checkSteps()
    await step(1)
    await p.selectOption('#lockMode', '0')
    assert.equal(await p.isVisible('#marketOptions'), false)
    const beforeCancel = creates
    let release
    const pause = new Promise((done) => {
      release = done
    })
    await p.route(
      '**/api/first-purchase',
      async (r) => {
        await pause
        await r
          .fulfill({ json: { rate: 5555555, maxTax: 100 } })
          .catch(() => {})
      },
      { times: 1 },
    )
    const sent = p.waitForRequest((r) =>
      r.url().endsWith('/api/first-purchase'),
    )
    await open()
    await sent
    assert.ok(await p.isDisabled('#confirmLaunch'))
    await cancel()
    release()
    assert.equal(creates, beforeCancel)
    await p.route(
      '**/api/first-purchase',
      (r) => r.fulfill({ status: 400, json: { error: 'No quote' } }),
      { times: 1 },
    )
    await open()
    await p.waitForSelector('#retryBuy')
    assert.equal(await p.isDisabled('#confirmLaunch'), true)
    await p.click('#retryBuy')
    await ready()
    assert.match(await p.locator('#creationTax').innerText(), /Protected/)
    await p.hover('#confirmLaunch')
    const review = await p.locator('#launchDialog').evaluate((dialog) => {
      const quote = dialog.querySelector('#creationTax')
      const button = dialog.querySelector('#confirmLaunch')
      return {
        overflow: dialog.scrollWidth > dialog.clientWidth,
        border: getComputedStyle(quote).borderBottomWidth,
        lastRow: quote.matches(':last-child')
          ? getComputedStyle(quote.querySelector('.kv')).borderBottomWidth
          : '0px',
        hover: getComputedStyle(button).backgroundColor,
      }
    })
    assert.deepEqual(review, {
      overflow: false, border: '0px', lastRow: '0px', hover: 'rgba(0, 0, 0, 0)',
    })
    await cancel()
    await step(1)
    await p.fill('[name=dev]', '0')
    await open()
    assert.equal(await p.locator('#creationTax').count(), 0)
    await cancel()
    await step(0)
    await p.fill('[name=symbol]', 'BUDGET')
    await step(1)
    await select('access', 0)
    await step(2)
    await select('pay', 7)
    await p.check('[name=retainFees]')
    assert.ok(await p.isHidden('#feeRoutes'))
    await open()
    assert.match(await p.locator('#launchDialog').innerText(), /100% · no withdrawals/)
    await confirm()
    assert.equal(payload.retainFees, '1')
    assert.equal(payload.community, undefined)
    assert.equal(payload.holderFees, undefined)
    await select('pay', 0)
    await p.fill('[data-unit=devBps]', '100')
    assert.ok(await p.isHidden('#recipient'))
    assert.equal(await p.getAttribute('[data-pick=route] [data-choice="4"]', 'aria-pressed'), 'true')
    await open()
    assert.match(await p.locator('#launchDialog').innerText(), /All net fees to you/)
    await confirm()
    assert.equal(payload.devBps, '10000')
    assert.equal(payload.community, undefined)
    assert.equal(payload.retainFees, undefined)
    await p.goto(
      'http://127.0.0.1:' + (process.env.PORT || 4195) + '/#docs/cto',
    )
    await p.waitForSelector('#cto')
    assert.match(await p.locator('.docs').innerText(), /Every 6 hours/)
    assert.deepEqual(errors, [])
    await p.close()
    console.log(width, 'OK')
  }
} finally {
  await browser.close()
}
