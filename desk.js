import { symbolFor } from './signal.js'
import { dialIcon } from './instruments.js'
import { favorites } from './discovery.js'

const windows = { m5: '5m', h1: '1h', h6: '6h', h24: '24h' }
const number = (v, digits = 5) =>
  Number.isFinite(v)
    ? v.toLocaleString('en-US', { maximumSignificantDigits: digits })
    : '—'
const tint = (v) => (v == null ? '' : v < 0 ? 'red' : 'green')
const addressOk = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)
export function participants(rows) {
  const wallets = new Map()
  for (const row of rows) {
    if (
      !addressOk(row.wallet) ||
      !Number.isFinite(row.sol) ||
      !['buy', 'sell'].includes(row.side)
    )
      continue
    const wallet = wallets.get(row.wallet) || {
      key: row.wallet,
      buy: 0,
      sell: 0,
      count: 0,
    }
    wallet[row.side] += row.sol
    wallet.count++
    wallets.set(row.wallet, wallet)
  }
  return [...wallets.values()].sort((a, b) => b.buy + b.sell - (a.buy + a.sell))
}
export function desk(root, x, { esc, money, delta, short, kv, utc }) {
  const $ = (s) => document.querySelector(s)
  const saved = favorites()
  const { mint, pair } = x
  const link = (href, name) =>
    '<a target="_blank" rel="noopener noreferrer" href="' +
    esc(href) +
    '">' +
    esc(name) +
    ' ↗</a>'
  const wallet = (k) =>
    addressOk(k) ? link('https://solscan.io/account/' + k, short(k)) : '—'
  const header = $('.liveTitle')
  header
    .querySelector('.assetBanner')
    .insertAdjacentHTML(
      'beforeend',
      '<button class="saveAsset" aria-label="Watchlist"></button>',
    )
  const star = header.querySelector('.saveAsset')
  function mark() {
    const on = saved.ids.has(mint)
    if (!star.firstElementChild) star.innerHTML = symbolFor('star')
    star.title = on ? 'Remove from watchlist' : 'Add to watchlist'
    star.setAttribute('aria-pressed', String(on))
  }
  star.onclick = () => {
    saved.toggle(mint)
    mark()
  }
  mark()
  const metrics = document.createElement('div')
  metrics.className = 'marketReadout'
  header.append(metrics)
  metrics.append(root.querySelector('.headline'))
  metrics.insertAdjacentHTML(
    'beforeend',
    '<div><small>Volume · 24h</small><strong></strong></div><div><small>Liquidity</small><strong></strong></div><div><small>Trades · 24h</small><strong></strong></div>',
  )
  const flow = $('.flowBox')
  const permissions = document.createElement('section')
  permissions.className = 'permissions'
  permissions.hidden = true
  flow.after(permissions)
  flow.innerHTML =
    '<h2 class="deskBar">Market activity</h2><div class="timeStats" role="group" aria-label="Activity period">' +
    Object.entries(windows)
      .map(
        ([k, v]) => '<button data-span="' + k + '">' + v + '<b></b></button>',
      )
      .join('') +
    '</div><div class="activitySummary"></div>'
  const activity = flow.querySelector('.activitySummary')
  let period = 'h24'
  const gauge = document.createElement('div')
  gauge.className = 'flowGauge'
  gauge.setAttribute('aria-hidden', 'true')
  flow
    .querySelector('.deskBar')
    .insertAdjacentHTML('afterbegin', dialIcon('candles'))
  function renderFlow() {
    const t = x.txns?.[period] || {}
    const total = t.buys != null && t.sells != null ? t.buys + t.sells : null
    for (const btn of flow.querySelectorAll('[data-span]')) {
      const val = x.txns?.[btn.dataset.span] || { change: null }
      btn.setAttribute('aria-pressed', String(btn.dataset.span === period))
      const pct = btn.querySelector('b')
      pct.textContent = delta(val)
      pct.className = tint(val.change)
    }
    const pct = total ? (100 * t.buys) / total : 0
    if (!gauge.isConnected) {
      activity.innerHTML =
        '<div class="flowLabels"><b class="green"></b><b class="red"></b></div>'
      activity.append(gauge, document.createElement('div'))
    }
    activity.querySelector('.green').textContent = number(t.buys, 10) + ' buys'
    activity.querySelector('.red').textContent = number(t.sells, 10) + ' sells'
    gauge.hidden = !total
    gauge.style.setProperty('--fractionBuy', pct / 100)
    gauge.title = total
      ? pct.toFixed(1) + '% buys · ' + (100 - pct).toFixed(1) + '% sells'
      : ''
    // The market header already shows both 24-hour totals.
    activity.lastElementChild.innerHTML =
      (period === 'h24'
        ? ''
        : kv('Volume · ' + windows[period], money(t.volume)) +
          kv('Trades · ' + windows[period], number(total, 10))) +
      '<small>DEX Screener · ' +
      utc(x.time) +
      '</small>'
  }
  for (const b of flow.querySelectorAll('[data-span]'))
    b.onclick = () => {
      period = b.dataset.span
      renderFlow()
    }
  const panel = $('.belowMarket')
  const tabs = { trades: 'Trades', wallets: 'Wallets', info: 'Token details' }
  panel.innerHTML =
    '<div class="tradeTabs"><div class="logTabs">' +
    Object.entries(tabs)
      .map(
        ([key, label]) =>
          '<button data-log="' + key + '">' + label + '</button>',
      )
      .join('') +
    '</div><div class="tradeFilters"><select aria-label="Filter trades"><option value="">All trades</option><option value="buy">Buys</option><option value="sell">Sells</option></select><button class="pauseLog" aria-pressed="false">Pause</button></div></div><section class="marketTrades"><div class="tradeRow headings"><span>Time UTC</span><span>Side</span><span>SOL</span><span>Tokens</span><span>Est. cap</span><span>Wallet</span></div><div class="prints" tabindex="0" aria-label="Recent trades">Waiting for trades…</div></section><section hidden class="walletPane"><div class="walletRow headings"><span>Wallet</span><span>Trades</span><span>Bought · SOL</span><span>Sold · SOL</span></div><div class="walletList" tabindex="0" aria-label="Wallet activity"></div></section><section hidden class="marketDetails"><div class="assetStats"></div><div class="chainInfo">Checking on-chain data…</div></section><div class="logFoot"><span></span><div class="marketLinks">' +
    link('https://pump.fun/coin/' + mint, 'Pump.fun') +
    link('https://solscan.io/token/' + mint, 'Solscan') +
    '</div></div>'
  const logs = panel.querySelector('.prints'),
    filters = panel.querySelector('.tradeFilters'),
    select = filters.querySelector('select'),
    pause = filters.querySelector('button')
  let latest = [],
    frozen = null,
    active = 'trades'
  // Keep links stable during keyboard inspection. The chart continues to tick.
  panel.addEventListener('focusin', (e) => {
    if (
      !frozen &&
      e.target.matches('.prints a:focus-visible,.walletList a:focus-visible')
    ) {
      frozen = latest.slice()
      pause.textContent = 'Resume'
      pause.setAttribute('aria-pressed', 'true')
      panel.querySelector('.logFoot span').textContent =
        'Paused · Resume to see new trades'
    }
  })
  function draw() {
    const rows = frozen || latest
    const visible = select.value
      ? rows.filter((v) => v.side === select.value)
      : rows
    const foot = panel.querySelector('.logFoot span')
    if (active === 'trades') {
      const list = visible.slice(0, 100)
      logs.innerHTML =
        list
          .map(
            (v) =>
              '<div class="tradeRow">' +
              link(
                'https://solscan.io/tx/' + v.signature,
                new Date(v.t * 1000).toISOString().slice(11, 19),
              ) +
              '<b class="' +
              (v.side === 'sell' ? 'red' : 'green') +
              '">' +
              esc(v.side) +
              '</b><span>' +
              number(v.sol) +
              '</span><span>' +
              number(v.qty, 6) +
              '</span><span>' +
              money(v.cap) +
              '</span><span>' +
              wallet(v.wallet) +
              '</span></div>',
          )
          .join('') ||
        (rows.length ? 'No matching trades.' : 'Waiting for trades…')
      foot.textContent =
        (frozen ? 'Paused · ' : '') +
        list.length +
        ' recent trades · Select a time to view the transaction'
    } else if (active === 'wallets') {
      const list = participants(rows)
      panel.querySelector('.walletList').innerHTML =
        list
          .map(
            (v) =>
              '<div class="walletRow">' +
              wallet(v.key) +
              '<span>' +
              v.count +
              '</span><span class="green">' +
              number(v.buy) +
              '</span><span class="red">' +
              number(v.sell) +
              '</span></div>',
          )
          .join('') || 'Waiting for wallet data…'
      foot.textContent =
        (frozen ? 'Paused · ' : '') +
        'By SOL volume in ' +
        rows.length +
        ' recent trades'
    } else foot.textContent = 'External token · BUDGET fee rules unverified'
  }
  const buttons = [...panel.querySelectorAll('[data-log]')]
  function switchLog(key) {
    active = key
    for (const btn of buttons)
      btn.setAttribute('aria-pressed', String(btn.dataset.log === key))
    panel.querySelector('.marketTrades').hidden = key !== 'trades'
    panel.querySelector('.walletPane').hidden = key !== 'wallets'
    panel.querySelector('.marketDetails').hidden = key !== 'info'
    filters.hidden = key === 'info'
    select.hidden = key !== 'trades'
    draw()
  }
  buttons.forEach((b) => (b.onclick = () => switchLog(b.dataset.log)))
  select.onchange = () => {
    logs.scrollTop = 0
    draw()
  }
  pause.onclick = () => {
    frozen = frozen ? null : latest.slice()
    pause.setAttribute('aria-pressed', String(!!frozen))
    pause.textContent = frozen ? 'Resume' : 'Pause'
    if (!frozen)
      logs.scrollTop = panel.querySelector('.walletList').scrollTop = 0
    draw()
  }
  switchLog(active)
  panel.querySelector('.assetStats').innerHTML =
    kv('Mint', mint) +
    kv('Pair', pair) +
    kv('Quote', 'SOL') +
    kv(
      'Pair created',
      x.created
        ? new Date(x.created).toISOString().slice(0, 16).replace('T', ' ') +
            ' UTC'
        : '—',
    ) +
    '<div class="marketLinks">' +
    (x.links || []).map(([host, url]) => link(url, host)).join('') +
    '</div>'
  const expand = root.querySelector('.expandChart')
  const grid = root.closest('.tradeGrid')
  expand.innerHTML = dialIcon('expand', 15)
  expand.onclick = () => {
    const wide = grid.classList.toggle('chartWide')
    expand.setAttribute('aria-pressed', String(wide))
    expand.title = wide ? 'Restore chart' : 'Expand chart'
    expand.setAttribute('aria-label', expand.title)
  }
  grid.onkeydown = (e) => {
    if (e.key === 'Escape' && grid.classList.contains('chartWide')) {
      expand.click()
      expand.focus()
    }
  }
  return {
    permissions(m) {
      const state = (value) =>
        value === null ? 'Revoked' : value ? 'Enabled' : 'Unknown'
      permissions.hidden = false
      permissions.innerHTML =
        '<h2 class="deskBar">On-chain details</h2>' +
        kv(
          'Token standard',
          m.tokenProgram.startsWith('Tokenz') ? 'Token-2022' : 'SPL',
        ) +
        kv('Mint authority', state(m.mintAuthority)) +
        kv('Freeze authority', state(m.freeze)) +
        '<button class="showDetails">View token details →</button>'
      permissions.querySelector('button').onclick = () => {
        switchLog('info')
        panel.scrollIntoView({ block: 'nearest' })
        panel.querySelector('[data-log=info]').focus({ preventScroll: true })
      }
    },
    stats() {
      const values = metrics.querySelectorAll('strong')
      values[1].textContent = money(x.volume)
      values[2].textContent = money(x.liquidity)
      const t = x.txns?.h24
      values[3].textContent = number(
        t?.buys != null && t?.sells != null ? t.buys + t.sells : null,
        10,
      )
      metrics.querySelector('.headline span').className = tint(x.change)
      renderFlow()
    },
    update(data) {
      latest = data
      if (!frozen && active !== 'info') draw()
    },
  }
}
