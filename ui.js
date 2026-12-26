import { developerPage, ruleExamples } from './launch-pages.js'
import { entrance, changePage } from './entrance.js'
import { followPointer } from './stardust.js'
import { orbitFilm } from './circuit.js'
import { symbolFor, highlight, backdrop } from './signal.js'
import { navOrbit, speedMark } from './speed.js'
import { mountGuide } from './guide.js'
import { editionHome } from './editions.js'
import { verifyFees, feeNotice } from './fee-policy.js'
import { signViaJito } from './wallet-send.js'
import { mountDashboard } from './dashboard.js'
import { holderLevels } from './tiers.mjs'
import {
  inviteFields,
  levelFields,
  deliveryFields,
  setupPool,
  connectPool,
} from './pool-editor.js'
import { dialIcon } from './instruments.js'
import { studio } from './studio.js'
import {
  optionsFor,
  conflictFor,
  payoutMode,
  creatorTimeout,
  automaticCTO,
  paysHolders,
  sharedFees,
  SHARED_RETAIN,
  devBurnShare,
} from './compatibility.mjs'
import { terminal } from './markets.js'
import { viewControl } from './discovery.js'
import {
  access,
  policies,
  routes,
  picker,
  connectPicker,
  humanUnits,
  example,
  readable,
  fourValues,
} from './choices.js'
import { windowTitle, connectDesktop, welcome, keyFace, bindNav } from './desktop.js'
import {
  proofSeal,
  chartInteraction,
  animateScene,
} from './afterglow.js'
import {
  Wallet,
  ArrowRight,
  ArrowUpRight,
  Search,
  SlidersHorizontal,
  ChevronDown,
  Clock,
  Landmark,
  ChartNoAxesCombined,
  FileCheck2,
  Users,
  GitBranch,
  HeartPulse,
  ShieldCheck,
  Split,
  Copy,
  Download,
  RefreshCw,
  TrendingUp,
  Check,
  ArrowLeft,
  Filter,
} from 'lucide'
const $ = (s) => document.querySelector(s),
  esc = (v) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
const ico = (paths, n = 17) =>
  '<svg width="' +
  n +
  '" height="' +
  n +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  paths
    .map(
      ([tag, att]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(att)
          .map(([k, v]) => k + '="' + v + '"')
          .join(' ') +
        '/>',
    )
    .join('') +
  '</svg>'
const icons = [
  ChartNoAxesCombined,
  Clock,
  Landmark,
  HeartPulse,
  FileCheck2,
  Users,
  GitBranch,
  ShieldCheck,
  Split,
  Wallet,
]
const money = (n) =>
    n == null ? '—' : '$' + Math.round(n).toLocaleString('en-US'),
  sol = (n) =>
    (n / 1e9).toLocaleString('en-US', { maximumFractionDigits: 9 }) + ' SOL',
  short = (s) => (s ? s.slice(0, 5) + '…' + s.slice(-4) : '—')
let config,
  items,
  owner,
  token,
  form = {},
  pending = {},
  timer,
  routeId = 0
const api = async (path, data, signal) => {
  const r = await fetch(
    '/api/' + path,
    data
      ? {
          method: 'POST',
          signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        }
      : {signal},
  )
  const x = await r.json()
  if (!r.ok) throw Error(x.error)
  return x
}
const popup = (html) => {
  $('#modal').innerHTML = html
  $('#modal').tabIndex = -1
  $('dialog').showModal()
  $('#modal').focus({ preventScroll: true })
  $('dialog').scrollTop = 0
}
$('#close').onclick = () => $('dialog').close()
function toast(msg) {
  $('#toast').textContent = msg
  clearTimeout(timer)
  timer = setTimeout(() => ($('#toast').textContent = ''), 5200)
}
let walletEvents
function nav(page) {
  document.body.dataset.page = page || 'home'
  const label = {
    index: 'Launchpad',
    market: 'Terminal',
    rules: 'Fee rules',
    token: 'Token',
    dashboard: 'My tokens',
    profile: 'Developer',
    docs: 'Docs',
    faq: 'FAQ',
    create: 'Create',
  }[page]
  const links = [
    ['index', 'Explore'],
    ['create', 'Create'],
    ['dashboard', 'My tokens'],
    ['faq', 'FAQ'],
    ['docs', 'Docs'],
  ]
  const section =
    { market: 'index', token: 'index', rules: 'docs', profile: 'dashboard' }[
      page
    ] || page
  const menuItems = links
    .map(
      ([key, title]) =>
        `<a class="deskLink" href="#${key}" ${section === key ? 'aria-current="page"' : ''}>${key==='docs'?keyFace(key):''}${title}${navOrbit()}</a>`,
    )
    .join('')
  $('#nav').innerHTML =
    windowTitle() +
    `<nav aria-label="Main">${menuItems}</nav>
    <button id="wallet" type="button" title="${owner ? 'Disconnect wallet' : 'Connect wallet'}">${owner ? keyFace('wallet') + esc(short(owner)) : 'Connect wallet'}</button>`
  connectDesktop(label)
  bindNav($('#nav nav'))
  highlight($('#wallet'))

  const refreshWallet = () => {
    if (location.hash.startsWith('#profile/') && $('#link span')) {
      nav('profile')
      $('#link span').textContent = owner ? 'Sign wallet link' : 'Connect wallet'
      return
    }
    // Keep the current draft and uploaded file when the wallet changes.
    if (location.hash.split('/')[0] === '#create' && $('#form')) {
      $('#launchDialog')?.close()
      nav('create')
      $('#form').dispatchEvent(new Event('input'))
      return
    }
    return route()
  }
  $('#wallet').onclick = async () => {
    if (owner) {
      owner = null
      return refreshWallet()
    }
    try {
      const w = window.phantom?.solana || window.solana
      if (!w)
        throw Error(
          'Install a Solana browser wallet such as Phantom to connect.',
        )
      owner = String((await w.connect()).publicKey)
      if (w !== walletEvents) {
        walletEvents = w
        const disconnected = () => {
          if (owner && w === walletEvents) {
            owner = null
            refreshWallet()
          }
        }
        w.on?.('disconnect', disconnected)
        w.on?.('accountChanged', (key) => {
          if (owner && String(key) !== owner) disconnected()
        })
      }
      await refreshWallet()
      if (!config) toast('Wallet connected')
      else if (location.hash.startsWith('#market/'))
        toast('Wallet connected · Solana mainnet')
      else if (!config.network)
        toast('Wallet connected')
    } catch (e) {
      toast(e.message)
    }
  }
}
const logos = [
  '',
  '<ellipse rx="10" ry="10"/><ellipse rx="18" ry="5" transform="rotate(-35)"/>',
  '<path d="m-11 -10 11 10 -11 10M0 -10 11 0 0 10" stroke-width="5"/>',
  '<path d="m-12 -6 23 -6 -8 23 -5 -9Z M-2 2 11 -12"/>',
  '<path d="M-12 10 0 -12 12 10Z M0 -2V6"/>',
  '<path d="M-11 11V-9L0 5 11 -9V11" stroke-width="4"/>',
]
function logo(p) {
  return p.image
    ? '<img alt="" class="coin" src="' + esc(p.image) + '">'
    : '<span class="coin c' +
        (p.icon || 0) +
        '">' +
        (p.icon
          ? '<svg viewBox="-21 -21 42 42" fill="none" stroke="currentColor" stroke-width="2">' +
            logos[p.icon] +
            '</svg>'
          : esc(p.symbol[0])) +
        '</span>'
}
function graph(p, big = false) {
  const v = p.points
  if (v.length < 2) return '<small>Awaiting samples</small>'
  const lo = Math.min(...v),
    hi = Math.max(...v),
    w = big ? 560 : 124,
    h = big ? 155 : 33
  const points = v.map((v, i) => [
    p.times?.length === p.points.length
      ? (w * (p.times[i] - p.times[0])) / (p.times.at(-1) - p.times[0] || 1)
      : (i * w) / (p.points.length - 1),
    h - 2 - ((v - lo) / (hi - lo || 1)) * (h - 5),
  ])
  return (
    '<svg class="' +
    (big ? 'graph' : 'spark') +
    '" viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '" role="img" aria-label="Estimated market cap in USD, ' +
    money(lo) +
    ' to ' +
    money(hi) +
    '" preserveAspectRatio="none"><polyline points="' +
    points.map((a) => a.join(',')).join(' ') +
    '" fill="none" stroke="' +
    (v.at(-1) >= v[0] ? '#009b68' : '#e45543') +
    '" stroke-width="' +
    (big ? 2.5 : 1.8) +
    '" stroke-linejoin="round"/></svg>'
  )
}
function displayedMode(p) {
  const policy = p.policy || p.state
  if (
    p.mode === config.modes[6] &&
    policy &&
    (!policy.timeout || automaticCTO(policy, p.deployment)) &&
    !p.deployment?.takeover &&
    (!p.deployment?.buyback || p.deployment.buyback > 2) &&
    !p.deployment?.futureBps &&
    ![
      'salary',
      'cap',
      'target',
      'job',
      'quorum',
      'minimum',
      'age',
      'start',
      'burnRate',
    ].some((k) => +policy[k])
  )
    return policy.devBps === 10000 ? 9 : 8
  return config.modes.indexOf(p.mode)
}
const badge = (p) =>
  '<span class="badge">' +
  ico(icons[displayedMode(p)], 15) +
  esc(policies[displayedMode(p)]?.[0] || p.mode) +
  '</span>'
function ledger(mine) {
  return mine
    ? items.filter((p) => p.owner === (config.network || config.browseOnly ? owner : config.owner))
    : items
}
function feeValue(p) {
  return config.network && (!p.chain || p.mode === 'Static Split')
    ? null
    : p.state.total + p.balance - (p.state.burn || 0) - (p.state.reserved || 0)
}
function totals(data, read) {
  const values = data.map(read)
  return !values.length || values.some((v) => !Number.isFinite(v))
    ? null
    : values.reduce((a, b) => a + b, 0)
}
function tape(mine = false) {
  const data = ledger(mine),
    fees = totals(data, feeValue)
  const lines = [
    [mine ? 'My launches' : 'Tokens', data.length],
    ['On PumpSwap', data.filter((p) => p.route === 'PumpSwap').length],
    ['Est. market cap · USD', money(totals(data, (p) => p.mc))],
    ['Tracked creator fees', fees == null ? '—' : sol(fees)],
  ]
  return (
    '<dl class="tape wrap">' +
    lines
      .map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + esc(v) + '</dd></div>')
      .join('') +
    '</dl>'
  )
}
function delta(p) {
  return p.change == null
    ? '—'
    : (p.change > 0 ? '+' : '') + p.change.toFixed(2) + '%'
}
function list(mine = false) {
  return (
    '<section class="wrap board"><div class="tools"><h2>' +
    (mine ? 'My launches' : 'Explore') +
    '</h2><div class="search">' +
    ico(Search, 18) +
    '<input type="search" id="search" placeholder="Search name or mint" aria-label="Search tokens"></div><label class="filter">' +
    ico(SlidersHorizontal) +
    '<select id="filter" aria-label="Filter by fee rule"><option value="">All rules</option>' +
    activePay
      .map(
        (index) =>
          '<option value="' +
          String(index) +
          '">' +
          policies[index][0] +
          '</option>',
      )
      .join('') +
    '</select>' +
    ico(ChevronDown, 15) +
    '</label></div><div class="venueTabs"><button data-venue="" aria-pressed="true">All</button><button data-venue="Pump.fun" aria-pressed="false">Pump.fun</button><button data-venue="PumpSwap" aria-pressed="false">PumpSwap</button><span id="resultCount" role="status"></span></div><div class="table"><div class="row head"><span>Token</span><button id="sort">Market cap ↓</button><span>24h</span><span>Creator fees</span><span>Fee rule</span><span>Market trend</span><span></span></div><div id="rows"></div></div><p class="fine">' +
    (config.network
      ? 'Estimated USD market cap · Refresh a token to retrieve finalized data.'
      : 'Estimated market caps in USD.') +
    '</p></section>'
  )
}
function bindList(mine) {
  let order = 1,
    venue = ''
  function draw() {
    let data = ledger(mine).filter(
      (p) =>
        (!venue || p.route === venue) &&
        (!$('#filter').value ||
          String(displayedMode(p)) === $('#filter').value) &&
        [p.name, p.symbol, p.mint]
          .join(' ')
          .toLowerCase()
          .includes($('#search').value.toLowerCase().trim()),
    )
    if (order) data.sort((a, b) => order * ((b.mc || 0) - (a.mc || 0)))
    $('#resultCount').textContent =
      data.length + ' result' + (data.length === 1 ? '' : 's')
    $('#rows').innerHTML =
      data
        .map(
          (p) =>
            '<a class="row" href="#token/' +
            p.mint +
            '"><div class="title">' +
            logo(p) +
            '<div><b>' +
            esc(p.name) +
            '</b><small>$' +
            esc(p.symbol) +
            (mine && ctoStatus(p)?.end
              ? ' · ' +
                (ctoStatus(p).expired
                  ? 'CTO deadline passed'
                  : 'Check in by ' +
                    utc(ctoStatus(p).end).replace('T', ' ') +
                    ' UTC')
              : '') +
            '</small></div></div><strong>' +
            money(p.mc) +
            '</strong><span class="' +
            (p.change == null ? '' : p.change < 0 ? 'red' : 'green') +
            '">' +
            delta(p) +
            '</span><span>' +
            (feeValue(p) == null ? '—' : sol(feeValue(p))) +
            '</span><div>' +
            badge(p) +
            '</div>' +
            (mine
              ? graph(p)
              : '<span class="localVenue">' + esc(p.route) + '</span>') +
            ico(ArrowUpRight, 19) +
            '</a>',
        )
        .join('') ||
      '<p class="empty">No matching tokens. <a href="#create">Launch a token ↗</a></p>'
  }
  const tabs = document.querySelectorAll('[data-venue]')
  tabs.forEach(
    (tab) =>
      (tab.onclick = () => {
        venue = tab.dataset.venue
        tabs.forEach((t) => t.setAttribute('aria-pressed', String(t === tab)))
        draw()
      }),
  )
  $('#filter').onchange = $('#search').oninput = draw
  $('#sort').onclick = () => {
    order = order === 1 ? -1 : 1
    $('#sort').textContent = 'Market cap ' + (order === 1 ? '↓' : '↑')
    draw()
  }
  draw()
  return draw
}
entrance()
backdrop()
followPointer()
function home() {
  welcome($('#app'))
}
const markets = terminal({
  api,
  esc,
  money,
  delta,
  short,
  kv,
  account: () => owner,
})
function publicMarket(key) {
  $('#app').innerHTML =
    '<div class="wrap liveTitle"><a href="#index" class="button backBoard" aria-label="Live markets" title="Live markets">←</a><div class="assetBanner"><h1>Market</h1></div></div><div class="wrap markets tradeGrid"><section class="terminal"></section><aside class="orderStack"><div class="orderBox externalTrade" hidden></div><section class="flowBox"></section></aside><div class="belowMarket"></div></div>'
  markets.open($('.terminal'), key)
}
function leadersMarkup() {
  const leaders = items
    .filter((p) => Number.isFinite(p.mc))
    .sort((a, b) => b.mc - a.mc)
    .slice(0, 3)
  return leaders.length
    ? '<div class="cast"><span>Top market caps</span>' +
        leaders
          .map(
            (p) =>
              '<a href="#token/' +
              p.mint +
              '">' +
              logo(p) +
              '<b>$' +
              esc(p.symbol) +
              '</b><span>' +
              money(p.mc) +
              '</span></a>',
          )
          .join('') +
        '</div>'
    : ''
}
let refreshDirectory
function directory(key) {
  const local = key === 'local' || key === 'budget'
  const empty = local && !items.length
  const launches =
    config.network || config.browseOnly ? '#index/budget' : '#index/local'
  if (local && location.hash !== launches)
    history.replaceState(history.state, '', launches)
  refreshDirectory = undefined
  $('#app').innerHTML =
    '<section class="mastIndex"><h1><span>Launchpad</span></h1><div class="feedTop"></div><a class="actionLink" href="#create">' +
    speedMark('Create token', 'create') +
    '</a></section>' +
    (local
      ? ''
      : '<section class="trendDesk" aria-label="Top tokens by hourly trading volume" hidden></section>') +
    '<div class="wrap sources"><a href="#index" aria-current="' +
    !local +
    '">Live markets</a><a href="' +
    launches +
    '" aria-current="' +
    local +
    '">' +
    'BUDGET launches' +
    '</a><span class="sourceSpace"></span></div>' +
    (empty
      ? '<section class="wrap launchEmpty" role="status"><h2>No BUDGET launches yet</h2><a href="#index">Explore live markets ↗</a></section>'
      : local
        ? tape() + leadersMarkup() + list()
        : '<section class="wrap liveBoard"></section>')
  highlight($('.mastIndex .actionLink'))
  if (empty) return
  viewControl($('.sources'), $('#app'))
  if (local) {
    $('.feedTop').append($('.tools .search'))
    $('.table .head').children[5].textContent = 'Market'
    const sort = $('#sort')
    $('.venueTabs').before($('.tools'))
    $('.tools').append(sort)
    $('.table .head').children[0].after(
      Object.assign(document.createElement('span'), {
        textContent: 'Est. cap',
      }),
    )
    const redraw = bindList(false)
    refreshDirectory = () => {
      $('.cast')?.remove()
      $('.tape').outerHTML = tape() + leadersMarkup()
      redraw()
    }
  } else markets.table($('.liveBoard'))
}
let stopDirectory
function watchDirectory(id) {
  let timer,
    busy = false
  const controller = new AbortController()
  async function refreshBoard() {
    if (id !== routeId || busy) return
    clearTimeout(timer)
    if (document.hidden) return
    busy = true
    try {
      const next = await api('launches', null, controller.signal)
      if (
        id !== routeId ||
        JSON.stringify(next.items) === JSON.stringify(items)
      )
        return
      items = next.items
      config = next.config
      if (!refreshDirectory || !items.length) directory('budget')
      else refreshDirectory()
    } catch {
      // Keep the last confirmed set during a temporary disconnection.
    } finally {
      busy = false
      if (id === routeId) timer = setTimeout(refreshBoard, 5000)
    }
  }
  timer = setTimeout(refreshBoard, 5000)
  document.addEventListener('visibilitychange', refreshBoard)
  return () => {
    clearTimeout(timer)
    controller.abort()
    document.removeEventListener('visibilitychange', refreshBoard)
  }
}
function launchIntro(p) {
  const d = p.deployment
  const cancelled = p.campaign?.cancelled
  const title = cancelled ? 'Launch cancelled' : d.mode ? 'Before launch' : 'Awaiting launch'
  const note = cancelled
    ? (d.mode ? 'Check for refundable deposits below.' : 'Trading never opened for this token.')
    : [
        'Trading opens when the creator launches the token. No advance deposits.',
        'Invited wallets pool SOL for one purchase. Each wallet gets a share based on its deposit.',
        'Lock BUDGET to join the shared purchase. Your locked amount sets your SOL limit.',
      ][d.mode] || 'Trading opens after the launch conditions are met.'
  return `<section class="wrap launchSpread">
    <div class="launchIntro">
      <div><span class="issueState">${config.network ? 'Wallet mode' : ''}</span>
        <h2>${title}</h2><p>${note}</p>
        <a href="#index">Explore live markets ↗</a>
      </div>
      <div class="launchArt">${orbitFilm}</div>
    </div>
    ${allocation(p)}
  </section>`
}
function assetHeader(p) {

  return (
    '<div class="wrap assetHead"><div class="identity"><a class="button backBoard" href="#index/local" title="Back to launches" aria-label="Back to launches">←</a>' +
    logo(p) +
    '<h1>' +
    esc(p.name) +
    '</h1><span>$' +
    esc(p.symbol) +
    '</span>' +
    badge(p) +
    '</div>' +
    '<div class="line"><button id="copy" title="Copy mint">' +
    ico(Copy) +
    short(p.mint) +
    '</button><button id="refresh">' +
    ico(RefreshCw) +
    'Refresh</button><button id="proof">' +
    ico(ShieldCheck) +
    'Commitment passport</button></div></div>'
  )
}
function tokenPoster(p) {
  return (
    '<div class="wrap markets"><section class="tokenPoster">' +
    '<div class="chartHead"><div class="headline"><small>Est. market cap · USD</small><strong>' +
    money(p.mc) +
    '</strong><span class="' +
    (p.change < 0 ? 'red' : '') +
    '">' +
    delta(p) +
    ' · 24h</span></div>' +
    '<div class="historyScale" aria-label="Market samples">' +
    [12, 24, 0]
      .filter((n) => !n || p.points.length > n)
      .map(
        (n) =>
          '<button data-range="' +
          n +
          '" aria-pressed="' +
          !n +
          '">' +
          (n ? 'Last ' + n : 'All') +
          '</button>',
      )
      .join('') +
    '</div></div>' +
    '<div class="chartBody"></div><div class="chartFoot"><span>' +
    esc(p.route) +
    '</span><span>Reserves &nbsp; ' +
    money(p.liquidity) +
    '</span></div></section>'
  )
}
function eventTitle(type) {
  return type.replace(/^(Local |Simulated )([a-z])/, (_, prefix, c) => c.toUpperCase())
}
function sandboxTape(p) {
  const trades = p.events
    .filter(
      (e) =>
        ['buy', 'sell'].includes(e.type) &&
        Number.isFinite(e.details?.sol) &&
        Number.isFinite(e.details?.tokens),
    )
    .reverse()
  const buys = trades.filter((e) => e.type === 'buy').length
  const format = (n) =>
    Math.abs(n).toLocaleString('en-US', { maximumSignificantDigits: 6 })
  return (
    '<section class="localTape"><h2 class="deskBar">Trades<span>' +
    buys +
    ' buys · ' +
    (trades.length - buys) +
    ' sells</span></h2><div class="localPrint headings"><span>Time UTC</span><span>Side</span><span>SOL</span><span>Tokens</span><span>Fees · SOL</span></div><div class="prints" tabindex="0" aria-label="Trade history">' +
    (trades
      .slice(0, 100)
      .map(
        (e) =>
          '<div class="localPrint"><span>' +
          new Date(e.time * 1000).toISOString().slice(11, 19) +
          '</span><b class="' +
          (e.type === 'buy' ? 'green' : 'red') +
          '">' +
          e.type +
          '</b><span>' +
          format(e.details.sol) +
          '</span><span>' +
          format(e.details.tokens) +
          '</span><span>' +
          (Number.isFinite(e.details.fees)
            ? format(e.details.fees / 1e9)
            : '—') +
          '</span></div>',
      )
      .join('') || '<p>No trades yet.</p>') +
    '</div></section>'
  )
}
function marketTools(p) {
  function renderChart(n) {
    const points = n ? p.points.slice(-n) : p.points
    const plot =
      '<div class="plot" ' +
      (points.length > 1
        ? 'tabindex="0" aria-label="Market cap in USD. Use left and right arrows to inspect samples."'
        : '') +
      '>' +
      graph({ ...p, points }, true) +
      '<output></output></div>'
    $('.chartBody').innerHTML =
      plot +
      (points.length > 1
        ? '<div class="axis"><span>' +
          money(Math.max(...points)) +
          '</span><span>' +
          money(Math.min(...points)) +
          '</span></div>'
        : '')
    chartInteraction(points, money)
  }
  renderChart(0)
  const poster = $('.tokenPoster')
  if (
    config.network &&
    config.genesis === '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d' &&
    p.chain &&
    !p.chain.stale &&
    ['PumpSwap', 'Pump.fun'].includes(p.route)
  ) {
    poster.classList.add('terminal')
    markets.open(
      poster,
      p.mint,
      p.route === 'PumpSwap' ? 'pumpswap' : 'pumpfun',
      p.quoteMint ? 'budget' : 'sol',
    )
  } else if (!config.network) {
    poster.insertAdjacentHTML(
      'beforeend',
      '<a class="liveLink" href="#index">Explore live markets ↗</a>',
    )
  }
  const buttons = document.querySelectorAll('[data-range]')
  buttons.forEach(
    (btn) =>
      (btn.onclick = () => {
        buttons.forEach((b) =>
          b.setAttribute('aria-pressed', String(b === btn)),
        )
        renderChart(+btn.dataset.range)
      }),
  )
  const field = $('#amount')
  const presets = document.querySelectorAll('.localOrder .quickAmount button')
  if (field) {
    const reflect = () =>
      presets.forEach((btn) =>
        btn.setAttribute(
          'aria-pressed',
          String(Number(field.value) === Number(btn.textContent)),
        ),
      )
    field.oninput = reflect
    for (const btn of presets)
      btn.onclick = () => {
        field.value = btn.textContent
        reflect()
        field.focus()
      }
    reflect()
  }
}
const activePay = [8, 0, 2, 7]
function rulesPage() {
  $('#app').innerHTML = ruleExamples(config.platformBps)
}

