import { coin } from './coin.js'
const mint = '#76f7cd',
  orange = '#ff8745',
  blue = '#a4bbff'
const star = (x, y, c, r = 1) =>
  `<g transform="translate(${x} ${y}) scale(${r})"><path class="feeSpark" fill="${c}" style="filter:drop-shadow(0 0 5px ${c})" d="M0 -12 Q1 -1 12 0Q1 1 0 12 Q-1 1 -12 0Q-1 -1 0 -12"/><circle r="2.6" fill="#fff7ce"/></g>`
const scene = (body) =>
  '<svg viewBox="0 0 224 112" aria-hidden="true">' + body + '</svg>'
const disk = (x, y, s, n = 1, c = mint) => coin(x, y, s, n, c)
export function ruleExamples(platformBps) {
  const graphics = [
    scene(
      `<path d="M9 54H201" stroke="${orange}" stroke-dasharray="5 5" /><path d="M12 90C45 89 48 65 67 76S104 73 123 54S153 24 166 34S186 28 206 13" fill="none" stroke="${mint}" stroke-width="2.7" /><path d="M123 54Q150 23 166 34T206 13V54Z" fill="${mint}" opacity=".09"/><text x="10" y="40" font-family="var(--sans)" font-size="17" fill="#ffe6c4" font-weight="700" font-style="italic">$50K</text>` +
        star(123, 54, orange, 1.08),
    ),
    scene(
      disk(114, 77, 0.52, 4, orange) +
        `<path d="M29 24h33M166 24h31" stroke="${orange}" stroke-width="1.4" stroke-dasharray="4 3"/>` +
        star(166, 24, orange, 0.74),
    ),
    scene(
      `<path d="M70 56H113Q133 56 151 25L155 18M113 56H156M113 56Q133 56 151 87L155 94" stroke="${mint}" fill="none" stroke-width="1.5"/>` +
        disk(62, 52, 0.43) +
        [18, 56, 94].map((y) => star(158, y, mint, 0.81)).join(''),
    ),
    scene(disk(67, 75, 0.44, 4, mint) + disk(157, 75, 0.44, 3, blue)),
  ]

  const amount = (bps) =>
    (bps / 10000).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 5,
    })
  const remaining = 10000 - platformBps
  const net = amount(remaining)
  const modes = [
    [
      'Milestones',
      'Unlock your share at a verified $50K market cap with enough liquidity.',
      `0 → ${net} SOL`,
      '100% share · before and after target',
      0,
    ],
    [
      'Limit',
      'Stop earning at 5 SOL. You’ve already received 4.60 SOL.',
      `${amount(Math.min(4000, remaining))} SOL`,
      'Last payout before the cap',
      2,
    ],
    [
      'Zero',
      'Pay holders or use fees to buy back tokens and burn or lock them.',
      '0 SOL',
      `${net} SOL to holders or buybacks`,
      7,
    ],
    [
      'Sharing',
      'Keep 60% of net fees and route the remaining 40% to a second creator.',
      `${amount(remaining * 0.6)} SOL`,
      `Second creator gets ${amount(remaining * 0.4)} SOL`,
      8,
    ],
  ]
  return `<section class="launchSheet"><div class="lede"><h1 class="velocity">Fee rules</h1><p><b>Example payouts from 1 SOL in fees</b><br>BUDGET takes ${amount(platformBps)} SOL. Your rule applies to the remaining ${net} SOL.</p></div>${modes.map(([h, t, v, s, id], i) => `<a href="#create/${id}" class="rulerow">${graphics[i]}<div><h2 class="velocity">${h}</h2><p>${t}</p></div><div class="amt"><strong ${i === 2 ? 'style="color:#fff1d7"' : ''}>${v}</strong><small>${s}</small></div><div aria-hidden="true" class="go">↗</div></a>`).join('')}<a class="goLink" href="#docs/rules">How payouts work →</a></section>`
}
const logo = scene(
  `<g transform="rotate(-15 112 54)"><ellipse cx="112" cy="54" rx="104" ry="31" fill="none" stroke="#ff924b"/><ellipse cx="112" cy="54" rx="93" ry="27" fill="none" stroke="#ff924b" opacity=".22"/></g>` +
    disk(112, 49, 0.57, 1) +
    `<path d="M18 89Q54 101 122 83T211 34" fill="none" stroke="${orange}" stroke-width="1.5"/>` +
    star(185, 59, orange),
)

