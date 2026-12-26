import { paysHolders, sharedFees, SHARED_RETAIN } from './compatibility.mjs'
import { speedMark } from './speed.js'
import { tokenSeal } from './instruments.js'
import { symbolFor, highlight } from './signal.js'
import { Plus, Copy, ExternalLink, History, Coins, Layers } from 'lucide'

export function mountDashboard(
  app,
  {
    config,
    items,
    account,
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
    active,
  },
) {
  const net = config.network,
    owner = account()
  const root = document.createElement('section')
  root.className = 'portfolio'
  app.replaceChildren(root)
  const $ = (s) => root.querySelector(s)
  const live = () => root.isConnected && active() && owner === account()
  const copy = (id, what) =>
    `<button data-copy="${esc(id)}" aria-label="Copy ${what} address" title="Copy ${what} address">${esc(short(id))} ${ico(Copy, 13)}</button>`
  const create = `<a class="button issue" href="#create">${speedMark('Create token', 'create', 'utility')}</a>`
  const bar = (name, extra = '') =>
    `<h2 class="deskBar">${name}<span>${extra}</span></h2>`
  const header = `<header class="dashboardPoster"><h1>${tokenSeal('', 'vault')}<span>My tokens</span></h1>
 ${owner ? `<div class="pfWallet"><span>Wallet</span>${copy(owner, 'wallet')}<a class="button" href="#profile/${esc(owner)}">Profile ${ico(ExternalLink, 13)}</a></div>` : ''}
 <div class="pfNav"><button id="reloadDesk" aria-label="Refresh token data">${speedMark('Refresh', 'refresh')}</button>${create}</div></header>`
  root.innerHTML = header
  highlight($('.pfNav .issue'))
  $('#reloadDesk').onclick = () => location.reload()
  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-copy]')
    if (!btn) return
    try {
      await navigator.clipboard.writeText(btn.dataset.copy)
      toast('Address copied')
    } catch {
      prompt('Copy address', btn.dataset.copy)
    }
  })
  if (!owner || !items.length) {
    root.insertAdjacentHTML(
      'beforeend',
      `<section class="pfPanel"><div class="pfEmpty">${ico(Layers, 36)}
   <h2>${owner ? 'No launches yet' : 'Connect your wallet'}</h2>
   <p>${owner ? 'Your tokens and fee history will appear here after your first launch.' : 'See your BUDGET launches and manage creator fees.'}</p>
   ${owner ? create : '<button class="walletLink" id="pfConnect">Connect wallet</button>'}</div></section>`,
    )
    if (!owner)
      $('#pfConnect').onclick = () => document.querySelector('#wallet').click()
    return
  }

  let data = items.slice(),
    selected = '',
    detail = null,
    revision = 0,
    busy = false,
    sort = 'vault',
    direction = -1,
    tab = 'fees',
    expiry
  const basic = (p) => !net && !p.labId
  const flat = (p) => p.mode === 'Static Split'
  const stale = (p) =>
    net &&
    p.chain &&
    (p.chain.stale ||
      !p.chain.checkedAt ||
      Date.now() - p.chain.checkedAt > 90000)
  const draft = (p) => !basic(p) && !p.chain
  const matches = (p) =>
    basic(p) ||
    (!stale(p) &&
      p.chain?.revoked &&
      (flat(p)
        ? p.chain.staticMatch
        : p.chain.ruleMatch && p.chain.identity?.verified))
  const tracked = (p) => matches(p) && !p.quoteMint && (!flat(p) || basic(p))
  const vault = (p) =>
    tracked(p)
      ? p.balance - (p.state.reserved || 0) - (p.state.burn || 0)
      : null
  const paid = (p) => (tracked(p) ? p.state.paid : null)
  const cap = (p) => (draft(p) || stale(p) ? null : p.mc)
  const amount = (n) => (Number.isFinite(n) ? sol(n) : '—')
  const stamp = (t) =>
    new Date(t * 1000).toISOString().slice(5, 16).replace('T', ' ') + ' UTC'
  const status = (p) => {
    if (draft(p)) return 'Setup'
    if (stale(p)) return 'Refresh'
    if (!matches(p)) return 'Check rules'
    const cto = ctoStatus(p)
    if (cto?.expired || paysHolders(p.policy)) return 'Holder vault'
    if (cto?.end && cto.end - Date.now() / 1000 <= 86400) return 'Check in'
    if (p.chain?.pending > 0) return 'At Pump'
    if (p.auto) return 'Auto'
    return vault(p) > 0 ? 'In vault' : '—'
  }
  function totals() {
    $('#pfNote').textContent =
      (net
        ? 'Wallet mode · Refresh to check the selected token on Solana.'
        : '') +
      (data.some((p) => !tracked(p))
        ? ' A dash means incomplete or unavailable data.'
        : '')
  }
  const modes = new Map(
    data.map((p) => [
      displayedMode(p),
      policies[displayedMode(p)]?.[0] || p.mode,
    ]),
  )
  const columns = [
    ['name', 'Token'],
    ['cap', 'Est. cap'],
    ['vault', 'Vault'],
    ['paid', 'Paid to you'],
  ]
  root.insertAdjacentHTML(
    'beforeend',
    `

 <div class="pfGrid">
 <section class="pfPanel pfAssets">${bar('Select a token', '<b id="pfCount"></b>')}
 <div class="pfFilters">
 <label>${symbolFor('find')}<input type="search" id="pfSearch" placeholder="Name, ticker or address" aria-label="Search your tokens"></label>
 <button type="button" id="pfFilterToggle" aria-expanded="false" aria-controls="pfFilterPanel">Filters</button><div id="pfFilterPanel" hidden><select id="pfMarket" aria-label="Market"><option value="">All markets</option><option>Pump.fun</option><option>PumpSwap</option></select>
 <select id="pfRule" aria-label="Fee rule"><option value="">All rules</option>${[...modes].map(([id, label]) => `<option value="${id}">${esc(label)}</option>`).join('')}</select>
 </div></div>
 <div class="pfHead">${columns.map(([id]) => `<button data-sort="${id}"></button>`).join('')}</div>
 <div id="pfRows"></div>
 </section>
 <section class="pfPanel pfManage" id="pfManage" tabindex="-1" aria-label="Creator fees"></section>
 <details class="pfPanel pfActivity"><summary>History <span id="pfTicker"></span></summary>
 <div class="pfTabs"><button data-view="fees" aria-pressed="true">${ico(Coins, 15)} Fee history</button><button data-view="all" aria-pressed="false">${ico(History, 15)} All events</button><a class="button" id="pfExport" download>${speedMark('Export', 'export')}</a></div>
 <div id="pfLog"></div>
 </details></div><div class="pfFoot"><span id="pfNote"></span><span id="pfMessage" role="status"></span></div>
 <dialog id="pfDialog" aria-labelledby="pfTitle"></dialog>`,
  )
  function renderList() {
    const q = $('#pfSearch').value.trim().toLowerCase(),
      market = $('#pfMarket').value,
      mode = $('#pfRule').value
    const read = { name: (p) => p.name, cap, vault, paid }[sort]
    const shown = data
      .filter(
        (p) =>
          (!market || p.route === market) &&
          (!mode || String(displayedMode(p)) === mode) &&
          [p.name, p.symbol, '$' + p.symbol, p.mint].some((x) =>
            x.toLowerCase().includes(q),
          ),
      )
      .sort((a, b) => {
        const x = read(a),
          y = read(b)
        if (x == null || y == null) return Number(x == null) - Number(y == null)
        return direction * (sort === 'name' ? x.localeCompare(y) : x - y)
      })
    $('#pfFilterToggle').innerHTML = speedMark(
      'Filters' + (market || mode ? ' · ' + (!!market + !!mode) : ''),
      'filters',
    )
    $('#pfCount').textContent =
      shown.length === data.length
        ? String(data.length)
        : shown.length + ' of ' + data.length
    for (const [id, title] of columns) {
      const btn = $('[data-sort="' + id + '"]')
      btn.dataset.active = String(id === sort)
      btn.textContent =
        title + (id === sort ? (direction < 0 ? ' ↓' : ' ↑') : '')
      btn.setAttribute(
        'aria-label',
        'Sort by ' +
          title +
          (id === sort ? (direction < 0 ? ', descending' : ', ascending') : ''),
      )
    }
    $('#pfRows').innerHTML =
      shown
        .map(
          (
            p,
          ) => `<button class="pfRow" data-mint="${esc(p.mint)}" aria-pressed="${p.mint === selected}">
   <span class="pfName">${logo(p)}<span><b>${esc(p.name)}</b><small>$${esc(p.symbol)} <span class="pfShort">· ${esc(short(p.mint))}</span></small></span></span>
   <span><b>${money(cap(p))}</b><small>${draft(p) ? 'Setup' : esc(p.route)}</small></span>
   <span><b>${amount(vault(p))}</b>${!tracked(p) ? '<small>' + status(p) + '</small>' : ''}</span>
   <span><b>${amount(paid(p))}</b></span></button>`,
        )
        .join('') ||
      '<div class="pfBlank">No matching tokens. <button id="pfClear">Clear filters</button></div>'
    return shown
  }
  function filter() {
    const shown = renderList()
    if (!shown.some((p) => p.mint === selected)) select(shown[0]?.mint || '')
  }
  function row(k, v) {
    return `<div class="pfLine"><span>${k}</span><strong>${v}</strong></div>`
  }
  function action(key, title, disabled = false) {
    return `<button data-fee="${key}" ${disabled ? 'disabled' : ''}>${title}</button>`
  }
  const opened = new Map()
  root.addEventListener(
    'toggle',
    (e) => {
      if (e.target.matches('.pfTools,.pfRuleDetail') && e.target.isConnected)
        opened.set(selected + e.target.className, e.target.open)
    },
    true,
  )
  function renderManager(p) {
    const r = p.state,
      ct = ctoStatus(p),
      id = esc(p.mint),
      ok = matches(p) && p.valid,
      direct = flat(p) && !basic(p)
    const available = vault(p)
    const limit = r.cap || r.salary
    const link = `<a class="button" href="#token/${id}">${draft(p) ? 'Continue setup' : 'Open token'} ${symbolFor('arrow')}</a>`
    const waiting = sharedFees(r) && r.target && !r.stage && !ct?.expired
    let rules = row('Fee rule', r.terms === SHARED_RETAIN ? 'Treasury reserve' : badge(p))
    if (sharedFees(r)) rules += row('Shared treasury', copy(p.vault, 'treasury'))
    if (!flat(p)) {
      if (r.terms !== SHARED_RETAIN) rules += row('Platform fee', r.platformBps / 100 + '%')
      if (sharedFees(r) && r.terms !== SHARED_RETAIN && !paysHolders(r) && !p.deployment?.buyback) {
        const solo = r.devBps === 10000
        rules += row(solo ? 'Creator wallet' : 'Recipient wallet',
          copy(solo ? p.owner : p.deployment?.treasury || r.community, 'recipient'))
      }
      rules += row(
        ct?.expired ? 'Creator after takeover' : 'Creator share of net fees',
        ct?.expired ? '0%' : (r.target ? 'Up to ' : '') + r.devBps / 100 + '%',
      )
      if (limit)
        rules += row(
          r.cap ? 'Lifetime cap' : 'Payout limit',
          amount(limit) + (r.cap ? '' : ' / ' + r.period / 86400 + ' days'),
        )
      if (r.cap && tracked(p))
        rules += row('Remaining cap', amount(Math.max(0, r.cap - r.paid)))
      if (r.target) {
        rules += row('Target market cap', money(r.target))
        rules += row('Milestone', r.stage ? 'Unlocked' : r.sustain ? r.sustain + 's hold' : 'Waiting for a verified reading')
      }
      if (paysHolders(r)) {
        const reserve = p.chain?.cto || p.simCto
        rules += row('Distribution', 'Token holders · by balance')
        rules += row('Payout checks', 'Every 6 hours · 1 SOL minimum')
        if (reserve) rules += row('Holder vault', amount(reserve.credited - reserve.paid))
      }
      if (r.reserved || r.burn)
        rules += row(sharedFees(r) ? 'Retained · no withdrawal' : 'Reserved', amount(r.reserved + r.burn))
      if (p.deployment?.buyback)
        rules += row(
          'Buyback',
          [1, 3].includes(p.deployment.buyback) ? 'Buy & burn' : 'Buy & lock',
        )
    }
    const check = ok && r.timeout && !ct?.pending && !ct?.expired
    const note = !p.valid
      ? 'History check failed. Actions unavailable.'
      : draft(p)
        ? 'Finish setup on the token page.'
        : stale(p)
          ? 'Snapshot expired. Refresh to check this token.'
          : !ok
            ? 'Check the on-chain fee rules on the token page.'
            : ct?.expired
              ? 'Check-in missed. Net fees now go to the holder vault.'
              : ct?.end
                ? 'Check in by ' + stamp(ct.end) + ' to keep earning.'
                : direct
                  ? 'Pump sends fees directly to the configured wallets.'
                  : ''
    $('#pfManage').innerHTML =
      bar(
        'Creator fees',
        net ? 'Wallet mode' : '',
      ) +
      `
     <div class="pfIdentity">${logo(p)}<div><b>${esc(p.name)}</b><small>$${esc(p.symbol)} · ${esc(p.route)}</small></div>${copy(p.mint, 'mint')}</div>
     <div class="pfMonitor"><div><small>${direct ? 'Pending at Pump' : 'Available in vault'}</small><strong>${direct ? amount(ok && !p.quoteMint ? p.chain.pending : null) : amount(available)}</strong></div>
     <div><small>Paid to you</small><strong>${amount(paid(p))}</strong></div></div>
     ${p.chain && !direct ? row('Pending at Pump', amount(ok && !p.quoteMint ? p.chain.pending : null)) : ''}
     ${note ? `<p class="pfNotice">${esc(note)}</p>` : ''}
     <div class="pfActions">
     ${ok && p.chain ? action('distribute', direct ? 'Distribute at Pump' : 'Move fees from Pump', !p.quoteMint && !p.chain.pending) : ''}
     ${waiting ? '<span>Held until target</span>' : ok && !direct && r.terms !== SHARED_RETAIN ? action('run', speedMark('Distribute fees', 'split'), !available) : ''}
     ${check ? action('heartbeat', speedMark('Check in', 'check')) : ''}
     </div>
     <details class="pfRuleDetail" ${opened.get(selected + 'pfRuleDetail') ? 'open' : ''}><summary>Fee settings</summary>${rules}</details>
     ${ok && basic(p) ? `<details class="pfTools" ${opened.get(selected + 'pfTools') ? 'open' : ''}><summary>Vault tools</summary><div class="pfAuto"><span>Auto payout · 15s</span>${action('auto', p.auto ? 'Turn off' : 'Turn on')}</div>${action('deposit', ico(Plus, 14) + ' Add fees')}</details>` : ''}
     <div class="pfLinks">${link}</div>`
    root.querySelectorAll('.pfActions button').forEach(highlight)
  }
  function history() {
    const p = detail
    if (!p) return
    const chainRows = net
      ? (p.signatures || [])
          .map(
            (s) =>
              `<a class="pfEntry" target="_blank" rel="noopener" href="https://solscan.io/tx/${esc(s.signature)}"><time>${s.blockTime ? stamp(s.blockTime) : 'Slot ' + esc(s.slot)}</time><b>${s.err ? 'Failed' : 'Finalized'} · ${flat(p) ? 'Split' : 'Vault'}</b><strong>${esc(short(s.signature))} ↗</strong></a>`,
          )
          .join('')
      : ''
    const entries = p.events
      .slice()
      .reverse()
      .filter(
        (e) =>
          tab === 'all' ||
          e.details?.fees != null ||
          /fees|run|distribut|scheduler|heartbeat|repurchase|holder|BUYBACK|deposit/i.test(
            e.type,
          ),
      )
    const labels = {
      'Local launch': 'Launch',
      'Simulated fees': 'Fees',
      'Simulated migration': 'Migration',
      'Simulated holder snapshot': 'Holder snapshot',
      buy: 'Buy fee',
      sell: 'Sell fee',
      run: 'Payout',
      heartbeat: 'Check-in',
      distribute: 'Pump distribution',
    }
    const rows = entries
      .slice(0, 80)
      .map((e) => {
        const d = e.details || {}
        const creator = d.dev ?? d.payouts?.find(([id]) => id === owner)?.[1]
        const credit = d.fees ?? (e.type === 'Simulated fees' ? d.amount : null)
        return `<div class="pfEntry"><time>${stamp(e.time)}</time><b>${esc(labels[e.type] || e.type)}</b><strong>${credit != null ? '+' + amount(credit) : creator != null ? amount(creator) + ' to you' : d.slot ? 'Slot ' + esc(d.slot) : '—'}</strong></div>`
      })
      .join('')
    $('#pfLog').innerHTML =
      chainRows + rows ||
      '<div class="pfBlank">No ' +
        (tab === 'fees' ? 'fee activity' : 'events') +
        ' recorded yet.</div>'
    $('#pfLog').scrollTop = 0
  }
  const message = (s) => {
    $('#pfMessage').textContent = s
  }
  function idle() {
    clearTimeout(expiry)
    if (!live()) return
    const times = data
      .flatMap((p) => [
        ...(net && p.chain && !stale(p) ? [p.chain.checkedAt + 90001] : []),
        ...(ctoStatus(p)?.end
          ? [ctoStatus(p).end * 1000, ctoStatus(p).end * 1000 - 86400000]
          : []),
      ])
      .filter((n) => n > Date.now())
    if (times.length)
      expiry = setTimeout(
        () => {
          if (!live()) return
          totals()
          renderList()
          if (detail) renderManager(detail)
          idle()
        },
        Math.min(2147483600, Math.min(...times) - Date.now() + 50),
      )
  }
  function renderDetail(p) {
    detail = p
    data = data.map((item) => (item.mint === p.mint ? p : item))
    totals()
    renderList()
    renderManager(p)
    history()
    idle()
  }
  async function select(mint, sync = false) {
    const id = ++revision
    const focused = document.activeElement?.dataset?.mint === mint
    selected = mint
    detail = null
    const item = data.find((p) => p.mint === mint)
    const loading = item
      ? 'Loading ' + esc(item.name) + '…'
      : 'Select a token to see fee details.'
    $('#pfManage').innerHTML =
      bar('Creator fees') + '<div class="pfBlank">' + loading + '</div>'
    $('#pfLog').innerHTML = '<div class="pfBlank">' + loading + '</div>'
    $('[data-view=fees]').lastChild.textContent = net
      ? ' On-chain'
      : ' Fee history'
    $('#pfTicker').textContent = item ? '$' + item.symbol : ''
    $('#pfExport').hidden = !item
    if (!item) return
    $('#pfExport').href = '/api/token/' + mint
    $('#pfExport').download = item.symbol + '.json'
    for (const b of root.querySelectorAll('[data-mint]'))
      b.setAttribute('aria-pressed', String(b.dataset.mint === mint))
    try {
      if (
        sync &&
        net &&
        (!draft(item) ||
          item.existing ||
          item.launchSignature ||
          item.pendingIssue ||
          item.deployment)
      )
        await api('sync/' + mint)
      const p = await api('token/' + mint)
      if (!live() || id !== revision) return
      if (p.owner !== owner || p.mint !== mint)
        throw Error('Token or wallet changed.')
      renderDetail(p)
      if (focused && document.activeElement === document.body)
        $('.pfRow[aria-pressed=true]')?.focus({ preventScroll: true })
    } catch (err) {
      if (!live() || id !== revision) return
      $('#pfManage').innerHTML =
        bar('Creator fees') +
        '<p role="alert">' +
        esc(err.message) +
        '</p><button id="pfRetry">Retry</button>'
      $('#pfRetry').onclick = () => select(mint, sync)
      $('#pfLog').textContent = 'History unavailable.'
    }
  }
  function lock(value) {
    busy = value
    $('#reloadDesk').disabled = value
    for (const el of root.querySelectorAll('.pfPanel')) el.inert = value
  }
  async function refresh(sync) {
    if (busy) return
    lock(true)
    message('Updating…')
    try {
      const next = await api('list')
      if (!live()) return
      const own = next.items.filter((p) => p.owner === owner)
      if (
        next.config.network !== net ||
        own.length !== data.length ||
        !own.every((p) => data.some((x) => x.mint === p.mint))
      )
        return location.reload()
      data = own
      totals()
      const shown = renderList()
      await select(
        shown.find((p) => p.mint === selected)?.mint || shown[0]?.mint || '',
        sync,
      )
      message('')
    } catch (e) {
      if (live()) message(e.message)
    } finally {
      lock(false)
    }
  }
  const dialog = $('#pfDialog')
  function ask(action) {
    const p = detail
    if (!p || busy || !live()) return
    const choices = {
      run: [
        'Distribute fees',
        'Apply the fee rule to the available balance. Your share may be limited or zero.',
      ],
      distribute: [
        'Distribute at Pump',
        flat(p)
          ? 'Send fees to the configured wallets.'
          : 'Move pending creator fees to the vault. Payouts are a separate step.',
      ],
      auto: [
        p.auto ? 'Stop auto payouts' : 'Start auto payouts',
        p.auto
          ? 'Stop scheduled distributions.'
          : 'Try distributing fees every 15 seconds, even with the page closed.',
      ],
      heartbeat: ['Check in', 'Reset your 7-day check-in timer to keep receiving creator fees.'],
      deposit: ['Add fees', 'Add SOL to this vault without a wallet transfer.'],
    }
    const [title, text] = choices[action]
    const deadline = action === 'heartbeat' ? ctoStatus(p)?.end : null
    const role = action === 'heartbeat' ? 'check' : action === 'run' || action === 'distribute' ? 'split' : 'continue'
    dialog.innerHTML = `<form method="dialog">
   <header><span>${esc(p.name)} · ${esc(p.symbol)}</span><h2 id="pfTitle">${title}</h2></header>
   <p>${text}</p>
   ${deadline ? row('Current deadline', new Date(deadline * 1000).toISOString().slice(0,16).replace('T',' ') + ' UTC') : ''}
   ${row('Mint', esc(p.mint))}
   ${action === 'run' ? row('Available in vault', amount(vault(p))) + row('Fee rule', badge(p)) : ''}
   ${action === 'deposit' ? '<label>Amount in SOL<input name="deposit" type="number" required value="1" min="0.000000001" max="1000" step="0.000000001"></label>' : ''}
   <div class="launchActions"><button type="button" id="pfCancel" autofocus>${speedMark('Cancel','back','utility')}</button><button type="submit">${speedMark(net ? 'Continue to wallet' : title, net ? 'continue' : role)}</button></div></form>`
    $('#pfCancel').onclick = () => dialog.close()
    dialog.querySelector('form').onsubmit = async (e) => {
      e.preventDefault()
      const value = dialog.querySelector('input')?.value
      dialog.close()
      if (!live() || busy || detail !== p) return
      if (!matches(p) || (action === 'heartbeat' && ctoStatus(p)?.expired))
        return toast('Refresh and check the fee rules first.')
      lock(true)
      message('Updating ' + p.symbol + '…')
      try {
        if (net) await walletAction(p, action, value)
        else
          await api('action/' + p.mint, {
            seq: p.events.length,
            actor: owner,
            action,
            value,
          })
        if (live()) message(net ? '' : 'Balances updated.')
      } catch (err) {
        if (live()) {
          toast(err.message)
          message('Check the latest status before retrying.')
        }
      } finally {
        if (live()) await select(p.mint, net)
        lock(false)
      }
    }
    dialog.showModal()
  }
  $('#pfFilterToggle').onclick = () => {
    const panel = $('#pfFilterPanel')
    panel.hidden = !panel.hidden
    $('#pfFilterToggle').setAttribute('aria-expanded', String(!panel.hidden))
  }
  $('#reloadDesk').onclick = () => refresh(true)
  for (const id of ['#pfSearch', '#pfRule', '#pfMarket']) $(id).oninput = filter
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('button')
    if (!btn || busy) return
    const d = btn.dataset
    if (d.mint) {
      select(d.mint)
      if (matchMedia('(max-width: 940px)').matches) {
        $('#pfManage').focus({ preventScroll: true })
        $('#pfManage').scrollIntoView({ block: 'start' })
      } else $('.pfRow[aria-pressed=true]')?.focus({ preventScroll: true })
    }
    if (d.sort) {
      direction = sort === d.sort ? -direction : d.sort === 'name' ? 1 : -1
      sort = d.sort
      renderList()
    }
    if (d.view) {
      tab = d.view
      for (const el of root.querySelectorAll('[data-view]'))
        el.setAttribute('aria-pressed', String(el.dataset.view === tab))
      history()
    }
    if (d.fee) ask(d.fee)
    if (btn.id === 'pfClear') {
      for (const id of ['#pfSearch', '#pfRule', '#pfMarket']) $(id).value = ''
      filter()
      $('#pfSearch').focus()
    }
  })
  totals()
  filter()
  idle()
  if (!net) {
    const poll = setInterval(() => {
      if (!live()) return clearInterval(poll)
      if (
        !busy &&
        !dialog.open &&
        !document.hidden &&
        data.some((p) => p.auto || p.labId) &&
        !root.contains(document.activeElement)
      )
        refresh(false)
    }, 16000)
  }
}
