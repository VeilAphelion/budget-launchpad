import { symbolFor, highlight } from './signal.js'
import { ticket } from './trading.js'
import { candles } from './candles.js'
import { desk } from './desk.js'
import { favorites, leaders } from './discovery.js'
const valid = (s) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)
const utc = (t) =>
  new Date(t).toISOString().slice(5, 16).replace('T', ' ') + ' UTC'
export function terminal({ api, esc, money, delta, short, account, kv }) {
  let dispose = () => {}
  const close = () => {
    dispose()
    dispose = () => {}
  }
  const icon = (x) =>
    '<span class="marketIcon"><span>' +
    esc(x.symbol.slice(0, 1)) +
    '</span>' +
    (x.logo
      ? '<img loading="lazy" referrerpolicy="no-referrer" alt="" src="' +
        esc(x.logo) +
        '">'
      : '') +
    '</span>'
  const icons = (root) =>
    root.querySelectorAll('.marketIcon img').forEach((img) => {
      img.onerror = () => img.remove()
      if (img.complete && !img.naturalWidth) img.remove()
    })

  const periods = { m5: '5m', h1: '1h', h6: '6h', h24: '24h' }

  let sort = 'volume',
    descending = true,
    period = 'h24'
  function value(x, key) {
    if (key !== 'volume' && key !== 'change') return x[key]
    return (
      x[key + 's']?.[period] ??
      x.txns?.[period]?.[key] ??
      (period === 'h24' ? x[key] : null)
    )
  }
  function rank(a, b) {
    const x = value(a, sort),
      y = value(b, sort)
    if (x == null || y == null) return Number(x == null) - Number(y == null)
    return descending ? y - x : x - y
  }
  function age(ms) {
    if (!ms) return '—'
    const mins = Math.max(0, Math.floor((Date.now() - ms) / 60000))
    if (mins < 60) return mins ? mins + 'm' : '<1m'
    if (mins < 1440) return Math.floor(mins / 60) + 'h'
    return Math.floor(mins / 1440) + 'd'
  }
  function table(root) {
    const fav = favorites()
    const trending = leaders(document.querySelector('.trendDesk'), {
      icon,
      esc,
      money,
      delta,
    })
    const top = document.querySelector('.feedTop')
    top.innerHTML =
      '<input type="search" placeholder="Token name, ticker or address" aria-label="Search live markets"><button type="button" title="Refresh markets" aria-label="Refresh markets"></button>'
    const reload = top.querySelector('button')
    top.insertAdjacentHTML('afterbegin', symbolFor('find'))
    reload.innerHTML = symbolFor('reload')
    root.innerHTML = `<div class="marketFilters">
        <select class="venueChoice" aria-label="Market"><option value="">All markets</option><option>Pump.fun</option><option>PumpSwap</option></select>
        <button type="button" class="watchOnly" aria-pressed="false">${symbolFor('star')}Watchlist</button>
        <label class="sortLabel"><span>Sort by</span>
        <select class="sortChoice" aria-label="Sort tokens">
          <option value="volume:desc">Highest volume</option><option value="volume:asc">Lowest volume</option>
          <option value="change:desc">Biggest gainers</option><option value="change:asc">Biggest losers</option>
          <option value="mc:desc">Highest market cap</option><option value="mc:asc">Lowest market cap</option>
          <option value="mintCreated:desc">Newest first</option><option value="mintCreated:asc">Oldest first</option>
        </select></label>
        <div class="periodPick" role="group" aria-label="Volume and change period">${Object.entries(
          periods,
        )
          .map(
            ([k, v]) =>
              '<button type="button" data-period="' +
              k +
              '">' +
              v +
              '</button>',
          )
          .join('')}</div><span class="boardStatus">Connecting</span></div>
      <div class="feedRows" aria-busy="true" aria-label="Token markets">${'<div class="loadingToken" aria-hidden="true"></div>'.repeat(12)}</div><p class="fine" role="status"></p>`
    const input = top.querySelector('input'),
      watch = root.querySelector('.watchOnly'),
      rows = root.querySelector('.feedRows'),
      status = root.querySelector('p'),
      venueChoice = root.querySelector('.venueChoice'),
      sortChoice = root.querySelector('.sortChoice')
    let data = [],
      venue = '',
      loading = false,
      stream,
      latest = 0,
      closed = false
    let onlySaved = false
    watch.onclick = () => {
      onlySaved = !onlySaved
      watch.setAttribute('aria-pressed', String(onlySaved))
      draw()
    }
    function star(btn, x) {
      const on = fav.ids.has(x.mint)
      if (!btn.firstElementChild) {
        btn.innerHTML = symbolFor('star')
        highlight(btn.parentElement)
      }
      btn.setAttribute('aria-pressed', String(on))
      btn.title =
        (on ? 'Remove ' : 'Add ') +
        x.symbol +
        (on ? ' from' : ' to') +
        ' watchlist'
      btn.setAttribute('aria-label', btn.title)
    }
    const indicator = root.querySelector('.boardStatus'),
      mapped = new Map(),
      visible = new Map()
    function controls() {
      sortChoice.value = sort + ':' + (descending ? 'desc' : 'asc')
      for (const btn of root.querySelectorAll('[data-period]'))
        btn.setAttribute('aria-pressed', String(btn.dataset.period === period))
      const head = rows.querySelector('.liveHead')
      if (head) {
        head.children[2].textContent = periods[period] + ' %'
        head.children[3].textContent = 'Vol ' + periods[period] + ' ≈'
        head.children[3].title =
          'Estimated ' + periods[period] + ' trading volume in USD'
      }
    }
    function reorder() {
      // Keep the same links, images and keyboard focus as live quotes change rank.
      const ordered = [...visible.keys()]
        .map((key) => mapped.get(key))
        .sort(rank)
      let cursor = rows.querySelector('.marketEntry')
      const focus = document.activeElement
      for (const x of ordered) {
        const node = visible.get(x.pair).parentElement
        if (node === cursor) cursor = cursor.nextElementSibling
        else if (rows.moveBefore) rows.moveBefore(node, cursor)
        else rows.insertBefore(node, cursor)
      }
      if (focus !== document.activeElement && rows.contains(focus))
        focus.focus({ preventScroll: true })
    }
    sortChoice.onchange = () => {
      const [key, dir] = sortChoice.value.split(':')
      sort = key
      descending = dir === 'desc'
      controls()
      reorder()
    }
    for (const btn of root.querySelectorAll('[data-period]'))
      btn.onclick = () => {
        period = btn.dataset.period
        controls()
        data.forEach(paint)
        if (sort === 'volume' || sort === 'change') reorder()
      }
    controls()
    function paint(x) {
      const row = visible.get(x.pair)
      if (!row) return
      const [, cap, change, volume] = row.children
      const prev = Number(row.dataset.mc)
      const set = (cell, value) => {
        if (cell.textContent !== value) cell.textContent = value
      }
      set(cap, money(x.mc))
      const pct = value(x, 'change'),
        vol = value(x, 'volume')
      set(change, delta({ change: pct }))
      change.className = pct == null ? '' : pct < 0 ? 'red' : 'green'
      const stamp = row.querySelector('time')
      set(stamp, age(x.mintCreated))
      stamp.title = x.mintCreated
        ? 'Created ' +
          new Date(x.mintCreated).toISOString().replace('T', ' ').slice(0, 19) +
          ' UTC'
        : 'Creation date unavailable'
      if (x.mintCreated) stamp.dateTime = new Date(x.mintCreated).toISOString()
      else stamp.removeAttribute('datetime')
      row.dataset.mintCreated = x.mintCreated ?? ''
      set(volume, money(vol))
      volume.dataset.label = 'Vol ' + periods[period]
      change.dataset.label = periods[period]
      const tx = x.txns?.[period]
      const ratio = row.querySelector('.ratio')
      const known =
        Number.isFinite(tx?.buys) &&
        Number.isFinite(tx?.sells) &&
        tx.buys + tx.sells > 0
      ratio.hidden = !known
      if (known) {
        const part = Math.round((100 * tx.buys) / (tx.buys + tx.sells))
        ratio.style.setProperty('--bought', part + '%')
        set(ratio.children[0], tx.buys.toLocaleString('en-US') + ' buys')
        set(ratio.children[2], tx.sells.toLocaleString('en-US') + ' sells')
        ratio.title = periods[period] + ' trade count · DEX snapshot'
      }
      if (
        x.last &&
        prev > 0 &&
        prev !== x.mc &&
        !document.hidden &&
        !document.documentElement.classList.contains('still')
      )
        cap.animate(
          [
            {
              color: prev < x.mc ? '#86ffd3' : '#ff9290',
              textShadow: '0 0 8px currentColor',
            },
            { color: 'inherit', textShadow: 'none' },
          ],
          { duration: 600 },
        )
      row.dataset.mc = x.mc ?? ''
      row.dataset.volume = vol ?? ''
      row.dataset.change = pct ?? ''
      row.dataset.last = x.last || 0
    }
    function draw() {
      rows.setAttribute('aria-busy', 'false')
      const term = input.value.trim()
      const list = data.filter(
        (x) =>
          (!venue || x.venue === venue) &&
          (!onlySaved || fav.ids.has(x.mint)) &&
          [x.name, x.symbol, x.mint]
            .join(' ')
            .toLowerCase()
            .includes(term.toLowerCase()),
      )
      list.sort(rank)
      const focused = document.activeElement
        ?.closest('.marketEntry')
        ?.querySelector('a.liveRow')?.dataset.pair
      const starFocused = document.activeElement?.classList.contains('star')
      rows.innerHTML =
        '<div class="liveRow liveHead"><span>Token · Age</span><span>Est. cap</span><span></span><span></span><span>Market</span></div>' +
        list
          .map(
            (x) =>
              `<article class="marketEntry"><a class="liveRow" data-pair="${x.pair}" href="#market/${x.mint}"><div class="assetCell">${icon(x)}<div class="coinLabel"><b title="${esc(x.name)}">${esc(x.name)}</b><small>$${esc(x.symbol)} · <time></time><span> · ${short(x.mint)}</span></small></div><div class="ratio" hidden><span></span><i></i><span></span></div></div><b data-label="Est. cap"></b><span></span><span></span><span>${x.venue} ↗</span></a><button class="star"></button></article>`,
          )
          .join('') +
        (!list.length && onlySaved && !term
          ? '<div class="empty">' +
            (fav.ids.size
              ? 'No saved tokens in this feed.'
              : 'Select ☆ on a token to save it on this device.') +
            '</div>'
          : !list.length && term
            ? valid(term)
              ? '<a class="actionLink" href="#market/' +
                term +
                '">Look up this address ↗</a>'
              : '<p>No matches. Try a full token address.</p>'
            : !list.length
              ? '<div class="empty">No tokens on this market yet.</div>'
              : '')
      if (onlySaved && !venue && !term) {
        const missing = [...fav.ids].filter(
          (mint) => !data.some((x) => x.mint === mint),
        )
        if (missing.length) rows.querySelector('.empty')?.remove()
        for (const mint of missing) {
          const card = document.createElement('article')
          card.className = 'marketEntry unlisted'
          card.innerHTML =
            '<a href="#market/' +
            mint +
            '">' +
            short(mint) +
            ' · Open market ↗</a><button class="star"></button>'
          const button = card.querySelector('button')
          star(button, { mint, symbol: short(mint) })
          button.onclick = () => {
            fav.toggle(mint)
            draw()
          }
          rows.append(card)
        }
      }
      controls()
      icons(rows)
      visible.clear()
      for (const row of rows.querySelectorAll('a.liveRow')) {
        visible.set(row.dataset.pair, row)
        const item = mapped.get(row.dataset.pair)
        const button = row.nextElementSibling
        star(button, item)
        button.onclick = () => {
          fav.toggle(item.mint)
          if (onlySaved) draw()
          else
            for (const other of visible.values()) {
              if (mapped.get(other.dataset.pair)?.mint === item.mint)
                star(other.nextElementSibling, item)
            }
        }
        paint(item)
      }
      if (focused) {
        const link = visible.get(focused)
        const target = starFocused
          ? link?.nextElementSibling || rows.querySelector('.star') || watch
          : link
        target?.focus({ preventScroll: true })
      }
    }
    function receive(x) {
      let redraw = false
      if (x.items && x.time >= latest) {
        latest = x.time
        const next = new Set(x.items.map((m) => m.pair))
        data = data.filter((m) => next.has(m.pair))
        for (const key of mapped.keys())
          if (!next.has(key)) {
            mapped.delete(key)
            redraw = true
          }
        for (const m of x.items) {
          const old = mapped.get(m.pair)
          if (!old) {
            mapped.set(m.pair, m)
            data.push(m)
            redraw = true
          } else if (x.updates) {
            if (
              old.name !== m.name ||
              old.symbol !== m.symbol ||
              old.logo !== m.logo
            )
              redraw = true
            Object.assign(old, m, { changes: null, volumes: null })
          } else if (
            !stream ||
            stream.readyState !== 1 ||
            (!x.updates && Date.now() - old.time > 45000)
          ) {
            Object.assign(old, m, { changes: null, volumes: null })
          }
        }
        status.textContent =
          'DEX Screener · ' +
          utc(x.time) +
          ' · Estimated USD values. Volume includes confirmed trades between snapshots. Token age from Jupiter. External Solana tokens.'
      }
      for (const m of x.updates || []) {
        const old = mapped.get(m.pair)
        if (!old) continue
        Object.assign(old, m)
        if (!redraw) paint(old)
      }
      if (x.items || x.updates?.length) trending(data)
      if (redraw || (x.items && !data.length)) draw()
      else if (x.items || x.updates?.length) {
        if (x.items && !x.updates) data.forEach(paint)
        if (sort !== 'mintCreated' || x.items) reorder()
      }
      if (x.count != null) {
        indicator.textContent =
          x.count === 0
            ? 'Snapshot'
            : x.count === x.total
              ? 'Live'
              : 'Live ' + x.count + '/' + x.total
        indicator.classList.toggle('active', !!x.count)
      }
    }
    async function refresh() {
      if (loading || !root.isConnected) return
      loading = true
      reload.setAttribute('aria-busy', 'true')
      status.textContent = 'Checking DEX Screener…'
      try {
        const x = await api('markets')
        if (closed) return
        receive(x)
        if (!stream) {
          stream = new EventSource('/api/market-stream')
          stream.onmessage = (e) => {
            if (!closed) receive(JSON.parse(e.data))
          }
          stream.onerror = () => {
            indicator.textContent = 'Reconnecting'
            indicator.classList.remove('active')
          }
        }
      } catch {
        if (!data.length && !closed) {
          rows.setAttribute('aria-busy', 'false')
          indicator.textContent = 'Offline'
          if (!onlySaved && !input.value.trim()) rows.replaceChildren()
        }
        status.textContent = data.length
          ? 'Refresh failed. Showing previous results.'
          : 'Market data unavailable. Retry or enter a token address.'
      } finally {
        reload.removeAttribute('aria-busy')
        loading = false
      }
    }
    input.oninput = draw
    input.onkeydown = (e) => {
      if (e.key === 'Enter' && valid(input.value.trim()))
        location.hash = 'market/' + input.value.trim()
    }
    venueChoice.onchange = () => {
      venue = venueChoice.value
      draw()
    }
    top.querySelector('button').onclick = refresh
    refresh()
    const timer = setInterval(() => {
      if (!root.isConnected) clearInterval(timer)
      else if (
        !document.hidden &&
        (!stream || stream.readyState !== 1 || Date.now() - latest > 50000)
      )
        refresh()
    }, 65000)
    dispose = () => {
      closed = true
      trending.close()
      clearInterval(timer)
      stream?.close()
    }
  }
  async function open(root, mint, venue = 'auto', currency = 'sol') {
    if (!valid(mint)) {
      root.textContent = 'Enter a valid Solana token address.'
      return
    }
    const suffix = '/' + venue + '/' + currency
    root.innerHTML = '<p>Finding this market on DEX Screener…</p>'
    let x
    try {
      x = await api('pair/' + mint + '/15' + suffix)
    } catch {
      if (root.isConnected)
        root.innerHTML =
          '<p>No matching market available. The token may still be migrating or the data source may be offline.</p><a href="https://dexscreener.com/solana/' +
          mint +
          '" referrerpolicy="no-referrer" target="_blank" rel="noopener">Check DEX Screener ↗</a>'
      return
    }
    if (!root.isConnected || x.mint !== mint || !valid(x.pair)) return
    const title = document.querySelector('.liveTitle h1')
    const external = !!title
    if (external) {
      const header = title.parentElement
      header.innerHTML =
        icon(x) +
        '<div><h1 title="' +
        esc(x.name) +
        '">' +
        esc(x.name) +
        '</h1><span>$' +
        esc(x.symbol) +
        ' · ' +
        x.venue +
        ' · SOL</span></div><button class="copyAsset" title="Copy token address">' +
        short(mint) +
        ' ⧉</button>'
      icons(header)
      header.querySelector('button').onclick = async (e) => {
        const btn = e.currentTarget
        try {
          await navigator.clipboard.writeText(mint)
          btn.textContent = 'Copied'
        } catch {
          const input = document.createElement('input')
          input.readOnly = true
          input.value = mint
          input.setAttribute('aria-label', 'Token address')
          input.className = 'manualCopy'
          btn.replaceWith(input)
          input.select()
          input.onblur = () => input.replaceWith(btn)
        }
      }
      const side = document.querySelector('.externalTrade')
      side.hidden = false
      ticket(side, x, { api, esc, account, short, kv })
    }
    const link = 'https://dexscreener.com/solana/' + x.pair
    root.innerHTML =
      '<div class="chartHead"><div class="headline"><small>Est. cap · USD</small><strong>' +
      money(x.mc) +
      '</strong><span></span></div><div class="chartName">Market cap · USD</div><div class="historyScale"><button data-view="bars">Candles</button><button data-view="dex">DEX Screener</button>' +
      (external
        ? '<button class="expandChart" aria-label="Expand chart" aria-pressed="false" title="Expand chart">⛶</button>'
        : '') +
      '</div></div><div class="dexview"></div><div class="chartFoot"><a target="_blank" rel="noopener" href="' +
      link +
      '">DEX Screener ↗</a><span class="quoteTime"></span></div>'
    const stage = root.querySelector('.dexview'),
      switches = root.querySelectorAll('[data-view]')
    let chart,
      stream,
      rows = [],
      latest = 0,
      stopped = false,
      frame
    const panel = document.querySelector('.belowMarket')
    const terminalDesk = external
      ? desk(root, x, { esc, money, delta, short, kv, utc })
      : null
    const headline = external
      ? document.querySelector('.marketReadout .headline')
      : root.querySelector('.headline')
    const live = document.createElement('span')
    live.className = 'tickerState'
    root.querySelector('.historyScale').before(live)
    let interval = Number(localStorage.getItem('budget:timeframe')) || 1
    if (![1, 5, 15, 60].includes(interval)) interval = 1
    function stats() {
      if (Date.now() - latest > 60000)
        headline.querySelector('strong').textContent = money(x.mc)
      headline.querySelector('span').textContent = delta(x) + ' · 24h'
      root.querySelector('.quoteTime').textContent = 'Snapshot · ' + utc(x.time)
      terminalDesk?.stats()
    }
    stats()
    function meta(m) {
      if (!panel) return
      terminalDesk?.permissions(m)
      panel.querySelector('.chainInfo').innerHTML =
        kv(
          'Token supply',
          (Number(m.supply) / 10 ** m.decimals).toLocaleString('en-US'),
        ) +
        kv('Decimals', m.decimals) +
        kv(
          'Token standard',
          m.tokenProgram.startsWith('Tokenz') ? 'Token-2022' : 'SPL',
        ) +
        kv(
          'Mint authority',
          m.mintAuthority === null ? 'Revoked' : m.mintAuthority || 'Unknown',
        ) +
        kv(
          'Freeze authority',
          m.freeze === null ? 'Revoked' : m.freeze || 'Unknown',
        ) +
        kv('Fee recipient', m.creator) +
        kv('Cashback', m.cashback ? 'Yes' : 'No') +
        kv('Mayhem', m.mayhem ? 'Yes' : 'No') +
        (m.split
          ? kv(
              'Fee changes',
              m.split.locked ? 'Admin revoked' : 'Admin enabled',
            ) + m.split.shares.map(([k, n]) => kv(n + '%', k)).join('')
          : '') +
        '<p class="fine">External market. No BUDGET payout rules verified here.</p>'
    }
    function paint() {
      if (!root.isConnected || stopped) return
      const last = rows.find((v) => v.cap && !v.history)
      if (last && last.t * 1000 >= latest) {
        latest = last.t * 1000
        headline.querySelector('strong').textContent = money(last.cap)
        root.querySelector('.quoteTime').textContent =
          'Last trade · ' +
          new Date(latest).toISOString().slice(11, 19) +
          ' UTC'
      }
      terminalDesk?.update(rows)
      chart?.update(rows)
    }
    function connect() {
      if (currency !== 'sol' || !root.isConnected || stopped) return
      live.textContent = 'Connecting to Solana…'
      stream = new EventSource('/api/tape/' + mint + '/' + x.pair)
      stream.onerror = () => {
        live.textContent = 'Stream delayed · reconnecting'
        live.classList.remove('active')
      }
      stream.onmessage = (e) => {
        if (!root.isConnected) {
          stream.close()
          return
        }
        const msg = JSON.parse(e.data)
        if (msg.state) {
          live.textContent = msg.state + ' · Solana'
          live.classList.toggle('active', msg.state === 'Live')
        }
        if (msg.market) meta(msg.market)
        if (msg.trades) {
          const keys = new Set(rows.map((v) => v.key))
          const added = []
          for (const v of msg.trades) {
            if (keys.has(v.key)) continue
            keys.add(v.key)
            added.push({ ...v, history: v.key.includes('history') })
          }
          if (!added.length) return
          rows = [...added, ...rows].sort((a, b) => b.t - a.t).slice(0, 600)
          cancelAnimationFrame(frame)
          frame = requestAnimationFrame(paint)
        }
      }
    }
    connect()
    const updates = setInterval(async () => {
      if (!root.isConnected || stopped) {
        cleanup()
        return
      }
      if (document.hidden) return
      try {
        const fresh = await api('pair/' + mint + '/15' + suffix)
        if (stopped || !root.isConnected) return
        if (fresh.pair !== x.pair) {
          if (external) location.reload()
          return
        }
        Object.assign(x, fresh)
        stats()
      } catch {
        root.querySelector('.quoteTime').textContent = 'Market summary delayed'
      }
    }, 60000)
    function cleanup() {
      stopped = true
      stream?.close()
      cancelAnimationFrame(frame)
      clearInterval(updates)
      chart?.close()
    }
    close()
    dispose = cleanup
    function embed() {
      chart?.close()
      chart = null
      stage.innerHTML =
        '<iframe title="DEX Screener chart" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" src="' +
        link +
        '?embed=1&theme=dark&chartTheme=dark&chartType=marketCap&trades=0&info=0&chartLeftToolbar=0&loadChartSettings=0&interval=15"></iframe><p class="fine">If the chart stays blank, switch to Candles or open DEX Screener.</p>'
    }
    function bars(period = interval) {
      chart?.close()
      interval = period
      localStorage.setItem('budget:timeframe', interval)
      chart = candles(stage, {
        api,
        mint,
        pair: x.pair,
        suffix,
        money,
        initial: rows,
        interval,
        choose: bars,
      })
    }
    function view(b) {
      switches.forEach((k) => k.setAttribute('aria-pressed', String(b === k)))
      localStorage.setItem('budget:chart', b.dataset.view)
      if (b.dataset.view === 'dex') embed()
      else bars()
    }
    switches.forEach((b) => (b.onclick = () => view(b)))
    view(switches[localStorage.getItem('budget:chart') === 'dex' ? 1 : 0])
  }
  return { table, open, close }
}