const info = {
  name: ['Token name', ''],
  symbol: ['Ticker', ''],
  description: ['Description', ''],
  community: ['Recipient wallet address', ''],
  devBps: ['Creator share (%)', 6000],
  salary: ['Salary limit (SOL)', 5],
  period: ['Pay period (seconds)', 604800],
  cap: ['Lifetime limit (SOL)', 50],
  timeout: ['Check-in timeout (seconds)', 604800],
  target: ['Target market cap (USD)', 50000],
  liquidity: ['Minimum liquidity (USD)', 5000],
  sustain: ['Sustain for (seconds)', 0],
  second: ['Second market cap (USD, 0 disables)', 0],
  firstBps: ['First goal share (%)', 3000],
  burnRate: ['Minimum tokens per SOL for buy & burn', 1000],
  uri: ['Existing HTTPS metadata URL (optional)', ''],
}
const groups = ['target', '', 'cap', 'timeout', '', '', '', '', '', '']
function field(k) {
  const [name, v] = info[k],
    value = form[k] ?? (typeof v === 'function' ? v() : v)
  const text = k === 'description'
  return (
    '<label>' +
    name +
    (text
      ? '<textarea name="' +
        k +
        '" ' +
        (k === 'description' ? '' : 'required') +
        '>' +
        esc(value) +
        '</textarea>'
      : '<input name="' +
        k +
        '" value="' +
        esc(value) +
        '" ' +
        (k === 'uri' ? '' : 'required') +
        (typeof v === 'number' ? ' inputmode="decimal"' : '') +
        '>') +
    '</label>'
  )
}
const methods = [
  'Public',
  'Private Allocation',
  'Holder-Only',
  'Auction',
  'Conditional',
]
const utc = (t) => new Date(t * 1000).toISOString().slice(0, 16)
function inp(k, label, v = '', type = 'text') {
  return (
    '<label>' +
    label +
    '<input type="' +
    type +
    '" name="' +
    k +
    '" value="' +
    esc(v) +
    '"></label>'
  )
}
function menu(k, label, choices) {
  return (
    '<label>' +
    label +
    '<select name="' +
    k +
    '">' +
    Object.entries(choices)
      .map(([id, text]) => '<option value="' + id + '">' + text + '</option>')
      .join('') +
    '</select></label>'
  )
}
const devActions = [
  ['Unlocked', 'With both off, you receive your tokens at launch.'],
  ['Lock', 'Choose when you can claim your tokens.'],
  [
    'Burn',
    'Burn a share of the tokens you buy at launch. This cannot be undone.',
  ],
]
function devBurnText(share) {
  return (
    share / 100 + '% burned · ' + (10000 - share) / 100 + '% to your wallet'
  )
}
function releaseTime(seconds) {
  for (const [unit, size] of [
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
    ['second', 1],
  ]) {
    if (seconds >= size && (seconds * 2) % size === 0) {
      const n = seconds / size
      return n + ' ' + unit + (n === 1 ? '' : 's')
    }
  }
  return seconds + ' seconds'
}
function wireWizard(f, launch) {
  const sections = ['Token', 'Launch type', 'Fees']
  const lastStep = sections.length - 1
  const panels = f.querySelectorAll(':scope > div > .panel'),
    [a, b] = panels
  const wrap = a.parentNode
  a.querySelector('h3').textContent = 'Token details'
  b.querySelector('h3').textContent = sections[lastStep]
  a.insertAdjacentHTML(
    'afterend',
    '<div class="panel"><h3>Launch type</h3>' +
      picker('access', 'Who can join the first buy?', access, 0) +
      '<select name="kind" hidden>' +
      methods
        .slice(0, access.length)
        .map((x) => '<option>' + x + '</option>')
        .join('') +
      '</select>' +
      '<div id="poolOptions"></div>' +
      '<input type="hidden" name="opening" value="0"><input type="hidden" name="deadlineLaunch" value="' +
      (Math.floor(Date.now() / 1000) + 86400) +
      '"></div>',
  )
  $('#poolOptions').insertAdjacentHTML(
    'beforebegin',
    '<fieldset class="picker" id="buyLock"><legend>Dev buy <small>Optional</small></legend>' +
      '<div class="buyAmount"><label>Amount (SOL)<input type="number" name="dev" min="0" max="500" step="0.000000001" placeholder="0" inputmode="decimal"></label>' +
      '<div class="buyPresets">' +
      ['0', '0.1', '0.5', '1']
        .map(
          (x) =>
            '<button type="button" data-dev="' +
            x +
            '" aria-pressed="false">' +
            (x === '0' ? 'Off' : x) +
            '</button>',
        )
        .join('') +
      '</div></div>' +
      '<input type="hidden" name="vest" value="0"><div id="devOptions" hidden>' +
      picker('devAction', 'Your tokens', devActions, 0, [1, 2]) +
      '<div id="devBurnTerms" hidden><div class="buyAmount"><label>Burn % of dev buy<input type="number" min="0.01" max="100" step="0.01" inputmode="decimal" name="devBurnPct" value="100" required disabled aria-describedby="devBurnResult"></label><div class="buyPresets">' +
      [25, 50, 75, 100]
        .map(
          (n) =>
            '<button type="button" data-dev-burn="' +
            n +
            '" aria-pressed="false">' +
            n +
            '%</button>',
        )
        .join('') +
      '</div></div><p id="devBurnResult" role="status"></p></div>' +
      '<div id="lockTerms" hidden>' +
      menu('lockMode', 'Unlock by', {
        0: 'Time lock',
        1: 'Linear vesting',
        3: 'Earn by milestones',
      }) +
      inp('duration', 'Lock or vesting duration (seconds)', 2592000) +
      '<p id="releaseHint" class="fine" aria-live="polite" hidden></p>' +
      '<div id="marketOptions" hidden><strong>Market cap to unlock your tokens</strong>' +
      '<p class="fine">10% unlocks after migration to PumpSwap. Enter a market cap in USD for each step. Each percentage is the total unlocked so far.</p>' +
      inp('thresholds', 'Market caps in USD', '100000,500000,1000000,5000000') +
      '<p class="fine">The market cap must stay in the same range for 5 minutes with at least $5,000 in liquidity. A brief spike won’t count.</p>' +
      menu('forfeit', 'If a goal is missed', [
        'Keep locked until earned',
        'Burn unearned tokens after a deadline',
      ]) +
      inp('expiry', 'Earn deadline from launch (seconds)', 7776000) +
      '</div></div></div></fieldset><input type="hidden" name="rate" value="0"><input type="hidden" name="maxTax" value="0">',
  )
  $('#buyLock').before($('#poolOptions'))
  const devPicker = f.querySelector('[data-pick=devAction]')
  for (const preset of f.querySelectorAll('[data-dev-burn]')) {
    preset.onclick = () => {
      f.elements.devBurnPct.value = preset.dataset.devBurn
      f.elements.devBurnPct.dispatchEvent(new Event('input', { bubbles: true }))
    }
  }
  for (const button of devPicker.querySelectorAll('button')) {
    button.onclick = () => {
      devPicker.dataset.selected =
        devPicker.dataset.selected === button.dataset.choice
          ? '0'
          : button.dataset.choice
      f.dispatchEvent(new Event('input'))
    }
  }
  const lockMode = f.elements.lockMode
  lockMode.id = 'lockMode'
  lockMode.removeAttribute('name')
  lockMode.querySelector('[value="3"]').disabled = !config.oracle
  for (const preset of f.querySelectorAll('[data-dev]'))
    preset.onclick = () => {
      f.elements.dev.value =
        preset.dataset.dev === '0' ? '' : preset.dataset.dev
      f.elements.dev.dispatchEvent(new Event('input', { bubbles: true }))
    }
  b.insertAdjacentHTML(
    'beforeend',
    '<div id="distribution"></div>' +
      '<label id="genesisReserve" hidden><input name="retainFees" type="checkbox" value="1" disabled> Keep all $BUDGET creator fees in the treasury. No payouts or withdrawals.</label>' +
      '<div id="feeRoutes"><input type="hidden" name="holderFees" value="1" disabled>' +
      picker('route', 'Where does the rest go?', routes, 0) +
      '<p id="buyHint" class="fine" hidden></p>' +
      menu(
        'buyback',
        '',
        routes.map((x) => x[0]),
      ) +
      '<div id="bands"><p class="fine">As market cap rises, the share targeted for buybacks falls from 90% to 70%, 50% and 30%. Your creator limit still applies. No reliable quote means no buyback.</p></div>' +
      '<input type="hidden" name="floor" value="5000"><input type="hidden" name="window" value="300">' +
      '<input type="hidden" name="slip" value="300">' +
      '</div><div id="recipient"></div><p class="conflict" id="conflict" role="alert" hidden></p>' +
      '<details class="extra" id="feeExample"><summary>See a payout example</summary><div id="splitSample"></div></details>',
  )
  // Both payout destinations disable buybacks. Only the explicit holder
  // choice sends holderFees, never a synthetic buyback instruction.
  f.elements.buyback.options[3].value = '0'
  f.elements.buyback.options[4].value = '0'
  f.elements.buyback.closest('label').hidden = true
  connectPicker(f, 'route', routes, f.elements.buyback)
  const destinations = f.querySelector('[data-pick=route] .choices')
  destinations.firstElementChild.after(destinations.children[3])
  destinations.prepend(destinations.lastElementChild)
  connectPicker(f, 'access', access, f.elements.kind)
  humanUnits(f)
  fourValues(f, 'thresholds', [
    '25% unlocked ($)',
    '50% unlocked ($)',
    '75% unlocked ($)',
    '100% unlocked ($)',
  ])
  const cards = [...wrap.children]
  f.insertAdjacentHTML(
    'beforebegin',
    '<div class="wrap phases">' +
      sections
        .map(
          (x, i) =>
            '<button type="button" data-step="' +
            i +
            '"><span class="stepNo">0' +
            (i + 1) +
            '</span>' +
            x +
            '</button>',
        )
        .join('') +
      '</div>',
  )
  wrap.insertAdjacentHTML(
    'beforeend',
    '<div class="actions"><button type="button" id="back">Back</button><button type="button" class="dark" id="next">Continue</button><button class="orange" id="submit" type="submit">Launch token ' +
      ico(ArrowRight) +
      '</button></div>',
  )
  const submit = $('#submit')
  let phase = 0
  const navigation = f.previousElementSibling
  const tabs = [...navigation.querySelectorAll('[data-step]')]
  const poolFields = new Map()
  connectPool(f)
  let previousMode = 0
  function pool() {
    const mode = f.elements.kind.selectedIndex
    const options = $('#poolOptions')
    poolFields.set(previousMode, [...options.childNodes])
    previousMode = mode
    if (poolFields.has(mode)) {
      options.replaceChildren(...poolFields.get(mode))
      return
    }
    $('#poolOptions').innerHTML =
      mode === 0
        ? ''
        : (mode === 1 ? inviteFields : levelFields) +
          '<div class="pair"><label>Pool limit (SOL)<input name="maximum" type="number" required step="0.000000001" min="0.00001" max="500" value="10"></label>' +
          (mode === 1
            ? '<label>Per wallet (SOL)<input type="number" name="limit" value="0.2" required min="0.00001" step="0.000000001"></label>'
            : '<input type="hidden" name="limit" value="2">') +
          '</div>' +
          '<input type="hidden" name="count" value="1"><input type="hidden" name="minRaise" value="0.1">' +
          deliveryFields +
          '<p class="fine" id="poolNote"></p>'
    if (mode) setupPool(options, mode)
  }
  f.elements.kind.addEventListener('change', pool)
  pool()
  function visit(n) {
    phase = Math.max(0, Math.min(lastStep, n))
    const number = phase + 1
    f.dataset.number = '0' + number
    f.classList.toggle('even', number % 2 === 1)
    if (window.scrollY > 100) scrollTo(0, 0)
    tabs.forEach((el, i) => el.classList.toggle('current', phase === i))
    cards.forEach((el, i) => (el.hidden = i !== phase))
    $('#back').disabled = phase === 0
    $('#next').hidden = phase === lastStep
    submit.hidden = phase !== lastStep
    f.dispatchEvent(new Event('stepchanged'))
  }
  function confirmLaunch() {
    if (config.browseOnly || f.dataset.sending || $('#launchDialog') || !f.isConnected) return
    const el = f.elements
    el.deadlineLaunch.value = Math.floor(Date.now() / 1000) + 86400
    el.rate.value = el.maxTax.value = '0'
    f.dispatchEvent(new Event('input'))
    if (submit.disabled) return
    const d = Object.fromEntries(new FormData(f))
    if (!d.name.trim() || !d.symbol.trim()) {
      visit(0)
      toast('Enter a name and ticker')
      return
    }
    if (config.network && !owner) return toast('Connect your wallet first')
    const pooled = d.kind !== 'Public',
      buy = pooled || +d.dev > 0,
      index = +$('#mode').value
    const creator = config.network ? owner : config.owner
    const share = +d.devBps / 100 || 0
    const netShare = Number(
      (
        Math.min(share, index === 2 && +d.buyback ? 70 : 100) *
        (1 - config.platformBps / 10000)
      ).toFixed(6),
    )
    const rateLabel =
      (index === 2 || index === 0 ? 'up to ' : '') + netShare + '% to you'
    const label = d.retainFees ? 'Treasury reserve' : index === 7 ? 'Zero' : policies[index][0]
    const lockText = {
      0: 'Locked for ' + releaseTime(+d.duration),
      1:
        'Released over ' +
        releaseTime(+d.duration) +
        ' · claim as tokens unlock',
      3:
        'Earn by milestones · ' +
        (+d.forfeit
          ? 'burn unearned tokens after ' + +d.expiry / 86400 + ' days'
          : 'keep locked until earned'),
      4: 'Sent to your wallet at launch',
      5: '100% permanently burned at launch',
      6: devBurnText(devBurnShare(d)) + ' at launch',
    }[d.vest]
    const dialog = document.createElement('dialog')
    dialog.id = 'launchDialog'
    dialog.setAttribute('aria-labelledby', 'launchTitle')
    const title = config.network
      ? 'Confirm draft'
      : pooled
        ? 'Confirm pool'
        : 'Confirm launch'
    const note = config.network
      ? 'Wallet draft · Launch requires a separate signature'
      : pooled
        ? 'Collect deposits before launch'
        : ''
    dialog.innerHTML =
      '<header><span>' +
      esc(note) +
      '</span><h2 id="launchTitle">' +
      esc(d.name.trim()) +
      ' <em>$' +
      esc(d.symbol.trim().toUpperCase()) +
      '</em></h2></header>' +
      '<div id="review"></div><div class="launchActions"><button type="button" id="cancelLaunch" autofocus>' + speedMark('Cancel','back','utility') + '</button><button type="button" id="confirmLaunch" disabled>' +
      speedMark(title, 'launch') +
      '</button></div>'
    document.body.append(dialog)
    const confirm = dialog.querySelector('#confirmLaunch')
    const abort = new AbortController()
    const close = () => {
      abort.abort()
      dialog.close()
      dialog.remove()
    }
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault()
      close()
    })
    dialog.addEventListener(
      'close',
      () => {
        abort.abort()
        dialog.remove()
      },
      { once: true },
    )
    dialog.querySelector('#cancelLaunch').onclick = close
    confirm.onclick = () => {
      if (
        !dialog.open ||
        confirm.disabled ||
        f.dataset.sending ||
        !f.isConnected
      )
        return
      confirm.disabled = true
      close()
      if (config.network && owner !== creator)
        return toast('Wallet changed. Check the launch again.')
      launch(d, index, creator)
    }
    dialog.querySelector('#review').innerHTML =
      kv(
        'Launch',
        access[el.kind.selectedIndex][0] +
          (pooled ? ' · up to ' + d.maximum + ' SOL' : ''),
      ) +
      (pooled
        ? (d.holderTiers
            ? kv(
                'Holder levels',
                JSON.parse(d.holderTiers)
                  .map(
                    ([a, b]) =>
                      Number(a).toLocaleString('en-US') +
                      ' BUDGET → ' +
                      Math.min(+b, +d.maximum) +
                      ' SOL',
                  )
                  .join(' · '),
              )
            : '') +
          kv('Launch by', utc(+d.deadlineLaunch).replace('T', ' ') + ' UTC') +
          kv(
            'Delivery',
            +d.lock ? 'After ' + +d.lock / 60 + ' min' : 'After launch',
          )
        : '') +
      (+d.dev ? kv('Dev buy', d.dev + ' SOL · ' + lockText) : '') +
      (+d.vest === 3
        ? kv(
            'Unlocks',
            '10% after migration · ' +
              d.thresholds
                .split(',')
                .map(
                  (v, j) =>
                    (j + 1) * 25 + '% at $' + Number(v).toLocaleString('en-US'),
                )
                .join(' · '),
          )
        : '') +
      kv('Fee rule', label + (share ? ' · ' + rateLabel : '')) +
      (index === 0
        ? kv('Target', money(+d.target) + ' · first verified reading')
        : index === 2
          ? kv('Lifetime limit', d.cap + ' SOL')
          : '') +
      (d.retainFees ? kv('Held in treasury', '100% · no withdrawals') :
       (index === 0 || index === 2) && share === 100 && !+d.buyback && !d.holderFees
         ? kv('Creator wallet', creator) + kv(index === 0 ? 'After target' : 'Until the cap', 'All net fees to you') : kv(
        +d.buyback
          ? 'Buyback'
          : index === 8
            ? 'Recipient'
            : index === 7
              ? 'Recipient'
              : 'Other fees',
        (index === 8 || index === 7
          ? Number(
              ((100 - share) * (1 - config.platformBps / 10000)).toFixed(6),
            ) + '% · '
          : '') + (+d.buyback ? routes[+d.buyback][0] : d.holderFees ? 'Token holders' : d.community),
      )) +
      (index === 0
        ? kv('Before target', 'All fees stay in the treasury')
        : index === 2 ? kv('Above the limit', 'Retained without withdrawal')
        : '') +
      (d.retainFees ? '' : kv('BUDGET fee', config.platformBps / 100 + '% of creator fees')) +
      (config.network ? '<p class="fine">' + feeNotice + '</p>' : '') +
      (config.priceRaw
        ? kv('Rule cost', config.priceRaw / 1e6 + ' BUDGET')
        : '') +
      (buy
        ? '<div id="creationTax">' +
          kv('First buy', 'Checking price…') +
          '</div>'
        : '') +
      (creatorTimeout(d)
        ? '<p id="checkNotice" class="fine">Check in every 7 days or your payouts stop permanently. <a href="#docs/cto" target="_blank" rel="noopener">How it works ↗</a></p>'
        : '') +
      (config.network
        ? '<p class="fine">Network fees and account rent apply. Verify the amounts and recipients in your wallet.</p>'
        : '')
    dialog.showModal()
    confirm.disabled = buy
    if (!buy) return
    const checkPrice = () => {
      const cell = dialog.querySelector('#creationTax')
      cell.innerHTML = kv('First buy', 'Checking price…')
      api(
        'first-purchase',
        { maximum: d.maximum || 0, dev: d.dev || 0 },
        abort.signal,
      )
        .then((q) => {
          if (!dialog.open || !f.isConnected) return
          if (
            !Number.isSafeInteger(q.rate) ||
            q.rate < 1000 ||
            !Number.isInteger(q.maxTax) ||
            q.maxTax < 0 ||
            q.maxTax > 100
          )
            throw Error('First purchase unavailable.')
          d.rate = String(q.rate)
          d.maxTax = String(q.maxTax)
          cell.innerHTML = kv(
            'First buy',
            'Protected · tax up to ' + q.maxTax / 100 + '%',
          )
          confirm.disabled = false
        })
        .catch((e) => {
          if (!dialog.open || !f.isConnected) return
          cell.innerHTML =
            '<p role="alert">' +
            esc(e.message) +
            '</p><button type="button" id="retryBuy">Retry price check</button>'
          cell.querySelector('#retryBuy').onclick = checkPrice
        })
    }
    checkPrice()
  }
  function validStep(step) {
    for (const el of cards[step].querySelectorAll('input,textarea,select'))
      if (!el.reportValidity()) return false
    return true
  }
  function next() {
    if (!validStep(phase)) return
    visit(phase + 1)
    cards[phase].querySelector('h3').focus({ preventScroll: true })
  }
  $('#back').onclick = () => visit(phase - 1)
  $('#next').onclick = next
  tabs.forEach((el) => (el.onclick = () => visit(+el.dataset.step)))
  f.noValidate = true
  f.onsubmit = (event) => {
    event.preventDefault()
    if (phase === lastStep) {
      if (config.network && !owner) return $('#wallet').click()
      if (cards.every((_, n) => validStep(n))) confirmLaunch()
    } else next()
  }
  f.addEventListener(
    'invalid',
    (e) => {
      e.preventDefault()
      const input = e.target
      const v = input.validity
      const message = v.customError
        ? input.validationMessage
        : v.valueMissing
          ? 'Fill in this field.'
          : v.rangeUnderflow
            ? 'Enter a value of at least ' + input.min + '.'
            : v.rangeOverflow
              ? 'Enter a value up to ' + input.max + '.'
              : 'Check the value in this field.'
      if (
        !v.customError ||
        ![
          'name',
          'symbol',
          'file',
          'uri',
          'existingMint',
          'community',
          'invites',
          'target',
          'cap',
        ].includes(input.name)
      )
        toast(message)
      const index = cards.findIndex((x) => x.contains(e.target))
      if (index >= 0) visit(index)
      const group = e.target.closest('details')
      if (group) group.open = true
      input.focus()
    },
    true,
  )
  visit(0)
}
function deliveryText(p) {
  const d = p.deployment,
    g = p.campaign
  if (!g?.launched)
    return kv(
      'Token delivery',
      d.lock ? 'After ' + d.lock / 60 + ' min' : 'After the buy',
    )
  const total = g.received - g.devTokens
  const complete = g.distributed >= total
  return (
    kv(
      'Tokens delivered',
      (g.distributed / 1e6).toLocaleString('en-US', {
        maximumFractionDigits: 6,
      }) +
        ' / ' +
        (total / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 }),
    ) +
    '<p class="fine">' +
    (complete
      ? 'All participant tokens delivered.'
      : Date.now() / 1000 < g.launched + d.lock
        ? 'Delivery unlocks at ' + utc(g.launched + d.lock) + ' UTC.'
        : config.network
          ? 'A funded operator can deliver tokens. Manual claims are also available.'
          : 'Automatic delivery pending. Manual claims are also available.') +
    '</p>'
  )
}
function allocation(p) {
  const d = p.deployment,
    g = p.campaign || {},
    net = config.network
  const ca = (id, text) =>
    '<button data-campaign="' + id + '">' + text + '</button>'
  const local = net
    ? ''
    : '<label>Signer<select id="labActor">' +
      [
        config.owner,
        ...config.voters,
        config.oracle,
        config.worker,
        config.community,
      ]
        .map(
          (k, i) =>
            '<option value="' +
            k +
            '">' +
            [
              'Creator',
              'Member 1',
              'Member 2',
              'Member 3',
              'Oracle',
              'Worker',
              'Community',
            ][i] +
            ' · ' +
            short(k) +
            '</option>',
        )
        .join('') +
      '</select></label>'
  if (!d) return p.labId ? local : ''
  const buyRule = [
    'Locked for ' + releaseTime(d.duration),
    'Vests over ' + releaseTime(d.duration),
    'Scheduled release',
    'Milestone release',
    'Unlocked',
    'Burned',
    d.forfeit / 100 + '% burned',
  ][d.vest]
  const stats =
    kv('Launch type', access[d.mode]?.[0] || methods[d.mode]) +
    ([1, 2].includes(d.mode)
      ? '<div id="deliveryInfo" role="status">' + deliveryText(p) + '</div>'
      : '') +
    (d.mode
      ? kv('Pool', sol(g.deposited || 0) + ' / ' + sol(d.maximum)) +
        kv('Participants', g.users || 0)
      : '') +
    kv('Dev buy', d.dev ? sol(d.dev) + (buyRule ? ' · ' + buyRule : '') : 'Off') +
    (!g.launched && !g.cancelled && d.deadline ? kv('Launch by · UTC', utc(d.deadline).replace('T', ' ')) : '') +
    (d.mode === 3
      ? '<p>Each bid requests 1–8 eighths of the same deposit. Highest bids fill first, ties use reveal order. Restore your saved secret here if you switch browsers.</p>' +
        kv('Commit before UTC', utc(d.commit)) +
        kv('Reveal before UTC', utc(d.reveal))
      : '') +
    (d.start ? kv('Earliest launch · UTC', utc(d.start).replace('T', ' ')) : '') +
    (d.mode ? kv('Minimum pool', d.count + ' participants · ' + sol(d.minimum)) : '') +
    (d.quorum ? kv('Launch votes', (Number(g.votes || 0).toString(2).split('1').length - 1) + ' / ' + d.quorum) : '') +
    (d.future
      ? kv('Future mint', d.future) + kv('Reimbursed', sol(g.spent || 0))
      : '') +
    (g.issued ? kv('Rent received', sol(g.issued)) : '')
  const opts = !g.launched
    ? '<div class="actions">' +
      (!g.cancelled && d.mode
        ? inp(
            'bidAmount',
            d.mode === 3 ? 'Fixed deposit (SOL)' : 'Amount (SOL)',
            d.mode === 3 ? d.limit / 1e9 : '0.1',
          ) +
          (d.mode === 3
            ? inp('tier', 'Bid · eighths of deposit (1–8)', 4) +
              inp('salt', 'Reveal secret (saved in this browser)')
            : '') +
          (d.collection ? inp('asset', 'NFT mint') : '') +
          (d.mode === 2
            ? '<label>Lock BUDGET for access<select name="stake">' +
              holderLevels(d)
                .map(
                  ([a, b]) =>
                    '<option value="' +
                    a * 1e6 +
                    '">' +
                    a.toLocaleString('en-US') +
                    ' BUDGET · up to ' +
                    Math.min(b, d.maximum / 1e9) +
                    ' SOL</option>',
                )
                .join('') +
              '</select></label>'
            : d.gate || d.collection
              ? inp('stake', 'Raw collateral units', '1')
              : '') +
          ca('join', d.mode === 3 ? 'Commit bid' : 'Deposit') +
          (d.mode === 3 ? ca('reveal', 'Reveal bid') : '')
        : '') +
      (g.cancelled
        ? 'Cancelled'
        : (d.quorum ? ca('vote', 'Sign launch') : '') +
          ca('cancelLaunch', 'Cancel launch') +
          act(
            'launch',
            p.alt
              ? 'Continue atomic launch'
              : g.match
                ? 'Launch token'
                : 'Register plan',
          )) +
      '</div>'
    : kv('Bought', g.received / 1e6 + ' tokens') +
      kv('Dev allocation', g.devTokens / 1e6) +
      (d.vest < 4 ? kv('Dev claimed', g.claimed / 1e6) : '') +
      kv('Tax observed', g.tax / 100 + '%') +
      (d.dev
        ? d.vest >= 4
          ? kv(
              'Dev buy',
              d.vest === 6
                ? d.forfeit / 100 +
                    '% burned · ' +
                    (10000 - d.forfeit) / 100 +
                    '% to creator'
                : d.vest === 5
                  ? '100% burned at launch'
                  : 'Sent to creator at launch',
            ) +
            (d.vest === 6
              ? kv('Dev tokens burned', g.remaining / 1e6) +
                kv('Sent to creator', g.claimed / 1e6)
              : '')
          : d.vest === 2
            ? d.schedule
                .map((s, i) =>
                  kv((i + 1) * 25 + '% vested', utc(g.launched + s) + ' UTC'),
                )
                .join('')
            : d.vest === 3
              ? kv(
                  'Dev buy unlocked',
                  [0, 10, 25, 50, 75, 100][g.stage] + '%',
                ) +
                (g.remaining
                  ? kv('Unearned tokens', 'Burned')
                  : d.forfeit &&
                      Date.now() / 1000 >= g.launched + d.expiry &&
                      g.stage < 5
                    ? kv('Goal period', 'Ended')
                    : g.stage === 0
                      ? kv(
                          'First unlock',
                          '10% after verified migration to PumpSwap',
                        )
                      : g.stage < 5
                        ? kv(
                            'Next unlock',
                            g.stage * 25 +
                              '% at $' +
                              Number(d['t' + g.stage]).toLocaleString('en-US'),
                          )
                        : '')
              : kv(
                  d.vest ? 'Fully vested' : 'Unlock',
                  utc(g.launched + d.duration) + ' UTC',
                )
        : '') +
      (d.mode
        ? kv('Allocation unlock', utc(g.launched + d.lock) + ' UTC')
        : '') +
      kv('Buyback reserve', sol(g.buyFund)) +
      (d.buyback
        ? kv('Automatic buys', 'From 0.1 SOL · up to 0.5 SOL per minute') +
          kv('Market limit', '0.5% of SOL reserves per buy') +
          (g.lastBuyAt
            ? kv(
                'Last buyback',
                new Date(g.lastBuyAt * 1000)
                  .toISOString()
                  .slice(0, 19)
                  .replace('T', ' ') + ' UTC',
              )
            : '')
        : '') +
      kv('Bought back', g.repurchased / 1e6) +
      kv('Burned', g.burned / 1e6) +
      kv('Launch funding', sol(g.funded)) +
      '<div class="actions">' +
      (d.dev && d.vest < 4 ? ca('claimDev', 'Claim vested tokens') : '') +
      (d.mode && g.distributed < g.received - g.devTokens
        ? ca('claim', 'Claim manually')
        : '') +
      (d.vest === 3 || d.buyback ? ca('price', 'Submit oracle sample') : '') +
      (d.vest === 3 && d.forfeit ? ca('expire', 'Burn expired amount') : '') +
      (d.buyback ? ca('repurchase', 'Execute buyback') : '') +
      (d.futureBps
        ? kv('Reimbursement deadline', utc(g.launched + 2592000) + ' UTC') +
          kv('Released to community', sol(g.recycled || 0)) +
          ca('sponsor', 'Reimburse launch') +
          ca('releaseFunding', 'Release expired reserve')
        : '') +
      (d.takeover ? ca('takeover', 'Approve takeover payout') : '') +
      '</div>'
  return (
    '<div class="panel launchCard"><h3>' +
    (net ? 'Launch commitments' : 'Launch settings') +
    '</h3>' +
    stats +
    local +
    opts +
    '<div class="actions">' +
    (d.mode ? ca('refund', 'Refund unused SOL') : '') +
    (d.collection || d.gate ? ca('unstake', 'Return collateral') : '') +
    '</div><details><summary>Plan, team & balances</summary>' +
    (d.rate ? kv('Minimum output', d.rate / 1e6 + ' tokens / SOL') : '') +
    '<pre>' +
    esc(JSON.stringify(readable({ terms: d, campaign: g }), null, 2)) +
    '</pre></details></div>'
  )
}
function setSigner(actor) {
  const el = $('#labActor')
  el.value = actor
  el.onchange?.()
}
async function campaignControls(p) {
  const stake = $('select[name=stake]'),
    amount = $('[name=bidAmount]')
  if (p.deployment?.mode === 2 && stake && amount) {
    const levels = holderLevels(p.deployment)
    const sync = () => {
      const limit = Math.min(
        levels[stake.selectedIndex][1],
        p.deployment.maximum / 1e9,
      )
      amount.max = String(limit)
      if (+amount.value > limit) amount.value = String(limit)
    }
    stake.onchange = sync
    sync()
  }
  if (p.labId && !config.network) {
    const el = $('#labActor')
    el.onchange = () => {
      if (!$('#tradeInfo')) return
      $('#tradeInfo').innerHTML = kv(
        'Trading',
        p.vmBalances
          ? (p.vmBalances[el.value] || 0).toFixed(6) + ' ' + p.symbol + ' held'
          : 'Awaiting token issue',
      )
    }
    el.onchange()
  }
  for (const btn of document.querySelectorAll('[data-campaign]'))
    btn.onclick = async () => {
      btn.disabled = true
      try {
        const actor = config.network ? owner : $('#labActor').value,
          action = btn.dataset.campaign
        const field = (k) => document.querySelector('[name="' + k + '"]')?.value
        const value = {
          amount: field('bidAmount'),
          stake: field('stake'),
          asset: field('asset'),
        }
        if (
          action === 'join' &&
          stake &&
          amount &&
          (!amount.reportValidity() ||
            !(+amount.value > 0) ||
            +amount.value > +amount.max)
        )
          throw Error('Check the SOL amount for this level.')
        if (p.deployment.mode === 3 && ['join', 'reveal'].includes(action)) {
          const key = 'bid/' + p.mint + '/' + actor
          if (action === 'join') {
            if (Number(value.amount) !== p.deployment.limit / 1e9)
              throw Error('Deposit the wallet limit for this auction')
            const tier = Number(field('tier')),
              salt = Array.from(
                crypto.getRandomValues(new Uint8Array(32)),
                (x) => x.toString(16).padStart(2, '0'),
              ).join('')
            if (!Number.isInteger(tier) || tier < 1 || tier > 8)
              throw Error('Choose a tier from 1 to 8')
            if (localStorage.getItem(key)) {
              const prior = JSON.parse(localStorage.getItem(key))
              if (
                !confirm('Resubmit the saved commitment with the same deposit?')
              )
                return
              value.commitment = prior.commitment
              value.amount = prior.amount
            } else {
              const input = new Uint8Array(112)
              input.set(new solanaWeb3.PublicKey(p.mint).toBytes())
              input.set(new solanaWeb3.PublicKey(actor).toBytes(), 32)
              const data = new DataView(input.buffer)
              data.setBigUint64(
                64,
                BigInt(Math.round(Number(value.amount) * 1e9)),
                true,
              )
              data.setBigUint64(72, BigInt(tier), true)
              input.set(
                salt.match(/../g).map((v) => parseInt(v, 16)),
                80,
              )
              value.commitment = Array.from(
                new Uint8Array(await crypto.subtle.digest('SHA-256', input)),
                (x) => x.toString(16).padStart(2, '0'),
              ).join('')
              localStorage.setItem(
                key,
                JSON.stringify({
                  salt,
                  tier,
                  commitment: value.commitment,
                  amount: value.amount,
                }),
              )
              document.querySelector('[name=salt]').value = salt
            }
          } else
            Object.assign(
              value,
              field('salt')
                ? { salt: field('salt'), tier: Number(field('tier')) }
                : JSON.parse(localStorage.getItem(key) || '{}'),
            )
        }
        if (config.network) return await walletAction(p, action, value, true)
        details(
          await api('action/' + p.mint, {
            actor,
            action,
            value,
            campaign: true,
            seq: p.events.length,
          }),
        )
        setSigner(actor)
        toast('Action completed')
      } catch (e) {
        toast(e.message)
      } finally {
        btn.disabled = false
      }
    }
}