const checkInDate = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})
const tokenAmount = (n) =>
  (n / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 })
export function developerPage(
  data,
  address,
  items,
  { esc, logo: tokenLogo, money, sol, connected },
) {
  const short = (s) => (s.length > 18 ? s.slice(0, 8) + '…' + s.slice(-8) : s)
  const line = (label, value) =>
    `<div class="dataLine"><span>${label}</span><b>${esc(value)}</b></div>`
  const projects = data.projects
    .map((x) => {
      const item = items.find((p) => p.mint === x.mint)
      const time = x.beat ? new Date(x.beat * 1000) : null
      const stamp = time
        ? checkInDate.format(time) +
          ' · ' +
          time.toISOString().slice(11, 16) +
          ' UTC'
        : '—'
      const units = item?.symbol ? ' ' + item.symbol : ''
      return `<article class="launchRecord">
<a class="coinHead" href="#token/${esc(x.mint)}">
${item ? tokenLogo(item) : ''}
<div><b>${esc(x.name)}</b><small>${item?.symbol ? '$' + esc(item.symbol) + ' · ' : ''}${esc(x.route)}</small></div>
<span class="go" aria-hidden="true">↗</span></a>
<div class="profNumbers">
<div><small>Peak market cap</small><strong>${money(x.peak)}</strong></div>
<div><small>Creator fees paid</small><strong>${x.paid === null ? 'Direct shares' : sol(x.paid)}</strong></div>
</div>
${x.owner !== address ? line('Wallet', x.owner) : ''}
${x.limit ? line('Cap', sol(x.limit)) : ''}
${line('Locked at launch', tokenAmount(x.locked) + units)}
${line('Released', tokenAmount(x.released) + units)}
${x.work && x.work !== '—' ? line('Work acceptance', x.work) : ''}
${line('Last check-in', stamp)}
${line('Verification', x.role === 'Local record' ? 'Unverified on-chain' : x.role)}
${x.future ? line('Sponsor target', x.future) + line('Reimbursed', sol(x.spent || 0)) : ''}
</article>`
    })
    .join('')
  return `<section class="launchSheet">
<div class="lede"><div><h1 class="velocity">Developer history</h1>
<button type="button" class="profileName" title="${esc(address)}" aria-label="Copy profile address ${esc(address)}"><span class="fullKey">${esc(address)}</span><span class="compactKey">${esc(short(address))}</span>
<svg width="16" height="16" aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="${mint}"><rect x="6" y="5" width="8" height="10" rx="2"/><path d="M4 11H2V1H10V3"/></svg></button></div>
<div class="emblem">${logo}</div></div>
<div class="profGrid"><section><h2 class="velocity">Launches</h2>${projects || '<p class="emptyProfile">No verified launches.</p>'}</section>
<section class="linkWallet"><h2 class="velocity">Link a wallet</h2>
<p>Show that you control both wallets by signing the same public message with each one.</p>
${data.wallets
  .filter((k) => k !== address)
  .map((k) => line('Co-signed', k))
  .join('')}
${data.links.length ? '<details><summary>Signature evidence</summary><pre>' + esc(JSON.stringify(data.links, null, 2)) + '</pre></details>' : ''}
<label>Second wallet<input name="other" placeholder="Solana address" spellcheck="false" autocomplete="off"></label>
<button type="button" class="velocity cta" id="link"><span>${connected ? 'Sign wallet link' : 'Connect wallet'}</span><svg viewBox="0 0 30 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M0 8H28L21 1M28 8L21 15"/></svg></button>
<small class="asideNote" id="linkhint" role="status">Connect the profile wallet first. The signatures only prove control at the time of signing.</small>
</section></div></section>`
}
