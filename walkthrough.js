import { coin } from './coin.js'
import { purchaseWidget, setupPurchase, beacon } from './purchase.js'
import { previewFlow } from './fee-stream.js'
import { processorStack } from './circuit.js'

const colors = ['#7dfbd2', '#a9beff', '#ff8849']
const heading = (title) =>
  `<h2><span>${title}</span><svg viewBox="0 0 72 62" aria-hidden="true"><path d="M1 14C65 -6 87 18 18 54C81 17 62 -3 1 14" fill="#ff7934"/><path fill="#ff7934" d="M38 0Q40 13 53 14Q40 15 38 29Q36 15 23 14Q36 13 38 0"/></svg></h2>`
const options = (labels) =>
  labels
    .map(
      (name, i) =>
        `<button type="button" aria-pressed="${!i}">${name}</button>`,
    )
    .join('')

function piles() {
  return `<svg viewBox="0 0 504 228" class="chipStacks" aria-hidden="true">
 ${colors
   .map(
     (c, i) => `<g transform="translate(${84 + 168 * i} 184)" color="${c}">
 ${processorStack(c)}
 </g>`,
   )
   .join('')}</svg>`
}

// Each column models one independent launch decision. These examples never
// write to the user's draft or request a signature.
const locks = [
  [
    'Vesting',
    '30d vest',
    'The creator unlocks tokens gradually. Half are available on day 15 of a 30-day schedule.',
    [0, 50, 100],
  ],
  [
    'Lock',
    '30d lock',
    'All tokens from the creator’s purchase stay locked until day 30.',
    [0, 0, 100],
  ],
  [
    'Burn',
    'Burn 100%',
    'The creator’s entire purchase is burned at launch. Those tokens can never be sold.',
    [100, 100, 0],
  ],
]
const rules = [
  [
    'Milestones',
    '$50K goal',
    'Creator fees unlock at a verified $50K market cap with enough liquidity. A later dip won’t reverse it.',
    ['Below target', 'Target reached'],
    ['Locked', 'Unlocked'],
  ],
  [
    'Limit',
    '5 SOL cap',
    'The creator can earn up to 5 SOL in total. The rest follows the selected route.',
    ['4 SOL earned', '5 SOL earned'],
    ['1 SOL left', 'Cap reached'],
  ],
  [
    'Zero',
    'No fees',
    'The creator keeps nothing. Of each 1 SOL in fees, 0.95 SOL accrues for holders and BUDGET gets 0.05 SOL.',
    ['Holders', 'Buy & burn', 'Buy & lock'],
    ['0 SOL', '0 SOL', '0 SOL'],
  ],
  [
    'Sharing',
    'Fixed split',
    'The creator keeps a fixed share of each payout. BUDGET takes 5% before the split.',
    ['60 / 40', '50 / 50'],
    ['0.57 SOL', '0.475 SOL'],
  ],
]
function picker(className, label, items) {
  return `<div class="${className}" role="group" aria-label="${label}">${options(items.map((item) => item[0]))}</div>`
}
function choose(group, update) {
  const buttons = [...group.children]
  const select = (i) => {
    buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)))
    group.style.setProperty('--tab', i * 100 + '%')
    update(i)
  }
  buttons.forEach((b, i) => (b.onclick = () => select(i)))
  select(0)
}
function feeSignal(rule, step) {
  if (rule === 0) {
    const ink = step ? colors[0] : colors[2]
    const line =
      'M5 113Q25 111 43 98T80 92S110 75 139 84' +
      (step
        ? 'C168 92 177 59 201 59S226 31 250 39S281 48 304 24'
        : 'C166 94 184 78 201 85S226 99 250 94S282 80 304 82')
    const caption = step
      ? 'Target verified at $50K. Creator fees unlocked.'
      : 'Market cap $42K. Creator fees locked below $50K.'
    return `<svg class="milestoneChart" viewBox="0 0 320 136" role="img" aria-label="${caption}" fill="none">
      <defs><linearGradient id="capFade" x2="0" y2="1"><stop stop-color="${ink}" stop-opacity=".32"/><stop offset="1" stop-color="${ink}" stop-opacity=".01"/></linearGradient></defs>
      <path d="${line} V124H5Z" fill="url(#capFade)"/>
      <path d="M4 59H316" stroke="#ffb572" stroke-dasharray="4 4" stroke-width="1.2"/>
      <text x="4" y="48" fill="#fff2dc">$50K target</text>
      <path d="${line}" class="capLine" pathLength="34" stroke="${ink}" stroke-linecap="round" stroke-width="2.3"/>
      <g color="${ink}">${beacon(step ? 201 : 304, step ? 59 : 82, 0.68)}</g>
      <text x="${step ? 200 : 310}" y="${step ? 108 : 116}" text-anchor="${step ? 'middle' : 'end'}" fill="${ink}">${step ? 'Fees unlock here' : '$42K'}</text>
    </svg>`
  }
  if (rule === 1) {
    return `<svg viewBox="0 0 320 136" class="limitStacks" fill="none" aria-hidden="true">
      ${coin(67, 85, 0.51, step ? 5 : 4)}
      <g transform="translate(149 50)">
        <text class="limitTotal" fill="${colors[0]}" y="17">${step ? 5 : 4} / 5 SOL</text>
        <text fill="#fff1d8" y="44">${step ? 'Limit reached' : '1 SOL left'}</text>
      </g>
    </svg>`
  }
  if (rule === 2) {
    const recipient = rules[2][3][step]
    const lanes = [
      {
        color: [colors[0], colors[2], colors[1]][step],
        weight: 9500,
        y: 65 / 136,
      },
      { color: colors[2], weight: 500, y: 105 / 136 },
    ]
    return `<div class="shareStreams zeroFlow">${previewFlow(lanes)}
    <svg viewBox="0 0 320 136" fill="none" role="img" aria-label="Creator receives zero. ${recipient} gets 0.95 SOL. BUDGET gets 0.05 SOL.">
      ${coin(44, 61, 0.39)}
      ${['Creator', recipient, 'BUDGET']
        .map(
          (key, i) => `<g fill="${i ? '#fff1da' : '#899da6'}">
       <text x="151" y="${30 + i * 40}">${key}</text>
       <text x="318" text-anchor="end" y="${30 + i * 40}" fill="${i === 0 ? '#899da6' : i === 1 ? lanes[0].color : colors[2]}">${['0 SOL', '0.95 SOL', '0.05 SOL'][i]}</text></g>`,
        )
        .join('')}
    </svg></div>`
  }
  if (rule === 3) {
    const shares = step ? ['0.475', '0.475'] : ['0.57', '0.38']
    const payouts = shares
      .map((amount, j) => {
        const y = 40 + j * 62
        return `<g color="${colors[j]}">


        <text x="202" y="${y - 4}" fill="#fff1d8">${j ? 'Wallet 2' : 'Creator'}</text>
        <text x="202" y="${y + 16}" fill="currentColor">${amount} SOL</text>
      </g>`
      })
      .join('')
    return `<div class="shareStreams">${previewFlow(shares.map((v, i) => ({ color: colors[i], weight: Number(v) * 10000, y: (40 + i * 62) / 136 })))}
      <svg viewBox="0 0 320 136" fill="none" aria-hidden="true">${coin(44, 61, 0.39)}${payouts}</svg></div>`
  }
}
export function walkthrough(root) {
  root.querySelector('.archiveNote').insertAdjacentHTML(
    'beforebegin',
    `
 <section class="blueprint" aria-label="Example Pump.fun launch">
 <section class="accessBox">${heading('First purchase')}${purchaseWidget()}<a href="#docs/purchase">How first buys work →</a></section>
 <section class="lockBox">${heading('Creator tokens')}
 ${picker('modeExamples lockOptions', 'Dev buy example', locks)}
 <p class="lockNote"></p>
 ${piles()}
 <div class="readouts" aria-live="polite" aria-atomic="true">${['Launch', 'Day 15', 'Day 30'].map((label, i) => `<div style="color:${colors[i]}"><span>${label}</span><strong></strong></div>`).join('')}</div>
 <div class="entryResult"><span class="lockCaption">Available to claim</span><strong class="lockStatus"></strong></div>
 <a href="#create">Create a token →</a></section>
 <section class="ruleBox">${heading('Creator fees')}
 ${picker('modeExamples ruleOptions', 'Creator fee preset', rules)}
 <p class="ruleNote"></p>
 <div class="goalSignal"></div>
 <div class="turnOptions" role="group" aria-label="Fee condition example"></div>
 <div class="entryResult"><span class="payCaption">Creator fees</span><strong class="feeStatus" aria-live="polite"></strong></div>
 <a href="#rules">Compare all four fee rules →</a></section>
 </section>`,
  )
  const find = (sel) => root.querySelector(sel)
  setupPurchase(root)
  find('.tryLaunch').onclick = () => {
    find('.blueprint').scrollIntoView({
      block: 'start',
      behavior: document.documentElement.classList.contains('still')
        ? 'instant'
        : 'smooth',
    })
    find('.accessBox button[aria-pressed=true]').focus({ preventScroll: true })
  }
  choose(find('.lockOptions'), (i) => {
    const [, label, note, values] = locks[i]
    find('#lockLabel').textContent = label
    find('.lockNote').textContent = note
    find('.lockCaption').textContent = [
      'Full release',
      'Creator can claim',
      'Tokens destroyed',
    ][i]
    find('.lockBox').dataset.mode = ['vesting', 'locked', 'burning'][i]
    find('.lockStatus').textContent = ['Over 30 days', 'On day 30', '100%'][i]
    root.querySelectorAll('.readouts strong').forEach((out, j) => {
      const stack = find('.lockBox .chipStacks').children[j]
      out.previousElementSibling.textContent = (
        i === 2 ? ['Bought', 'Burned', 'Kept'] : ['Launch', 'Day 15', 'Day 30']
      )[j]
      const amount = values[j]
      stack.style.setProperty('--lift', amount * 1.3 + 'px')
      stack.classList.toggle('empty', !amount)
      out.textContent = amount + '%'
    })
  })
  choose(find('.ruleOptions'), (i) => {
    const [, label, note, states, results] = rules[i]
    find('#ruleLabel').textContent = label
    find('.payCaption').textContent = [
      'Creator fees',
      'Creator limit',
      'Creator receives',
      'Creator receives',
    ][i]
    find('.ruleNote').textContent = note
    const group = find('.turnOptions')
    group.innerHTML = options(states)
    choose(group, (j) => {
      if (i === 0) {
        find('.ruleNote').textContent = j
          ? 'The first verified reading at $50K unlocks creator fees. A later dip won’t lock them again. Payment happens at the next distribution.'
          : note
      }
      if (i === 2) {
        find('.ruleNote').textContent = [
          note,
          'The 0.95 SOL funds buybacks of this token. Purchased tokens are burned permanently, reducing the supply.',
          'The 0.95 SOL funds buybacks of this token. Purchased tokens stay in a permanent lock and still count toward supply.',
        ][j]
      }
      find('.goalSignal').innerHTML = feeSignal(i, j)
      find('.feeStatus').textContent = results[j]
    })
  })
}
