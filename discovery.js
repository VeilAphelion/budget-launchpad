import { symbolFor, highlight } from './signal.js'
// Market view preferences live in this browser and do not affect signed data.
function saved(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem('budget:' + key)) ?? fallback
  } catch {
    return fallback
  }
}
function save(key, value) {
  try {
    localStorage.setItem('budget:' + key, JSON.stringify(value))
  } catch {
    /* session only */
  }
}
const tiles = (list) =>
  '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5">' +
  Array.from({ length: list ? 3 : 4 }, (_, i) => {
    const d = list ? 'M1 2h2m2 0h12' : 'M1 1h6v6H1z'
    return (
      '<g transform="translate(' +
      (list ? 0 : (i % 2) * 9) +
      ' ' +
      (list ? i * 7 : Math.floor(i / 2) * 9) +
      ')"><path style="--i:' +
      i +
      '" d="' +
      d +
      '"/></g>'
    )
  }).join('') +
  '</svg>'
const grid = tiles(false),
  list = tiles(true)
export function viewControl(host, container) {
  host.insertAdjacentHTML(
    'beforeend',
    '<div class="viewMode" role="group" aria-label="Token layout"><button data-layout="grid" aria-label="Cards" title="Cards">' +
      grid +
      '</button><button data-layout="list" aria-label="Table" title="Table">' +
      list +
      '</button></div>',
  )
  const buttons = host.querySelectorAll('[data-layout]')
  function show(layout) {
    container.dataset.layout = layout
    for (const b of buttons)
      b.setAttribute('aria-pressed', String(b.dataset.layout === layout))
  }
  for (const b of buttons)
    b.onclick = () => {
      show(b.dataset.layout)
      save('layout', b.dataset.layout)
    }
  show(saved('layout', 'grid') === 'list' ? 'list' : 'grid')
}
export function favorites() {
  const values = saved('favorites', [])
  const ids = new Set(
    Array.isArray(values)
      ? values.filter(
          (k) =>
            typeof k === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(k),
        )
      : [],
  )
  return {
    ids,
    toggle(mint) {
      if (ids.has(mint)) ids.delete(mint)
      else ids.add(mint)
      save('favorites', [...ids])
    },
  }
}
export function leaders(host, { icon, esc, money, delta }) {
  host.innerHTML =
    '<div class="leaderTitle"><strong><i aria-hidden="true">↗</i> Trending</strong><small>1h volume · USD</small></div><div class="leaderStrip"></div><div class="slideTools"><button aria-label="Previous tokens">‹</button><button aria-label="Next tokens">›</button></div>'
  host.querySelector('strong i').innerHTML = symbolFor('trend')
  host
    .querySelectorAll('.slideTools button')
    .forEach((b, i) => (b.innerHTML = symbolFor(i ? 'next' : 'prev')))
  const strip = host.querySelector('.leaderStrip')
  let recent = [],
    page = 0,
    batch = 1
  const resize = new ResizeObserver(([entry]) => {
    const size = Math.min(
      4,
      Math.max(1, Math.floor(entry.contentRect.width / 193)),
    )
    if (size === batch) return
    batch = size
    page -= page % batch
    render()
  })
  resize.observe(strip)
  const controls = host.querySelectorAll('button')
  const buttons = () => {
    controls[0].disabled = page === 0
    controls[1].disabled = page + batch >= recent.length
  }
  function render() {
    buttons()
    const visible = recent.slice(page, page + batch)
    strip.style.setProperty('--count', batch)
    const html = visible.map(
      (x, i) =>
        '<a class="leader" href="#market/' +
        x.mint +
        '"><span class="rank">' +
        (page + i + 1) +
        '</span>' +
        icon(x) +
        '<div><b>$' +
        esc(x.symbol) +
        '</b><small data-metric></small><span data-change></span></div></a>',
    )
    const links = [...strip.children]
    if (
      visible.length !== links.length ||
      visible.some(
        (x, i) =>
          links[i]?.dataset.pair !== x.pair ||
          links[i].dataset.art !== (x.logo || '') ||
          links[i].dataset.symbol !== x.symbol,
      )
    ) {
      const focused = links.indexOf(document.activeElement)
      strip.innerHTML = html.join('')
      visible.forEach((x, i) => {
        const a = strip.children[i]
        highlight(a)
        a.dataset.pair = x.pair
        a.dataset.art = x.logo || ''
        a.dataset.symbol = x.symbol
        a.title = x.name + ' · ' + x.mint
        const img = a.querySelector('img')
        if (img) img.onerror = () => img.remove()
      })
      if (focused >= 0) strip.children[focused]?.focus({ preventScroll: true })
    }
    visible.forEach((x, i) => {
      const a = strip.children[i]
      const vol = a.querySelector('[data-metric]'),
        change = a.querySelector('[data-change]')
      const amount = money(x.volumes?.h1 ?? x.txns?.h1?.volume)
      const pct = x.changes?.h1 ?? x.txns?.h1?.change
      const diff = delta({ change: pct })
      if (vol.textContent !== amount) vol.textContent = amount
      if (change.textContent !== diff) change.textContent = diff
      change.className = pct < 0 ? 'loss' : ''
    })
  }
  controls[0].onclick = () => {
    page = Math.max(0, page - batch)
    render()
  }
  controls[1].onclick = () => {
    if (page + batch < recent.length) page += batch
    render()
  }
  const update = (data) => {
    const hour = (x) => x.volumes?.h1 ?? x.txns?.h1?.volume
    recent = data.filter((x) => hour(x) > 0).sort((a, b) => hour(b) - hour(a))
    if (page >= recent.length) page = 0
    host.hidden = !recent.length
    render()
  }
  update.close = () => resize.disconnect()
  return update
}