function builder(index) {
  let i = Number(index ?? activePay[0])
  if (!activePay.includes(i)) i = activePay[0]
  form = {}
  $('#app').innerHTML =
    '<div class="wrap studioHeading"><a href="#index" class="button" aria-label="Launchpad">' +
    ico(ArrowLeft) +
    '</a><h1>Create token</h1><p class="modeNote">' +
    (config.network
      ? 'Wallet mode · Signature required'
      : '') +
    '</p></div>' +
    '<form class="wrap columns" id="form"><div><div class="panel"><h3>01 &nbsp; Token details</h3><div class="pair">' +
    field('name') +
    field('symbol') +
    '</div>' +
    '<label class="imageDrop"><span id="filetext" class="button"></span><input class="file" title="Choose image" name="file" type="file" accept="image/png,image/jpeg,image/webp"></label>' +
    field('description') +
    (config.network
      ? '<details class="extra"><summary>Use existing metadata or a token address</summary>' +
        field('uri') +
        '<label>Existing mint (optional)<input name="existingMint" placeholder="Leave empty for a new token"></label><p>Existing tokens only route future fees after setup. Earlier fees stay with prior recipients.</p></details>'
      : '') +
    '</div><div class="panel"><h3>Fees</h3><select id="mode" hidden>' +
    activePay
      .map(
        (j) =>
          '<option value="' +
          j +
          '" ' +
          (j === i ? 'selected' : '') +
          '>' +
          policies[j][0] +
          '</option>',
      )
      .join('') +
    '</select>' +
    picker('pay', 'How do you earn fees?', policies, i, activePay) +
    '<div id="conditions"></div></div></div><aside><div class="panel"><h3>Preview</h3><div id="summary"></div></div></aside></form>'
  const f = $('#form')
  wireWizard(f, launch)
  connectPicker(f, 'pay', policies, $('#mode'))
  f.elements.name.placeholder = 'e.g. First Light'
  f.elements.symbol.placeholder = 'LIGHT'
  f.elements.description.placeholder = 'What is your project about?'
  $('#recipient').innerHTML = field('community')
  f.elements.community.placeholder = 'Solana wallet address'
  f.elements.community.spellcheck = false
  f.elements.community.autocomplete = 'off'
  f.elements.community.addEventListener('input', e => {
    if (e.target.value !== e.target.value.trim()) e.target.value = e.target.value.trim()
  })
  let lastSplit = 6000
  const setRoute = (idx) => {
    f.elements.buyback.selectedIndex = idx
    f.elements.buyback.dispatchEvent(new Event('change'))
  }
  // Creator is the already signed owner. Only Wallet asks for another address.
  f.elements.buyback.addEventListener('change', (event) => {
    if (!event.bubbles || ![0, 2].includes(i)) return
    const raw = Number(f.elements.devBps.value)
    const creator = f.elements.buyback.selectedIndex === 4
    if (raw > 0 && raw < 10000) lastSplit = raw
    if (creator || raw === 10000) {
      const input = f.querySelector('[data-unit=devBps]')
      input.value = creator ? '100' : String(lastSplit / 100)
      input.dispatchEvent(new Event('input'))
    }
  })
  const updateStudio = studio(f, {
    config,
    ico,
    esc,
    kv,
    owner: () => (config.network ? owner : config.owner),
    access,
    policies,
    routes,
  })
  function draw() {
    $('#feeExample').open = false
    const fields = groups[i].split(' ').filter(Boolean)
    $('#conditions').innerHTML =
      fields.map(field).join('') +
      (i === 0
        ? '<input type="hidden" name="liquidity" value="5000"><input type="hidden" name="sustain" value="0"><p class="fine">The first verified reading at or above target unlocks fees. Minimum liquidity is $5,000.</p>'
        : '')
    $('#distribution').innerHTML = i === 7 ? '' : field('devBps')
    humanUnits($('#distribution'))
    humanUnits($('#conditions'))
    summary()
  }
  function setupChoices(el) {
    const genesis = i === 7 && el.symbol.value.toUpperCase() === 'BUDGET' &&
      !!config.genesisWallet && (!config.network || (owner === config.genesisWallet && !config.budgetMint))
    $('#genesisReserve').hidden = el.retainFees.disabled = !genesis
    if (!genesis) el.retainFees.checked = false
    const canPayCreator = i === 0 || i === 2
    const solo = canPayCreator && el.buyback.selectedIndex === 4
    const noRoute = el.retainFees.checked
    $('#feeRoutes').hidden = el.buyback.disabled = noRoute
    const chosen = noRoute ? 0 : +el.buyback.value
    const holders = !noRoute && ((i === 7 && !chosen) || el.buyback.selectedIndex === 3)
    const holderButton = f.querySelector('[data-pick=route] [data-choice="3"]')
    holderButton.hidden = i === 7
    holderButton.parentElement.classList.toggle('withHolders', i !== 7)
    el.holderFees.disabled = !holders
    const first = f.querySelector('[data-pick=route] [data-choice="0"]')
    const creatorButton = f.querySelector('[data-pick=route] [data-choice="4"]')
    creatorButton.hidden = !canPayCreator
    first.parentElement.classList.toggle('withCreator', canPayCreator)
    const label = i === 7 ? 'Holders' : 'Wallet'
    if (first.dataset.route !== label) {
      first.dataset.route = label
      first.innerHTML = (i === 7 ? dialIcon('holders', 21) : symbolFor('wallet')) + label
      el.buyback.options[0].textContent = label
    }
    $('#recipient').hidden = noRoute || holders || !!chosen || solo
    f.querySelector('[data-pick=pay] .choiceHelp').hidden = true
    el.community.disabled = $('#recipient').hidden
    el.community.required = !el.community.disabled
    const mode = el.kind.selectedIndex
    if (mode) {
      if (mode === 2)
        el.limit.value = Math.min(
          +el.maximum.value,
          Number(JSON.parse(el.holderTiers.value).at(-1)[1]) || 0,
        )
      el.minRaise.value = Math.min(0.1, +el.limit.value, +el.maximum.value)
        .toFixed(9)
        .replace(/0+$/, '')
        .replace(/\.$/, '')
      $('#poolNote').textContent =
        'Raise at least ' +
        el.minRaise.value +
        ' SOL. Launch within 24 hours or participants can claim a refund.'
    }
    const values = {
      ...Object.fromEntries(new FormData(f)),
      owner: config.network ? owner : config.owner,
    }
    const actual = payoutMode(values, i, config)
    const opts = optionsFor(values, actual, config)
    const remainder = Number(((10000 - +el.devBps?.value) / 100).toFixed(2))
    el.community.closest('label').firstChild.textContent = 'Recipient wallet address' +
      (remainder > 0 && remainder < 100 ? ' · ' + remainder + '% of net fees' : '')
    if (chosen) {
      const source =
        i === 7
          ? 'Use all net fees.'
          : i === 0
            ? 'Fees wait until the target is verified. Then use the remainder after your share.'
            : 'Use fees left after your payout.'
      f.querySelector('[data-pick=route] .choiceHelp').textContent =
        source +
        (chosen === 1
          ? ' Burn the tokens bought back.'
          : ' Lock the tokens bought back permanently.') +
        ' Buys start at 0.1 SOL in reserve and run at most once a minute.'
    }
    const block = (key, n, reason) => {
      const node = f.querySelector(
        '[data-pick="' + key + '"] [data-choice="' + n + '"]',
      )
      node.disabled = !!reason && node.getAttribute('aria-pressed') !== 'true'
      node.title = reason || ''
    }
    for (let n = 1; n < access.length; n++)
      block(
        'access',
        n,
        opts.existing
          ? 'Existing tokens are already trading.'
          : n === 2 && !config.budgetMint
            ? 'BUDGET is unavailable.'
            : '',
      )
    block(
      'pay',
      0,
      !config.oracle ? 'No independent price source configured.' : '',
    )

    const restrictions = [
      [
        'access',
        opts.existing
          ? 'Only Public is available for existing tokens.'
          : !config.budgetMint
            ? 'Holder access is unavailable until BUDGET is configured.'
            : '',
      ],
      [
        'pay',
        [!config.oracle ? 'Market goals need a configured price source.' : '']
          .filter(Boolean)
          .join(' '),
      ],
    ]
    for (const [k, description] of restrictions) {
      const picker = f.querySelector('[data-pick="' + k + '"]')
      if (!picker.querySelector('.limits'))
        picker.insertAdjacentHTML('beforeend', '<p class="limits fine"></p>')
      const msg = picker.querySelector('.limits')
      msg.hidden = !description
      msg.textContent = description
    }
    $('#buyLock').hidden = opts.existing && !+el.dev.value
    const route = f.querySelector('[data-pick=route]')
    const blocked = opts.noBuy
    for (let n = 1; n < 3; n++) block('route', n, blocked)
    $('#buyHint').hidden = !blocked
    $('#buyHint').textContent = blocked
    route.querySelector('legend').textContent = canPayCreator ? 'Who receives the fees?' : i === 7 ? 'Where do the fees go?' : 'Where does the rest go?'
    route.querySelector('.choiceHelp').hidden = !chosen && !holders && !solo
    if (solo) route.querySelector('.choiceHelp').textContent =
      (i === 0 ? 'Once the target is verified, all net fees go to your creator wallet' : 'All net fees go to your creator wallet up to the lifetime limit') +
      (values.owner ? ' · ' + short(values.owner) : '') + '.'
    if (holders) route.querySelector('.choiceHelp').textContent =
      (i === 7 ? 'All net fees' : i === 0 ? 'After the target, fees left after your payout' : 'Fees left after your payout') +
      ' go to holders by token balance. The creator wallet is excluded. Checks run every 6 hours with a 1 SOL minimum.'
    if (i !== 7 && !(+values.devBps > 0 && +values.devBps <= 10000))
      return 'Choose your share above 0% or select Zero.'
    if (i === 8 && !(+values.devBps > 0 && +values.devBps < 10000))
      return 'Choose a share between 0.01% and 99.99%.'
    // The signed minimum is calculated only when the final pool size is known.
    return conflictFor(values, actual, config, undefined, {
      pendingQuote: true,
    })
  }
  function summary() {
    const dev = Number(f.elements.devBps?.value || 0) / 100
    const validShare =
      (i === 7 || !!f.elements.devBps?.value) &&
      Number.isFinite(dev) &&
      (i === 7 || dev > 0) &&
      dev <= 100
    const el = f.elements
    const buying = +el.dev.value > 0
    const devPicker = f.querySelector('[data-pick=devAction]')
    if (!buying) devPicker.dataset.selected = '0'
    const action = Number(devPicker.dataset.selected || 0)
    for (const button of devPicker.querySelectorAll('button'))
      button.setAttribute(
        'aria-pressed',
        String(+button.dataset.choice === action),
      )
    $('#devOptions').hidden = !buying
    const locking = buying && action === 1
    $('#lockTerms').hidden = !locking
    const burning = buying && action === 2
    $('#devBurnTerms').hidden = el.devBurnPct.disabled = !burning
    for (const preset of f.querySelectorAll('[data-dev-burn]'))
      preset.setAttribute(
        'aria-pressed',
        String(
          burning && +preset.dataset.devBurn === el.devBurnPct.valueAsNumber,
        ),
      )
    for (const preset of f.querySelectorAll('[data-dev]'))
      preset.setAttribute(
        'aria-pressed',
        String(+el.dev.value === +preset.dataset.dev),
      )
    const vest = !buying
      ? 0
      : locking
        ? +$('#lockMode').value
        : burning
          ? el.devBurnPct.valueAsNumber === 100
            ? 5
            : 6
          : 4
    el.vest.value = String(vest)
    const burnShare = burning
      ? devBurnShare({ vest, devBurnPct: el.devBurnPct.value })
      : null
    const burnText =
      burnShare == null ? 'Enter 0.01% to 100%.' : devBurnText(burnShare)
    const burnResult = $('#devBurnResult')
    if (burning && burnResult.textContent !== burnText)
      burnResult.textContent = burnText
    const help = devPicker.querySelector('.choiceHelp')
    const description =
      vest === 1
        ? 'Your tokens unlock evenly, second by second, starting at launch.'
        : locking && vest === 0
          ? 'All your tokens unlock together at the end of the lock period.'
          : devActions[action][1]
    if (help.textContent !== description) help.textContent = description
    const earn = vest === 3
    $('#marketOptions').hidden = !earn
    $('#marketOptions')
      .querySelectorAll('input,select')
      .forEach((node) => (node.disabled = !earn))
    const duration = f.querySelector('[data-unit=duration]')
    duration.closest('label').firstChild.textContent =
      vest === 1 ? 'Vesting period (days)' : 'Lock period (days)'
    duration.setAttribute('aria-describedby', 'releaseHint')
    const hint = $('#releaseHint')
    const seconds = +el.duration.value
    hint.hidden = vest !== 1 || !(seconds > 0)
    if (!hint.hidden) {
      const halfway =
        seconds % 2 === 0 ? '50% after ' + releaseTime(seconds / 2) + ' · ' : ''
      const example =
        halfway +
        '100% after ' +
        releaseTime(seconds) +
        '. Claim unlocked tokens whenever you want.'
      if (hint.textContent !== example) hint.textContent = example
    }
    duration.closest('label').hidden =
      duration.disabled =
      el.duration.disabled =
        !locking || vest > 1
    const expiry = f.querySelector('[data-unit=expiry]')
    expiry.closest('label').hidden = expiry.disabled =
      !earn || !+el.forfeit.value
    if (earn && !+el.forfeit.value) {
      expiry.value = '90'
      el.expiry.value = '7776000'
    }
    $('#bands').hidden = !+el.buyback.value || i !== 2
    const targets = earn
      ? el.thresholds.value.split(',').slice(0, 3)
      : [100000, 500000, 1000000]
    $('#bands .fine').textContent =
      'Buybacks start at 90% and drop to ' +
      targets
        .map(
          (x, j) =>
            [70, 50, 30][j] +
            '% at $' +
            (Number.isFinite(+x) ? Number(x).toLocaleString('en-US') : '—'),
        )
        .join(', ') +
      '. Your creator limit still applies.' +
      (earn ? ' These levels follow your first three Dev buy goals.' : '')
    const conflict = setupChoices(el)
    for (const panel of f.querySelectorAll(
      ':scope > div > .panel:nth-child(2)',
    )) {
      if (!panel.querySelector('.early'))
        panel.insertAdjacentHTML(
          'beforeend',
          '<p class="conflict early" hidden></p>',
        )
      panel.querySelector('.early').hidden = !conflict
      panel.querySelector('.early').textContent = conflict
    }
    $('#conflict').hidden = !conflict
    $('#conflict').textContent = conflict
    if (conflict && el.invites && !el.invites.value.trim()) {
      $('#conflict').textContent = 'Invite launch requires at least one buyer.'
      const link = document.createElement('button')
      link.type = 'button'
      link.textContent = 'Edit launch type'
      link.onclick = () => {
        $('[data-step="1"]').click()
        el.invites.focus()
      }
      $('#conflict').append(link)
    }
    $('#submit').disabled = config.browseOnly || !!conflict || !!f.dataset.sending
    const caption = config.browseOnly
      ? 'Launch unavailable'
      : f.dataset.sending
      ? 'Preparing…'
      : config.network
        ? !owner
          ? 'Connect wallet'
          : 'Review draft'
        : el.kind.selectedIndex
          ? 'Review pool'
          : 'Review launch'
    if ($('#submit').dataset.caption !== caption) {
      $('#submit').dataset.caption = caption
      $('#submit').classList.toggle('walletLink', caption === 'Connect wallet')
      $('#submit').innerHTML = caption === 'Connect wallet' ? caption : speedMark(caption, 'review')
    }
    const maxShare = i === 2 && +el.buyback.value ? Math.min(dev, 70) : dev
    $('#splitSample').innerHTML = el.retainFees.checked ? '<p>1 SOL stays in the shared treasury, credited to $BUDGET.</p>' : validShare
      ? example(f, config.platformBps, i)
      : '<p>Choose a positive creator share or select Zero.</p>'
    updateStudio({
      i,
      buying,
      locking,
      burning,
      burnShare,
      maxShare,
      validShare,
    })
  }
  f.oninput = (event) => {
    if (event.target.id === 'mode') return
    if (event.target.dataset?.unit === 'devBps' && (i === 0 || i === 2)) {
      const share = +f.elements.devBps.value
      if (share > 0 && share < 10000) lastSplit = share
      if (share === 10000 && f.elements.buyback.selectedIndex !== 4) setRoute(4)
      if (share < 10000 && f.elements.buyback.selectedIndex === 4) setRoute(0)
    }
    summary()
  }
  f.onchange = (e) => {
    const t = e.target
    if (t.name === 'file') return
    if (t.id !== 'mode') {
      summary()
      return
    }
    const oldShare = form.devBps
    const oldIndex = i
    form = { ...form, ...Object.fromEntries(new FormData(f)) }
    delete form.file
    if (oldIndex === 7) form.devBps = oldShare
    i = +t.value
    if (i === 7 || i === 8 || oldIndex === 7) setRoute(0)
    if ((i === 0 || i === 2) && +form.devBps === 10000) setRoute(4)
    if (i === 8 && !(+form.devBps > 0 && +form.devBps < 10000))
      delete form.devBps
    draw()
  }
  async function launch(data, mode, creator) {
    const button = f.querySelector('#submit')
    if (button.disabled || f.dataset.sending) return
    f.dataset.sending = 'true'
    button.disabled = true
    summary()
    try {
      const file = data.file
      delete data.file
      if ((data.kind !== 'Public' || +data.dev > 0) && !(+data.rate > 0))
        throw Error('Review the first purchase before signing.')
      if (+data.deadlineLaunch <= Date.now() / 1000)
        throw Error(
          'Reopen the confirmation window to refresh the launch deadline.',
        )
      if (!data.name?.trim() || !data.symbol?.trim())
        throw Error('Enter a name and ticker')
      if (file.size > 1048576) throw Error('Select an image up to 1 MB')
      if (file.size)
        data.image = await new Promise((ok, no) => {
          const r = new FileReader()
          r.onload = () => ok(r.result)
          r.onerror = no
          r.readAsDataURL(file)
        })
      if (config.network) {
        if (!owner || owner !== creator)
          throw Error('Check your connected wallet')
        data.owner = creator
        if (data.existingMint) {
          data.existing = true
          data.mint = data.existingMint.trim()
        } else {
          const key = await crypto.subtle.generateKey('Ed25519', false, [
            'sign',
            'verify',
          ])
          data.mint = String(
            new solanaWeb3.PublicKey(
              new Uint8Array(
                await crypto.subtle.exportKey('raw', key.publicKey),
              ),
            ),
          )
          await mintStore(data.mint, key.privateKey)
        }
      }
      data.mode = config.modes[payoutMode(data, mode, config)]
      data.timeout = creatorTimeout(data)
      if (config.network) {
        const w = window.phantom?.solana || window.solana
        if (!w?.signMessage || String(w.publicKey) !== owner)
          throw Error('The creator wallet must support message signing')
        const digest = Array.from(
          new Uint8Array(
            await crypto.subtle.digest(
              'SHA-256',
              new TextEncoder().encode(JSON.stringify(data)),
            ),
          ),
          (x) => x.toString(16).padStart(2, '0'),
        ).join('')
        const { text, nonce } = await api('challenge', {
          owner,
          mint: data.mint,
          digest,
        })
        const expected = [
          'BUDGET / Create one launch draft / v2',
          location.origin,
          'Network ' + config.genesis,
          'Program ' + config.program,
          'Owner ' + owner,
          'Mint ' + data.mint,
          'Terms SHA256 ' + digest,
          // Signed v2 challenge text must match authority.mjs byte for byte.
          'After 7 days without a signed check-in, creator pay ends permanently and net fees go to the holder vault.',
          'Platform ' +
            config.platform +
            ' / ' +
            config.platformBps / 100 +
            '%',
          'Optional fee mint ' +
            (config.budgetMint || 'none') +
            ' / ' +
            config.priceRaw +
            ' raw units for programmable launches',
        ]
        const lines = text.split('\n')
        if (
          lines.length !== expected.length + 3 ||
          expected.some((x, i) => lines[i] !== x) ||
          !/^Expires [0-9TZ:.\-]+$/.test(lines[expected.length]) ||
          !/^[a-f0-9]{48}$/.test(nonce) ||
          lines[expected.length + 1] !== 'Nonce ' + nonce ||
          lines[expected.length + 2] !== 'No transfer or delegation.'
        )
          throw Error('Unexpected draft authorization')
        const signed = await w.signMessage(
          new TextEncoder().encode(text),
          'utf8',
        )
        data.authorization = {
          nonce,
          signature: btoa(String.fromCharCode(...signed.signature)),
        }
      }
      const p = await api('create', data)
      location.hash = 'token/' + p.mint
    } catch (e) {
      toast(e.message)
    } finally {
      delete f.dataset.sending
      if (f.isConnected) summary()
    }
  }
  draw()
}
function kv(k, v) {
  return (
    '<div class="kv"><span>' + esc(k) + '</span><b>' + esc(v) + '</b></div>'
  )
}
const act = (id, label) =>
  '<button data-action="' + id + '">' + label + '</button>'
