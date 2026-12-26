// Keep UTC wall times independent of the browser's locale and DST transitions.
const pad = (n) => String(n).padStart(2, '0')
const display = (date) => date.toISOString().slice(0, 16).replace('T', ' ')
function parse(value) {
  if (!/^[1-9]\d{3}-\d\d-\d\d \d\d:\d\d$/.test(value)) return null
  const d = new Date(value.replace(' ', 'T') + ':00Z')
  return Number.isFinite(+d) && display(d) === value && +d > 0 ? d : null
}

export function utcInput(input, raw) {
  const label = input.closest('label')
  input.type = 'text'
  input.placeholder = 'YYYY-MM-DD HH:mm'
  input.autocomplete = 'off'
  input.spellcheck = false
  input.required = true
  input.value = raw.value.replace('T', ' ')
  const wrap = document.createElement('div')
  wrap.className = 'utcField'
  label.before(wrap)
  wrap.append(label)
  const open = document.createElement('button')
  open.type = 'button'
  open.setAttribute(
    'aria-label',
    'Choose date and time for ' + label.firstChild.textContent,
  )
  open.setAttribute('aria-haspopup', 'dialog')
  open.innerHTML =
    '<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="4" width="16" height="14" rx="1"/><path d="M6 1v6m8-6v6M2 9h16m-13 4h3m3 0h3"/></svg>'
  wrap.append(open)
  input.oninput = () => {
    const value = input.value.trim().replace('T', ' ')
    const d = parse(value)
    input.setCustomValidity(
      d ? '' : 'Enter a valid UTC date and time in YYYY-MM-DD HH:mm format.',
    )
    raw.value = d ? value.replace(' ', 'T') : ''
  }
  open.onclick = () =>
    calendar(input, parse(input.value.trim().replace('T', ' ')) || new Date())
}

function calendar(input, selected) {
  const box = document.createElement('dialog')
  box.className = 'utcCalendar'
  box.setAttribute('aria-label', 'Choose date and time in UTC')
  const options = (n) =>
    Array.from({ length: n }, (_, i) => '<option>' + pad(i) + '</option>').join(
      '',
    )
  box.innerHTML =
    '<header><button aria-label="Previous month">‹</button><strong aria-live="polite"></strong><button aria-label="Next month">›</button></header><section></section><div class="utcTime">Time · UTC<select aria-label="Hour">' +
    options(24) +
    '</select> : <select aria-label="Minute">' +
    options(60) +
    '</select></div><footer><button>Cancel</button>' +
    '<button>Apply</button></footer>'
  const [h, m] = box.querySelectorAll('select')
  h.value = pad(selected.getUTCHours())
  m.value = pad(selected.getUTCMinutes())
  const month = new Date(selected)
  month.setUTCDate(1)
  const grid = box.querySelector('section')
  const fmt = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  function paint() {
    box.querySelector('strong').textContent = fmt.format(month)
    grid.innerHTML = 'Mo Tu We Th Fr Sa Su'
      .split(' ')
      .map((x) => '<span>' + x + '</span>')
      .join('')
    const day = new Date(month)
    while (day.getUTCMonth() === month.getUTCMonth()) {
      const date = display(day).slice(0, 10)
      const button = document.createElement('button')
      button.textContent = day.getUTCDate()
      button.setAttribute('aria-label', date)
      button.setAttribute(
        'aria-pressed',
        date === display(selected).slice(0, 10),
      )
      if (day.getUTCDate() === 1)
        button.style.gridColumnStart = ((day.getUTCDay() + 6) % 7) + 1
      button.onclick = () => {
        selected = new Date(date + 'T00:00Z')
        grid
          .querySelector('[aria-pressed=true]')
          ?.setAttribute('aria-pressed', 'false')
        button.setAttribute('aria-pressed', 'true')
        box.querySelector('footer button:last-child').disabled = false
      }
      grid.append(button)
      day.setUTCDate(day.getUTCDate() + 1)
    }
    box.querySelector('footer button:last-child').disabled =
      !grid.querySelector('[aria-pressed=true]')
  }
  box.querySelectorAll('header button').forEach(
    (b, i) =>
      (b.onclick = () => {
        const next = month.getUTCMonth() + (i ? 1 : -1)
        if (
          (month.getUTCFullYear() === 1970 && next < 0) ||
          (month.getUTCFullYear() === 9999 && next > 11)
        )
          return
        month.setUTCMonth(next)
        paint()
      }),
  )
  function set(value) {
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    box.close()
  }
  const buttons = box.querySelectorAll('footer button')
  buttons[0].onclick = () => box.close()
  buttons[buttons.length - 1].onclick = () =>
    set(display(selected).slice(0, 10) + ' ' + h.value + ':' + m.value)
  box.onclose = () => box.remove()
  paint()
  document.body.append(box)
  box.showModal()
}
