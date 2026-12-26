export function mergeCandles(history, trades, period) {
  const step = Number(period) * 60
  const rows = new Map(history.map((v) => [v[0], v.slice()]))
  const newest = history.at(-1)?.[0] || 0
  for (const v of [...trades].reverse().sort((a, b) => a.t - b.t)) {
    if (!Number.isFinite(v.cap) || v.cap <= 0) continue
    const t = Math.floor(v.t / step) * step
    if (t < newest) continue
    const row = rows.get(t)
    if (row) {
      row[2] = Math.max(row[2], v.cap)
      row[3] = Math.min(row[3], v.cap)
      if (!v.history || t > newest) row[4] = v.cap
    } else rows.set(t, [t, v.cap, v.cap, v.cap, v.cap])
  }
  return [...rows.values()].sort((a, b) => a[0] - b[0]).slice(-96)
}
export function candles(
  stage,
  { api, mint, pair, suffix, money, initial, interval, choose },
) {
  let history = [],
    trades = initial.slice(),
    selected = null,
    loaded = false,
    rendered = [],
    timer,
    limit = 48,
    zoom = 48,
    offset = 0
  stage.innerHTML =
    '<div class="barControls"><div class="historyScale">' +
    [1, 5, 15, 60]
      .map(
        (n) =>
          '<button aria-pressed="' +
          (interval === n) +
          '" data-period="' +
          n +
          '">' +
          (n === 60 ? '1h' : n + 'm') +
          '</button>',
      )
      .join('') +
    '</div><div class="historyScale zoom"><button aria-label="Zoom out" data-zoom="out">−</button><button aria-label="Zoom in" data-zoom="in">+</button><button data-zoom="reset">Fit</button></div><span class="barTime"></span></div><div class="barLegend"></div><div class="chartBody"><div class="plot" tabindex="0" aria-label="Estimated USD market cap. Use arrow keys."><span class="waiting">Loading candles…</span><svg class="graph" preserveAspectRatio="none" viewBox="0 0 960 240" aria-hidden="true"></svg><output></output></div><div class="axis"></div></div><div class="barTicks"></div><p class="fine barNote"></p>'
  const $ = (s) => stage.querySelector(s)
  const plot = $('.plot'),
    svg = $('svg'),
    legend = $('.barLegend'),
    note = $('.barNote')
  const volume = document.createElement('div')
  volume.className = 'volumeGraph'
  volume.title = 'USD volume by candle · Historical snapshots only'
  volume.hidden = true
  $('.chartBody').after(volume)
  const lastMarker = document.createElement('span')
  lastMarker.className = 'lastMarker'
  lastMarker.hidden = true
  $('.chartBody').append(lastMarker)
  const stamp = (t) =>
    new Date(t * 1000).toISOString().slice(5, 16).replace('T', ' ')
  stage
    .querySelectorAll('[data-period]')
    .forEach((b) => (b.onclick = () => choose(+b.dataset.period)))
  let y = () => 0
  function point(i, track = true) {
    if (!rendered.length) return
    const index = Math.max(0, Math.min(i, rendered.length - 1))
    const [t, o, h, l, c, vol] = rendered[index]
    selected = track ? t : null
    legend.textContent =
      stamp(t) +
      ' UTC   O ' +
      money(o) +
      '   H ' +
      money(h) +
      '   L ' +
      money(l) +
      '   C ' +
      money(c) +
      (Number.isFinite(vol) ? '   Vol ' + money(vol) : '')
    plot.style.setProperty(
      '--x',
      ((zoom - rendered.length + index + 0.5) / zoom) * 100 + '%',
    )
    plot.style.setProperty('--y', y(c) / 2.4 + '%')
    plot.lastChild.textContent = money(c)
    plot.classList.toggle('tracking', track)
    volume.querySelector('.selected')?.classList.remove('selected')
    if (track) volume.children[index]?.classList.add('selected')
  }
  function paint() {
    if (!plot.isConnected) return
    const series = mergeCandles(history, trades, interval)
    zoom = Math.max(8, Math.min(limit, series.length))
    offset = Math.max(0, Math.min(offset, series.length - zoom))
    rendered = series.slice(
      Math.max(0, series.length - zoom - offset),
      series.length - offset,
    )
    svg.setAttribute('viewBox', '0 0 ' + zoom * 10 + ' 240')
    $('.waiting').hidden = !!rendered.length
    if (!rendered.length) {
      lastMarker.hidden = volume.hidden = true
      $('.waiting').textContent = loaded
        ? 'Waiting for trades…'
        : 'Loading candles…'
      return
    }
    const lo = Math.min(...rendered.map((v) => v[3])),
      hi = Math.max(...rendered.map((v) => v[2]))
    const range = hi - lo || hi * 0.02
    const top = hi === lo ? hi + range / 2 : hi
    y = (n) => 8 + (224 * (top - n)) / range
    $('.axis').innerHTML = [0, 0.25, 0.5, 0.75, 1]
      .map((n) => '<span>' + money(top - n * range) + '</span>')
      .join('')
    svg.innerHTML = rendered
      .map(([, o, h, l, c], i) => {
        const x = (zoom - rendered.length + i) * 10 + 5,
          color = c >= o ? '#59ebae' : '#ff766c'
        return (
          '<g fill="' +
          color +
          '"><path stroke="' +
          color +
          '" stroke-width="1.35" d="M' +
          x +
          ' ' +
          y(h) +
          ' V' +
          y(l) +
          '"/><rect x="' +
          (x - 3.35) +
          '" y="' +
          Math.min(y(o), y(c)) +
          '" width="6.7" height="' +
          Math.max(1, Math.abs(y(o) - y(c))) +
          '"/></g>'
        )
      })
      .join('')
    const last = rendered.at(-1)[4]
    lastMarker.hidden = false
    lastMarker.textContent = money(last)
    lastMarker.style.top = y(last) / 2.4 + '%'
    lastMarker.classList.toggle('down', last < rendered.at(-1)[1])
    const maxVol = Math.max(0, ...rendered.map((row) => row[5] || 0))
    volume.hidden = !maxVol
    if (maxVol) {
      volume.style.gridTemplateColumns = 'repeat(' + zoom + ',1fr)'
      volume.innerHTML = rendered
        .map(
          (row, i) =>
            '<i class="' +
            (row[4] >= row[1] ? 'up' : 'down') +
            '" style="grid-column:' +
            (zoom - rendered.length + i + 1) +
            ';height:' +
            (100 * (row[5] || 0)) / maxVol +
            '%" title="' +
            stamp(row[0]) +
            ' UTC · ' +
            money(row[5]) +
            '"></i>',
        )
        .join('')
    }
    svg.innerHTML +=
      '<path d="M0 ' +
      y(last) +
      ' H' +
      zoom * 10 +
      '" stroke="#d6fff0" stroke-opacity=".55" stroke-dasharray="4 6"/>'
    $('.barTicks').style.marginLeft =
      ((zoom - rendered.length) * plot.clientWidth) / zoom + 'px'
    $('.barTicks').innerHTML = (rendered.length < 3 ? [1] : [0, 0.5, 1])
      .map(
        (t) =>
          '<span>' +
          stamp(rendered[Math.floor(t * (rendered.length - 1))][0]).slice(
            interval === 60 ? 0 : 6,
          ) +
          '</span>',
      )
      .join('')
    const current = rendered.findIndex((v) => v[0] === selected)
    point(current >= 0 ? current : rendered.length - 1, current >= 0)
  }
  const move = (e) => {
    const r = plot.getBoundingClientRect()
    point(
      Math.floor(((e.clientX - r.left) / r.width) * zoom) -
        zoom +
        rendered.length,
    )
  }
  let drag
  plot.onpointerdown = (e) => {
    drag = { x: e.clientX, start: offset }
    plot.setPointerCapture(e.pointerId)
    move(e)
  }
  plot.onpointermove = (e) => {
    if (drag) {
      offset =
        drag.start +
        Math.round(((e.clientX - drag.x) * zoom) / plot.clientWidth)
      paint()
    }
    move(e)
  }
  plot.onpointerup = plot.onpointercancel = () => (drag = null)
  const scale = (how) => {
    limit =
      how === 'reset'
        ? 96
        : how === 'in'
          ? Math.max(8, Math.round(zoom / 2))
          : Math.min(96, zoom * 2)
    selected = null
    offset = 0
    paint()
  }
  stage
    .querySelectorAll('[data-zoom]')
    .forEach((b) => (b.onclick = () => scale(b.dataset.zoom)))
  plot.onwheel = (e) => {
    if (!e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      scale(e.deltaY < 0 ? 'in' : 'out')
    }
  }
  plot.onkeydown = (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
    e.preventDefault()
    point(
      (selected
        ? rendered.findIndex((v) => v[0] === selected)
        : rendered.length - 1) + (e.key === 'ArrowLeft' ? -1 : 1),
    )
  }
  plot.onpointerleave = plot.onblur = () => point(rendered.length - 1, false)
  function clock() {
    if (!plot.isConnected) {
      clearInterval(timer)
      return
    }
    const n = interval * 60 - (Math.floor(Date.now() / 1000) % (interval * 60))
    $('.barTime').textContent =
      'Next interval ' +
      Math.floor(n / 60) +
      ':' +
      String(n % 60).padStart(2, '0')
  }
  clock()
  timer = setInterval(clock, 1000)
  async function load() {
    if (!plot.isConnected) return
    try {
      const r = await api('chart/' + mint + '/' + interval + suffix)
      if (!plot.isConnected || pair !== r.pair) return
      history = r.bars
      note.textContent = r.stale
        ? 'Cached history · Recent candles use confirmed trades.'
        : 'GeckoTerminal history + confirmed trades · Volume from snapshots · Empty intervals skipped.'
    } catch {
      note.textContent =
        'History unavailable. Candles use observed trades only.'
    }
    loaded = true
    paint()
  }
  paint()
  load()
  const refresh = setInterval(() => {
    if (!document.hidden) load()
  }, 60000)
  return {
    update(data) {
      trades = data
      paint()
    },
    close() {
      clearInterval(timer)
      clearInterval(refresh)
    },
  }
}