async function mintStore(id, key) {
  const open = indexedDB.open('budget-mint-signers', 1)
  open.onupgradeneeded = () => open.result.createObjectStore('signers')
  return new Promise((resolve, reject) => {
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result,
        tx = db.transaction('signers', 'readwrite'),
        store = tx.objectStore('signers')
      const request =
        key === null
          ? store.delete(id)
          : key
            ? store.put(key, id)
            : store.get(id)
      tx.oncomplete = () => {
        resolve(request.result)
        db.close()
      }
      tx.onabort = () => reject(tx.error)
    }
  })
}
async function walletAction(p, action, value, campaign = false) {
  const provider = window.phantom?.solana || window.solana
  if (!owner || String(provider?.publicKey) !== owner)
    throw Error('Connect the signing wallet first')
  if (
    provider.supportedTransactionVersions &&
    !provider.supportedTransactionVersions.has(0)
  )
    throw Error('A v0 wallet is required')
  if (action === 'launch' && !(await mintStore(p.mint)))
    throw Error(
      'Mint signer unavailable in this browser. Check mint status first.',
    )
  const signer = owner,
    page = location.hash
  const data = await api('prepare/' + p.mint, {
    actor: owner,
    action,
    value,
    campaign,
  })
  const tx = solanaWeb3.VersionedTransaction.deserialize(
    Uint8Array.from(atob(data.raw), (x) => x.charCodeAt(0)),
  )
  const expectedSigners =
    data.launch || data.mintSigner ? [owner, p.mint] : [owner]
  verifyFees(tx.message)
  const methods = tx.message.compiledInstructions.map((i) =>
    String(tx.message.staticAccountKeys[i.programIdIndex]),
  )
  if (
    tx.version !== 0 ||
    data.size !== tx.serialize().length ||
    data.size > 1232 ||
    tx.message.header.numRequiredSignatures !== expectedSigners.length ||
    expectedSigners.some(
      (key, i) => String(tx.message.staticAccountKeys[i]) !== key,
    ) ||
    tx.message.recentBlockhash !== data.blockhash ||
    JSON.stringify(methods) !== JSON.stringify(data.programs)
  )
    throw Error('Transaction review mismatch')
  if ((data.launch || data.mintSigner) && action !== 'launch')
    throw Error('Unexpected mint signature')
  if (
    data.launch &&
    methods[0] !== '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'
  )
    throw Error('Unexpected launch program')
  if (
    data.mintSigner &&
    (methods.slice(0, -3).length !== 1 || methods[0] !== config.program)
  )
    throw Error('Unexpected registration program')
  if (data.launch || data.mintSigner) {
    const key = await mintStore(p.mint)
    tx.addSignature(
      new solanaWeb3.PublicKey(p.mint),
      new Uint8Array(
        await crypto.subtle.sign('Ed25519', key, tx.message.serialize()),
      ),
    )
  }
  if (
    !confirm(
      'Solana · Jito only · ' +
        data.stage +
        ' · ' +
        p.symbol +
        ' · ' +
        data.size +
        ' bytes\\n' +
        feeNotice +
        '\n' +
        (action === 'run' && p.ctoAddress && !p.chain?.cto?.active
          ? paysHolders(p.policy)
            ? 'The first payout also funds rent for a 208-byte holder vault.\n'
            : 'If the deadline has passed, the first payout also funds rent for a 208-byte holder vault.\n'
          : '') +
        (data.mintSigner
          ? 'Register immutable terms. No issue yet.'
          : data.rent
            ? 'Lookup table rent up to ' +
              sol(data.rent) +
              '. This step does not issue a token.'
            : action === 'launch'
              ? 'Create mint and permanently lock the split. Check metadata, fees and recipients.'
              : 'Check the transaction in your wallet.') +
        '\\n' +
        data.programs.join('\\n'),
    )
  )
    return
  const result = await signViaJito(
    provider,
    tx,
    data.ticket,
    api,
    () =>
      owner === signer &&
      String(provider.publicKey) === signer &&
      location.hash === page,
  )
  popup(
    '<h3>Submitted</h3><a href="https://solscan.io/tx/' +
      esc(result.signature) +
      '" target="_blank" rel="noopener">View transaction ↗</a><p id="confirm">Waiting for finalization…</p>',
  )
  for (let n = 0; n < 30; n++) {
    await new Promise((resolve) => setTimeout(resolve, 2000))
    const status = await api('receipt/' + p.mint, {
      signature: result.signature,
      alt: data.alt,
    })
    if (status.waiting) continue
    if (data.launch) await mintStore(p.mint, null)
    if ($('#confirm'))
      $('#confirm').textContent = data.alt
        ? 'Table ready. Continue to launch.'
        : 'Finalized. Check observed recipients below.'
    if (location.hash === '#token/' + p.mint) {
      if (data.alt) details(await api('token/' + p.mint))
      else await refresh(p)
    }
    return
  }
  if ($('#confirm'))
    $('#confirm').textContent =
      'Still pending. Check the signature and refresh before retrying.'
}
function ctoStatus(p) {
  const r = p.state
  if (!automaticCTO(p.policy, p.deployment)) return null
  if (
    (config.network || p.labId) &&
    (!p.chain?.ruleMatch ||
      p.chain?.stale ||
      !p.chain?.identity?.verified ||
      (p.deployment && !p.campaign?.launched))
  )
    return { pending: true }
  const end = r.beat + r.timeout
  return { end, expired: Date.now() >= end * 1000 }
}
function holderInfo(p) {
  const a = p.chain?.cto || p.simCto
  const id = a?.address || p.ctoAddress
  if (!id) return ''
  return (
    kv(paysHolders(p.policy) ? 'Holder vault' : 'Holder vault · after CTO', id) +
    kv('Holder payouts', 'Every 6 hours · 1 SOL minimum') +
    kv('Balance checks', '00:00, 06:00, 12:00, 18:00 UTC') +
    (a?.cursor < a?.count
      ? kv('Distribution in progress', sol(a.amount) + ' total')
      : '') +
    kv('Net fees collected', sol(a?.credited || 0)) +
    kv('Paid to holders', sol(a?.paid || 0)) +
    kv('Awaiting distribution', sol((a?.credited || 0) - (a?.paid || 0))) +
    (a?.round
      ? kv('Snapshot slot', String(a.slot)) +
        kv('Wallets processed', a.cursor + ' / ' + a.count) +
        '<a class="button" download href="/api/holders/' +
        p.mint +
        '">Download holder snapshot</a>'
      : '') +
    '<p class="fine">Amounts below 1 SOL roll over. Fees received at or after a check count toward the next one. Eligible wallets receive SOL automatically based on their token balances. The creator address, pools and program vaults are excluded. Two signed snapshot approvals are required. Other wallets may belong to the creator.</p>'
  )
}
function ctoInfo(p) {
  if (paysHolders(p.policy) && !p.policy.devBps) return holderInfo(p)
  const x = ctoStatus(p)
  if (!x) return ''
  if (x.pending) return kv('Automatic CTO', '7 days · awaiting verification')
  const stamp =
    new Date(x.end * 1000).toISOString().slice(0, 19).replace('T', ' ') + ' UTC'
  return (
    kv(
      'Automatic CTO',
      x.expired
        ? 'Deadline passed · creator payouts stop'
        : '7 days without a signed check-in',
    ) +
    kv(x.expired ? 'Deadline' : 'Check in before', stamp) +
    holderInfo(p) +
    '<p class="fine">Only a signed check-in resets the timer. The program uses Solana time. Refresh for the latest deadline.</p>'
  )
}
function policyIntro(p) {
  const r = p.state
  if (r.terms === SHARED_RETAIN)
    return '<h3>Treasury reserve</h3><p>All creator fees stay in the shared treasury. This rule has no withdrawal or payout.</p>'
  const rule = displayedMode(p)
  const title = policies[rule]?.[0] || p.mode
  const remaining = (10000 - r.platformBps) / 100
  const route = p.deployment?.buyback
    ? ([1, 3].includes(p.deployment.buyback) ? 'buybacks and burns' : 'buybacks and locks')
    : paysHolders(r) ? 'eligible holders of this token, by balance' : 'the designated wallet'
  const text = {
    0: sharedFees(r) ? 'All fees wait in the treasury until the target is verified. The first payout includes accumulated fees.' : 'Creator payouts depend on verified market cap and liquidity targets.',
    2: sharedFees(r) ? 'Creator earnings stop at the lifetime limit. Excess fees stay in the treasury without withdrawal.' : 'Once the creator reaches the lifetime limit, remaining fees go to ' + route + '.',
    7: 'The creator earns nothing. ' + remaining + '% of creator fees goes to ' + route + '.',
    8: 'The creator gets a fixed share. The rest of the net fees go to ' + route + '.',
  }[rule]
  return '<h3>Fee policy <em>' + esc(title) + '</em></h3>' +
    (text ? '<p>' + esc(text) + '</p>' : '') +
    kv('BUDGET', r.platformBps / 100 + '% of creator fees') +
    (rule === 7 ? '' : kv('Creator maximum', r.devBps / 100 + '% of net fees'))
}
function details(p) {
  const r = p.state,
    flat = p.mode === 'Static Split',
    chain = p.chain,
    net = config.network
  const status = !net
    ? ''
    : chain?.ruleMatch
      ? chain.atomic
        ? 'Atomic launch and current route verified'
        : 'Current route matches · prior fees excluded'
      : chain?.staticMatch
        ? 'Finalized static split matches'
        : 'Unverified · Check setup'
  const roles = [
    p.owner,
    r.worker,
    r.reviewer,
    r.community,
    ...[1, 2, 3, 4, 5].map((i) => r['v' + i]),
  ].filter(
    (k, i, a) =>
      k !== solanaWeb3.PublicKey.default.toString() && a.indexOf(k) === i,
  )
  const pending = !!p.deployment && !p.campaign?.launched && !chain
  $('#app').innerHTML =
    assetHeader(p) +
    (pending ? launchIntro(p) : tokenPoster(p) +
    '<aside class="orderBox localOrder"><h2 class="deskBar">Market order<span>' +
    (net ? 'Wallet trade' : '') +
    '</span></h2>' +
    '<label for="amount">Amount · ' +
    (p.quoteMint ? 'BUDGET' : 'SOL') +
    ' to buy or ' +
    esc(p.symbol) +
    ' to sell</label>' +
    '<input id="amount" aria-label="Trade amount" value="1" inputmode="decimal">' +
    '<div class="quickAmount"><button>0.1</button><button>0.5</button><button>1</button><button>5</button></div>' +
    '<div id="tradeInfo">' +
    kv(
      'Trading',
      net
        ? '1% slippage · ' + (p.quoteMint ? 'BUDGET' : 'SOL')
        : p.labId
          ? 'Select a signer'
          : p.holdings.toFixed(4) + ' ' + p.symbol + ' held',
    ) +
    '</div>' +
    '<div class="actions">' +
    act('buy', p.quoteMint ? 'Buy · BUDGET' : 'Buy · SOL') +
    act('sell', 'Sell · ' + esc(p.symbol)) +
    '</div><p class="fine">' +
    (net
      ? 'Check amounts and network in your wallet.'
      : p.labId
        ? 'Reference rate · $150 per SOL'
        : '1% creator fee · Reference rate $150 per SOL') +
    '</p></aside></div>') +
    (!net && !p.labId ? sandboxTape(p) : '') +
    '<div class="wrap assetTools"><div class="line"><a class="button" href="#profile/' +
    p.owner +
    '">Developer ↗</a><button id="verify">' +
    ico(ShieldCheck) +
    ' Verify</button><a class="button" download="' +
    esc(p.symbol) +
    '.json" href="/api/token/' +
    p.mint +
    '">' +
    ico(Download) +
    ' Export</a></div><p>' +
    esc(p.description) +
    '</p></div>' +
    '<section class="wrap columns vaultGrid"><div><div class="panel feePolicy">' +
    policyIntro(p) +
    (net ? '<p class="fine">' + status + '</p>' : '') +
    ctoInfo(p) +
    (r.salary ? kv('Pay period', r.period / 86400 + ' days') : '') +
    Object.entries({
      salary: 'Period limit',
      cap: 'Lifetime limit',
      job: 'Job amount',
      minimum: 'Batch minimum',
    })
      .filter(([k]) => r[k])
      .map(([k, label]) => kv(label, sol(r[k])))
      .join('') +
    (r.target
      ? kv('Stage', r.stage) +
        kv('Required cap', money(r.target)) +
        kv('Unlock', r.sustain ? r.sustain + ' seconds at target' : 'First verified reading') +
        kv('Required liquidity', money(r.liquidity))
      : '') +
    (r.quorum
      ? kv(
          'Approvals',
          r.approvals.toString(2).split('1').length - 1 + ' / ' + r.quorum,
        )
      : '') +
    (r.job
      ? kv('Work status', ['Pending', 'Accepted', 'Cancelled'][r.jobStatus]) +
        '<p>' +
        esc(p.terms) +
        '</p>'
      : '') +
    (p.deployment?.buyback
      ? kv(
          'Buyback',
          [1, 3].includes(p.deployment.buyback) ? 'Buy & burn' : 'Buy & lock',
        )
      : paysHolders(r) ? kv('Distribution', 'Token holders')
      : r.terms === SHARED_RETAIN ? kv('Distribution', 'Retained in treasury')
      : sharedFees(r) && r.devBps === 10000 ? kv('Creator wallet', short(r.owner)) : displayedMode(p) === 9
        ? ''
        : kv(
            p.ctoAddress
              ? 'Payout wallet before CTO'
              : r.salary && r.devBps === 10000
                ? 'Overflow wallet'
                : 'Community',
            short(p.deployment?.treasury || r.community),
          )) +
    '<details><summary>Wallets & verification</summary>' +
    (chain
      ? kv(net ? 'Finalized slot' : 'Slot', chain.slot) +
        kv(
          'Upgrade authority',
          chain.identity?.upgradeAuthority ||
            (chain.identity?.verified ? 'Immutable' : 'Unknown'),
        ) +
        kv('Pending at Pump', p.quoteMint ? 'See explorer' : sol(chain.pending))
      : '') +
    kv(
      'Recipient route',
      flat
        ? 'Direct split'
        : chain?.stale
          ? 'Snapshot expired · Refresh before relying on it'
          : chain?.ruleMatch
            ? '100% to PDA'
            : '100% to PDA requested',
    ) +
    kv('Platform wallet', r.platform) +
    (paysHolders(r) || r.terms === SHARED_RETAIN || (sharedFees(r) && r.devBps === 10000) || p.deployment?.buyback ? '' : kv('Recipient wallet', p.deployment?.treasury || r.community)) +
    (p.deployment ? kv('Launch PDA', r.community) : '') +
    kv('Creator', r.owner) +
    (flat ? '' : kv(sharedFees(r) ? 'Shared treasury' : 'PDA', p.vault)) +
    (sharedFees(r) && chain?.ledger ? kv('Mint ledger', chain.ledger) : '') +
    '</details><details><summary>All rules and recipients</summary><pre>' +
    esc(
      JSON.stringify(
        readable({
          policy: p.policy,
          requested: p.shares,
          observed: chain?.shares,
          state: p.state,
        }),
        null,
        2,
      ),
    ) +
    '</pre></details></div></div><aside>' +
    (pending ? '' : allocation(p)) +
    '<div class="panel controls"><h3>Fee vault</h3>' +
    kv(
      'Available balance',
      net && flat ? 'Direct split' : sol(p.balance - r.reserved - r.burn),
    ) +
    kv('Creator paid', net && flat ? 'See chain history' : sol(r.paid)) +
    (r.reserved ? kv('Reserved', sol(r.reserved)) : '') +
    (r.burn ? kv('Buy & burn', sol(r.burn)) : '') +
    (p.deployment || p.labId
      ? chain
        ? act('distribute', 'Sweep / distribute')
        : ''
      : net
        ? '<p>' +
          (p.existing
            ? 'Existing mint · fees before lock go to the previous recipients.'
            : 'New token · lookup table first, then one atomic launch. Use the same browser for both steps.') +
          '</p><div class="actions">' +
          (!chain && !p.existing
            ? act('launch', p.alt ? 'Continue atomic launch' : 'Prepare launch')
            : '') +
          (p.existing && !chain?.revoked
            ? act('setup', 'Next setup step')
            : '') +
          (chain?.matched ? act('distribute', 'Sweep / distribute') : '') +
          '</div>'
        : '<label>Signer<select id="actor">' +
          roles
            .map(
              (k) =>
                '<option value="' +
                k +
                '">' +
                (k === p.owner
                  ? 'Creator'
                  : k === r.worker
                    ? 'Worker / treasury'
                    : k === r.reviewer
                      ? 'Reviewer'
                      : 'Signer') +
                ' · ' +
                short(k) +
                '</option>',
            )
            .join('') +
          '</select></label><div class="actions"><input id="fee" aria-label="Creator fees in SOL" value="1">' +
          act('deposit', 'Add SOL') +
          '</div>') +
    '<div class="actions">' +
    (r.terms !== SHARED_RETAIN && !(sharedFees(r) && r.target && !r.stage && !chain?.cto?.expired) && ((!net && !p.labId) || (!flat && chain?.ruleMatch))
      ? act('run', flat ? 'Distribute fees' : 'Execute payout')
      : '') +
    (!net && !p.labId
      ? act('auto', p.auto ? 'Stop scheduler' : 'Auto every 15s')
      : '') +
    (r.quorum ? act('approve', 'Approve batch') : '') +
    (r.timeout && !ctoStatus(p)?.pending && (!net || owner === p.owner)
      ? act('heartbeat', 'Sign check-in') +
        (automaticCTO(r, p.deployment) ? '' : act('pause', 'Pause'))
      : '') +
    (r.job ? act('accept', 'Accept work') + act('cancel', 'Cancel work') : '') +
    (r.target ? act('observe', 'Record sample') : '') +
    (r.burnRate ? act('burn', 'Burn entered tokens') : '') +
    '</div><p class="fine">' +
    (net
      ? 'Wallet mode · No audit. External admins may change routing.'
      : p.labId
        ? 'The selected account signs each action.'
        : 'These actions do not request a wallet signature.') +
    '</p></div><div class="panel tokenHistory"><h3>History</h3>' +
    (!p.events.length && !p.signatures?.length ? '<p>No events yet.</p>' : '') +
    (p.signatures || [])
      .map(
        (s) =>
          '<a class="event" target="_blank" rel="noopener" href="https://solscan.io/tx/' +
          esc(s.signature) +
          '">' +
          (s.err ? 'Failed' : 'Finalized') +
          ' ' +
          short(s.signature) +
          ' ↗</a>',
      )
      .join('') +
    [...p.events]
      .reverse()
      .map(
        (e) =>
          '<details class="event"><summary>' +
          esc(eventTitle(e.type)) +
          ' <small>' +
          new Date(e.time * 1000).toLocaleTimeString('en-GB') +
          '</small></summary><pre>' +
          esc(JSON.stringify(readable({ ...e, type: eventTitle(e.type) }), null, 2)) +
          '</pre></details>',
      )
      .join('') +
    '</div></aside></section>'
  for (const action of document.querySelectorAll('#app [data-action]')) {
    const role = {launch:'launch', distribute:'split', run:'split', buy:'buy', sell:'sell'}[action.dataset.action]
    if (role) action.innerHTML = speedMark(esc(action.textContent), role)
  }
  if (!pending) marketTools(p)
  animateScene()
  campaignControls(p)
  const deliveryBox = $('#deliveryInfo')
  if (
    deliveryBox &&
    !net &&
    p.campaign?.launched &&
    p.campaign.distributed < p.campaign.received - p.campaign.devTokens
  ) {
    const poll = async () => {
      if (!deliveryBox.isConnected) return
      try {
        const latest = await api('token/' + p.mint)
        if (!deliveryBox.isConnected) return
        const g = latest.campaign
        deliveryBox.innerHTML = deliveryText(latest)
        if (g.distributed >= g.received - g.devTokens) {
          const actor = $('#labActor')?.value
          details(latest)
          if (actor) setSigner(actor)
          return
        }
      } catch {}
      setTimeout(poll, 3000)
    }
    setTimeout(poll, 3000)
  }
  if (p.deployment && !chain) {
    for (const el of document.querySelectorAll('[data-action]'))
      if (el.dataset.action !== 'launch') el.hidden = true
  }
  $('#proof').onclick = async () => {
    try {
      if (config.network && p.chain) await api('sync/' + p.mint)
      const { passport: x } = await api('token/' + p.mint)
      popup(
        '<div class="proofTitle">' +
          proofSeal +
          '<span>Chain &nbsp; / &nbsp; Solana<br>Program &nbsp; / &nbsp; BUDGET</span></div><h3>Launch verification</h3><p>' +
          (x.slot
            ? (net ? 'Finalized slot ' : 'Slot ') + x.slot
            : 'No confirmed on-chain proof') +
          '</p><p>Only the first allocation can be reserved. Anyone can trade directly on Pump, even in the same slot.</p>' +
          x.lines
            .map(
              (l) =>
                '<section class="event"><b>' +
                esc(l.name) +
                ' · ' +
                esc(l.status) +
                '</b><pre>' +
                esc(l.proof) +
                '</pre><small>' +
                esc(l.limit) +
                '</small></section>',
            )
            .join('') +
          '<pre>Policy hash ' +
          esc(x.policyHash) +
          '</pre>',
      )
    } catch (e) {
      toast(e.message)
    }
  }
  $('#copy').onclick = async () => {
    await navigator.clipboard.writeText(p.mint)
    toast('Mint copied')
  }
  $('#refresh').onclick = () => refresh(p)
  $('#verify').onclick = async () => {
    try {
      const current = await api('token/' + p.mint)
      const live = net ? await api('sync/' + p.mint) : null
      popup(
        '<h3>Verification</h3><p>Event chain and policy hash ' +
          (current.valid ? 'match.' : 'do not match.') +
          '</p><p>' +
          (net
            ? live.chain?.ruleMatch || live.chain?.staticMatch
              ? 'Finalized recipients match at slot ' + live.chain.slot
              : !live.chain
                ? 'Awaiting verified issue'
                : 'Route or policy mismatch'
            : 'These records do not prove an on-chain transaction.') +
          '</p><pre>' +
          esc(
            JSON.stringify(
              readable(
                live?.chain ||
                  current.chain ||
                  current.campaign || { shares: current.shares },
              ),
              null,
              2,
            ),
          ) +
          '</pre>',
      )
    } catch (e) {
      toast(e.message)
    }
  }
  document.querySelectorAll('[data-action]').forEach(
    (btn) =>
      (btn.onclick = async () => {
        btn.disabled = true
        const action = btn.dataset.action,
          value = $(action === 'deposit' ? '#fee' : '#amount')?.value
        try {
          if (net) await walletAction(p, action, value)
          else {
            const actor = $('#labActor')?.value || $('#actor')?.value
            const x = await api('action/' + p.mint, {
              seq: p.events.length,
              actor,
              action,
              value,
            })
            details(x)
            if ($('#labActor')) setSigner(actor)
            else $('#actor').value = actor
            toast('Balances updated')
          }
        } catch (e) {
          toast(e.message)
        } finally {
          btn.disabled = false
        }
      }),
  )
}
async function refresh(p) {
  try {
    if (!config.network && p.labId) {
      const actor = $('#labActor')?.value || config.owner
      const latest = await api('token/' + p.mint)
      details(
        await api('action/' + p.mint, {
          actor,
          action: 'sync',
          seq: latest.events.length,
        }),
      )
      setSigner(actor)
    } else {
      const current = await api((config.network ? 'sync/' : 'token/') + p.mint)
      if (location.hash === '#token/' + p.mint) details(current)
    }
  } catch (e) {
    toast(e.message)
  }
}
async function developer(address) {
  const data = await api('profile/' + address)
  if (location.hash !== '#profile/' + address) return
  $('#app').innerHTML = developerPage(data, address, items, {
    esc, logo, money, sol, connected: Boolean(owner),
  })
  $('.profileName').onclick = async () => {
    try {
      await navigator.clipboard.writeText(address)
      toast('Address copied')
    } catch {
      toast('Copy unavailable')
    }
  }
  $('#link').onclick = async () => {
    if (!owner) return $('#wallet').onclick()
    try {
      const provider = window.phantom?.solana || window.solana
      if (!provider?.signMessage)
        throw Error('Connect a wallet supporting message signatures')
      const other = new solanaWeb3.PublicKey(
          $('[name=other]').value.trim(),
        ).toString(),
        addresses = [address, other],
        message =
          'BUDGET / Solana / public developer link / v1\n' +
          addresses.join('\n')
      const actor = String((await provider.connect()).publicKey),
        i = addresses.indexOf(actor)
      if (i < 0 || other === address)
        throw Error('Select one of two different wallets')
      const signed = await provider.signMessage(
        new TextEncoder().encode(message),
        'utf8',
      )
      const signatures = JSON.parse(
        sessionStorage.getItem(message) || '[null,null]',
      )
      signatures[i] = btoa(String.fromCharCode(...signed.signature))
      sessionStorage.setItem(message, JSON.stringify(signatures))
      if (!signatures.every(Boolean)) {
        $('#linkhint').textContent =
          'First signature recorded. Switch wallets and sign the same link.'
        return
      }
      await api('link', { addresses, signatures })
      sessionStorage.removeItem(message)
      await developer(address)
    } catch (e) {
      toast(e.message)
    }
  }
}
let releaseGuide
async function route() {
  stopDirectory?.()
  stopDirectory = undefined
  releaseGuide?.()
  releaseGuide = undefined
  $('#launchDialog')?.close()
  markets.close()
  const id = ++routeId
  try {
    const [page, key] = location.hash.slice(1).split('/')
    if (page === 'home' && (key === '02' || key === '03')) {
      document.body.dataset.edition = key
      nav('')
      editionHome($('#app'), key)
      scrollTo(0, 0)
      return
    }
    delete document.body.dataset.edition
    if (!page || page === 'home') {
      nav('')
      home()
      scrollTo(0, 0)
      animateScene()
      return
    }
    const directoryPage = page === 'index' && (key === 'local' || key === 'budget')
    const x = await api(directoryPage ? 'launches' : 'list')
    if (id !== routeId) return
    items = x.items
    config = x.config
    nav(page)
    scrollTo(0, 0)
    if (page === 'profile') await developer(key)
    else if (page === 'index') {
      directory(key)
      if (directoryPage && (config.network || config.browseOnly)) stopDirectory = watchDirectory(id)
    }
    else if (page === 'market') publicMarket(key)
    else if (page === 'create') builder(key)
    else if (page === 'dashboard') {
      mountDashboard($('#app'), {
        config,
        items: ledger(true),
        account: () => (config.network || config.browseOnly ? owner : config.owner),
        active: () => routeId === id,
        api,
        esc,
        ico,
        logo,
        money,
        short,
        sol,
        badge,
        displayedMode,
        policies,
        ctoStatus,
        walletAction,
        toast,
      })
    } else if (page === 'rules') rulesPage()
    else if (page === 'token') {
      if (
        !items.some((item) => item.mint === key) &&
        /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(key)
      ) {
        location.hash = 'market/' + key
        return
      }
      const p = await api('token/' + key)
      if (routeId === id) {
        details(p)
        if (
          config.network &&
          (p.chain ||
            p.deployment ||
            p.existing ||
            p.pendingIssue ||
            p.launchSignature)
        )
          await refresh(p)
      }
    } else if (page === 'faq' || page === 'docs') {
      releaseGuide = mountGuide($('#app'), page, key, config)
    } else home()
    if (id === routeId && page !== 'token') {
      animateScene()
    }
  } catch (e) {
    toast(e.message)
  }
}
window.onhashchange = () => changePage(route)
route()
