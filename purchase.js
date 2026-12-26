import { coin } from './coin.js'
import { previewFlow } from './fee-stream.js'
import { chipLibrary, die, processorStack } from './circuit.js'
import { presets } from './tiers.mjs'

const modes = ['Holders', 'Invite', 'Public']
const compact = new Intl.NumberFormat('en-US', { notation: 'compact' })

// Payment paths are kept in a common coordinate system at all widths.
export function beacon(x, y, scale = 1) {
  return `<g transform="translate(${x} ${y}) scale(${scale})" fill="currentColor"><circle r="14" opacity=".055"/><circle r="8" opacity=".13"/><path d="M0-18 Q1-1 18 0 Q1 1 0 18 Q-1 1-18 0 Q-1-1 0-18"/><circle r="2.4" fill="#fff6da"/></g>`
}
const scene = (inner) =>
  `<svg class="flowScene" viewBox="0 0 320 136" fill="none" stroke-linecap="round" aria-hidden="true">${inner}</svg>`
function openMarket() {
  const lanes = [0.2, 0.5, 0.8].map((y) => ({
    y,
    color: '#77fcd2',
    weight: 3333,
  }))
  return `<div class="openMarket entryExample">
     <div class="openTrading">${previewFlow(lanes)}${scene(coin(48, 61, 0.44) + '<text x="244" y="73" text-anchor="middle" fill="#73ffce">Public trading</text>')}</div>
     <div class="entryResult"><strong>Open to all</strong><span>Pump.fun</span></div>
    </div>`
}

function invitePool() {
  return `<div class="entryExample">
    <div class="joinFlow"></div>
    <div class="poolSizer"><div class="poolCount"><button type="button" data-step="-1" aria-label="Remove one wallet">−</button>
      <b></b><button type="button" data-step="1" aria-label="Add one wallet">+</button></div>
      <span>wallets × 0.2 SOL</span>
    </div>
    <div class="entryResult">One shared buy<strong aria-live="polite"></strong></div>
  </div>`
}
function deposits(count) {
  const lanes = Array.from({ length: count }, (_, i) => ({
    y: 0.1 + (0.8 * i) / (count - 1),
    weight: 10000 / count,
    color: i % 2 ? '#76efcf' : '#9fbaff',
    incoming: true,
  }))
  return `<div class="pooledStreams">
      ${previewFlow(lanes)}
      ${scene(die(224, 68, 0.65, '#afc4ff'))}
    </div>`
}
function holderLimits() {
  return `<div class="entryExample">
    ${`<svg viewBox="0 0 320 136" class="chipStacks tierStacks" aria-hidden="true">${presets.map(([, limit], i) => `<g class="levelPath" color="#a6befe"><g transform="translate(${40 + i * 80} 87) scale(.46)">${processorStack('currentColor')}</g><text x="${40 + i * 80}" y="129" text-anchor="middle" fill="currentColor">${limit} SOL</text></g>`).join('')}</svg>`}
    <div class="entryTiers" role="group" aria-label="Example BUDGET lock">
      ${presets.map(([tokens], i) => `<button type="button" data-level="${i}" aria-label="Lock ${tokens.toLocaleString('en-US')} BUDGET in the example">${compact.format(tokens)}</button>`).join('')}
    </div>
    <div class="entryResult">Your buy limit<strong aria-live="polite"></strong></div>
  </div>`
}

export function purchaseWidget() {
  return `${chipLibrary()}<div class="purchaseDemo">
    <div class="modeExamples" role="group" aria-label="Preview a launch type">${modes.map((name, i) => `<button type="button" aria-pressed="${!i}">${name}</button>`).join('')}</div>
    <div class="entryStage"></div><p id="modeNote" aria-live="polite"></p>
  </div>`
}

export function setupPurchase(root) {
  const demo = root.querySelector('.purchaseDemo')
  const launchLabel = root.querySelector('#launchLabel')
  const buttons = [...demo.querySelectorAll('.modeExamples button')]
  const stage = demo.querySelector('.entryStage')
  let wallets = 5,
    tier = 1
  function updatePool() {
    stage.querySelector('.poolCount b').textContent = wallets
    if (launchLabel) launchLabel.textContent = wallets + ' wallets'
    demo.querySelector('#modeNote').textContent =
      'Only invited wallets can pool SOL. With ' +
      wallets +
      ' equal deposits, each wallet gets 1/' +
      wallets +
      ' of the tokens bought. Trading then opens to everyone.'
    stage.querySelectorAll('[data-step]').forEach((b) => {
      const next = wallets + Number(b.dataset.step)
      b.disabled = next < 2 || next > 10
    })
    stage.querySelector('.joinFlow').innerHTML = deposits(wallets)
    stage.querySelector('.entryResult strong').textContent =
      (wallets * 2) / 10 + ' SOL'
  }
  function updateTier() {
    const [locked, limit] = presets[tier]
    if (launchLabel) {
      root.querySelector('#buyCaption').textContent =
        compact.format(locked) + ' locked'
      launchLabel.textContent = 'Up to ' + limit + ' SOL'
    }
    demo.querySelector('#modeNote').textContent =
      'Lock ' +
      compact.format(locked) +
      ' $BUDGET to buy up to ' +
      limit +
      ' SOL in this pool. Your $BUDGET unlocks 30 minutes after launch.'
    stage.querySelectorAll('.levelPath').forEach((g, i) => {
      g.classList.toggle('awake', i === tier)
      g.style.setProperty(
        '--lift',
        (i === tier ? 1 : 0.58) * (26 + 32 * i) + 'px',
      )
    })
    stage
      .querySelectorAll('[data-level]')
      .forEach((b, i) => b.setAttribute('aria-pressed', String(i === tier)))
    stage.querySelector('.entryResult strong').textContent =
      presets[tier][1] + ' SOL'
  }
  function select(mode) {
    buttons.forEach((b, i) =>
      b.setAttribute('aria-pressed', String(i === mode)),
    )
    stage.innerHTML = [holderLimits, invitePool, openMarket][mode]()
    if (launchLabel) {
      root.querySelector('#buyCaption').textContent = modes[mode]
    }
    demo
      .querySelector('.modeExamples')
      .style.setProperty('--tab', mode * 100 + '%')
    if (mode === 0) updateTier()
    if (mode === 1) updatePool()
    if (mode === 2) {
      if (launchLabel) launchLabel.textContent = 'Open to all'
      demo.querySelector('#modeNote').textContent =
        'Anyone can buy on Pump.fun when trading opens. No advance deposit.'
    }
  }
  stage.onclick = (event) => {
    const b = event.target.closest('button')
    if (!b || b.disabled) return
    if (b.hasAttribute('data-step')) {
      wallets += Number(b.dataset.step)
      updatePool()
    } else if (b.hasAttribute('data-level')) {
      tier = Number(b.dataset.level)
      updateTier()
    }
  }
  buttons.forEach((b, i) => (b.onclick = () => select(i)))
  select(0)
}
