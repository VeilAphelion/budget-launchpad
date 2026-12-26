import { utcInput } from './utc-input.js'
// Simple controls keep canonical values in the form for the existing contract encoder.
export const access = [
  [
    'Public',
    'Anyone can buy on Pump.fun at launch.',
  ],
  [
    'Invite',
    'Invite people to buy together. Each wallet gets a share based on its SOL deposit.',
  ],
  [
    'Holders',
    'Holders lock BUDGET until 30 minutes after launch. The amount locked sets their purchase limit.',
  ],
]
export const policies = [
  [
    'Milestones',
    'All fees accumulate until the verified target. Then the program splits the balance. Set your share to 100% to receive all net fees.',
  ],
  [
    'Salary',
    'Earn up to a set amount each week. Extra fees go to a second wallet.',
  ],
  ['Limit', 'Stop at your lifetime cap. The excess stays in the treasury without withdrawal.'],
  [
    'Check-ins',
    'The creator signs a check-in before each deadline. Miss one and creator payouts stop permanently. No team vote is needed by default.',
  ],
  [
    'Task',
    'Set aside fees for a worker. The reviewer signs when the job is done. A missed deadline allows cancellation and return to the treasury.',
  ],
  [
    'Votes',
    'Choose the wallets that can approve a payout and how many must agree. For example, 2 of 3.',
  ],
  [
    'Custom',
    'Pick several limits or conditions. For example, start after seven days and pay up to 5 SOL per week, with a 50 SOL lifetime limit.',
  ],
  ['Zero', 'You receive no creator fees. Choose where they go.'],
  ['Sharing', 'Choose a fixed percentage of fees to keep.'],
  ['Standard', 'Legacy creator payout.'],
]
export const routes = [
  ['Wallet', 'Choose the Solana wallet that receives the other share.'],
  [
    'Buy & burn',
    'Use the remaining fees to buy this token and permanently destroy the purchased tokens.',
  ],
  [
    'Buy & lock',
    'Buy this token and keep it locked permanently. The tokens still exist but cannot be sold.',
  ],
  ['Holders', 'Distribute the remaining fees by token balance.'],
  ['Creator', 'Pay the connected creator wallet.'],
]
export function picker(
  key,
  title,
  choices,
  index,
  ids = choices.map((_, i) => i),
) {
  return (
    '<fieldset class="picker" data-pick="' +
    key +
    '"><legend>' +
    title +
    '</legend><div class="choices">' +
    ids
      .map(
        (i) =>
          '<button type="button" aria-pressed="' +
          (i === index) +
          '" data-choice="' +
          i +
          '">' +
          choices[i][0] +
          '</button>',
      )
      .join('') +
    '</div><p class="choiceHelp" aria-live="polite">' +
    choices[index][1] +
    '</p></fieldset>'
  )
}
export function connectPicker(f, key, choices, select) {
  const root = f.querySelector('[data-pick="' + key + '"]')
  const buttons = root.querySelectorAll('button')
  const refresh = () => {
    const i = select.selectedIndex
    buttons.forEach((button, j) =>
      button.setAttribute('aria-pressed', String(i === j)),
    )
    root.querySelector('p').textContent = choices[+buttons[i].dataset.choice][1]
  }
  buttons.forEach(
    (button, i) =>
      (button.onclick = () => {
        if (i === select.selectedIndex) return
        select.selectedIndex = i
        select.dispatchEvent(new Event('change', { bubbles: true }))
        select.dispatchEvent(new Event('input', { bubbles: true }))
      }),
  )
  select.addEventListener('change', refresh)
  refresh()
}
const units = {
  devBps: ['Your share', '%', 100],
  firstBps: ['Creator share at the first goal', '%', 100],
  slip: ['Maximum price change for a buyback', '%', 100],
  maxTax: ['Maximum first-block tax', '%', 100],
  period: ['Repeat every', 'days', 86400],
  timeout: ['Check in every', 'days', 86400],
  deadline: ['Allow cancellation after', 'days', 86400],
  sustain: ['Stay above the target for', 'minutes', 60],
  age: ['Wait before paying the creator', 'days', 86400],
  lock: ['Delay token delivery', 'minutes', 60],
  hold: ['Hold eligibility tokens after launch for', 'minutes', 60],
  duration: ['Lock period', 'days', 86400],
  expiry: ['Time to reach the goals', 'days', 86400],
  window: ['Hold the market cap for', 'minutes', 60],
  takeover: ['Check in every', 'days', 86400],
}
export function humanUnits(root) {
  for (const el of root.querySelectorAll('input[name]')) {
    const name = el.name,
      unit = units[name]
    const date = ['opening', 'deadlineLaunch'].includes(name)
    if (el.type === 'hidden' || (!unit && !date)) continue
    const raw = document.createElement('input')
    raw.type = 'hidden'
    raw.name = name
    raw.value = el.value
    el.removeAttribute('name')
    el.dataset.unit = name
    el.after(raw)
    if (date) {
      utcInput(el, raw)
      continue
    }
    const [title, suffix, factor] = unit
    el.parentNode.firstChild.textContent = title + ' (' + suffix + ')'
    el.type = 'number'
    el.min = '0'
    el.step = factor === 100 ? '0.01' : 'any'
    if (factor === 100) el.max = name === 'slip' ? '10' : '100'
    el.value = String(Number(raw.value) / factor)
    el.required = true
    el.oninput = () => {
      const value = el.valueAsNumber * factor
      const scaled = Math.round(value)
      const ok =
        Number.isSafeInteger(scaled) &&
        Math.abs(scaled - value) < 0.000001 &&
        scaled >= 0 &&
        (factor !== 100 || scaled <= Number(el.max) * 100)
      el.setCustomValidity(
        ok
          ? ''
          : factor === 100
            ? 'Use 0 to ' + el.max + '% with up to two decimal places.'
            : 'Choose a time that equals a whole number of seconds.',
      )
      raw.value = ok ? String(scaled) : ''
    }
  }
}
export function example(f, platform, i) {
  const get = (k) => Number(f.elements[k]?.value || 0)
  const dev = i === 7 ? 0 : get('devBps')
  const buy = !f.elements.buyback.disabled && !!get('buyback')
  const base = ((1 - platform / 10000) * dev) / 10000
  const salary = get('salary'),
    cap = get('cap')
  const rate = Math.min(
    base,
    salary || Infinity,
    cap || Infinity,
    buy && i === 2 ? (1 - platform / 10000) * 0.7 : Infinity,
  )
  const fmt = (n) => Number(n.toFixed(6)) + ' SOL'
  const retained = i === 2 ? Math.max(0, Math.min(base, buy ? (1 - platform / 10000) * 0.7 : Infinity) - rate) : 0
  const left = 1 - platform / 10000 - rate - retained
  const note =
    i === 0 ? 'All fees stay in the treasury until the target. This example shows the split after it unlocks.' :
    i === 2 ? 'Creator earnings above the cap stay in the treasury. Later net fees stay there too.' :
    !f.elements.holderFees.disabled
      ? 'The holder reserve receives the remainder after the platform fee and any creator payout.'
      : salary
        ? 'At the start of a pay period, available fees go to the creator up to the limit. Any excess follows the overflow rule.'
        : buy && i !== 2
          ? 'The buyback reserve waits for a verified price.'
          : i === 8 && dev > 0
            ? 'Your share and the other wallet’s share are fixed at launch.'
            : buy
              ? 'The creator share is a ceiling. Actual buybacks depend on the market cap and available quotes.'
              : 'This shows the maximum creator share. Limits and other rules can reduce it.'
  if (!Number.isFinite(rate) || rate < 0 || left < -0.0000001) return ''
  return (
    '<div class="example"><strong>Example with 1 SOL in creator fees</strong><div class="splitBar" aria-hidden="true"><i style="width:' +
    platform / 100 +
    '%"></i><i style="width:' +
    rate * 100 +
    '%"></i></div><div><span>Platform</span>' +
    fmt(platform / 10000) +
    '</div><div><span>Creator' +
    (i >= 7 ? '' : ' · up to') +
    '</span>' +
    fmt(rate) +
    '</div>' +
    (left > 0.0000001 ? '<div><span>' + (buy
      ? 'Buyback reserve'
      : !f.elements.holderFees.disabled
        ? 'Token holders'
         : 'Recipient wallet') +
    (i >= 7 ? '' : ' · at least') +
    '</span>' +
    fmt(left) + '</div>' : '') +
    (retained ? '<div><span>Retained</span>' + fmt(retained) + '</div>' : '') +
    '<p>' +
    note +
    ' No fees means no payouts.</p></div>'
  )
}

// Only for display. Keep the raw terms and the export unchanged for verification.
const percentageLabels = {
  devBps: 'Creator share',
  platformBps: 'Platform share',
  firstBps: 'First goal share',
  futureBps: 'Future launch share',
  shareBps: 'Share',
  slip: 'Buyback price tolerance',
  tax: 'First block tax',
  maxTax: 'Maximum first block tax',
}
export function readable(x, key = '') {
  if (Array.isArray(x))
    return x.map((row) =>
      ['requested', 'observed', 'shares'].includes(key) && Array.isArray(row)
        ? [row[0], row[1] / 100 + '%']
        : readable(row),
    )
  if (!x || typeof x !== 'object') return x
  return Object.fromEntries(
    Object.entries(x).map(([name, val]) =>
      Object.hasOwn(percentageLabels, name)
        ? [
            percentageLabels[name],
            val == null || val === '' ? '—' : Number(val) / 100 + '%',
          ]
        : [name, readable(val, name)],
    ),
  )
}
export function fourValues(f, key, labels, scale = 1) {
  const raw = f.elements[key],
    box = document.createElement('div')
  box.className = 'steps4'
  box.id = key + 'Group'
  raw.type = 'hidden'
  raw.parentElement.hidden = true
  raw.parentElement.after(box)
  const parts = raw.value.split(',')
  parts.forEach((value, index) => {
    const label = document.createElement('label'),
      entry = document.createElement('input')
    label.textContent = labels[index]
    entry.type = 'number'
    entry.min = '1'
    entry.step = '1'
    entry.required = true
    entry.value = String(+value / scale)
    entry.oninput = () => {
      parts[index] = String(entry.valueAsNumber * scale)
      raw.value = parts.join(',')
      for (const [n, node] of [...box.querySelectorAll('input')].entries())
        node.setCustomValidity(
          n && +parts[n] <= +parts[n - 1]
            ? 'Enter a larger value than the previous one.'
            : '',
        )
    }
    label.append(entry)
    box.append(label)
  })
}
