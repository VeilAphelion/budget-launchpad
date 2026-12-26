// Alternate homepages are only mounted at #home/02 and #home/03.
const arrow =
  '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M2 10h15m-6-6 6 6-6 6"/></svg>'
const history =
  'Solana’s original Budget Program held payments until a date or a signature triggered release. It was removed in 2021. Our independent program applies that idea to creator fees.'

function modes() {
  const symbols = [
    [
      'Public',
      'M2 12h20M12 2C5 9 5 15 12 22M12 2C19 9 19 15 12 22M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0',
    ],
    ['Invite', 'M2 5h20v14H2zM2 5l10 9L22 5'],
    ['Holders', 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5'],
    [
      'Sharing',
      'M2 12h5c6 0 5-7 10-7h5M7 12c6 0 5 7 10 7h5M18 1l4 4-4 4m0 6 4 4-4 4',
    ],
    ['Milestones', 'M2 20h6v-6h6V8h6V2'],
    ['Limit', 'M2 5h20M7 10h10m-8 5h6m-3-5v12'],
    ['Zero', 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M5 19 19 5'],
  ]
  return symbols
    .map(
      ([label, path], i) =>
        `<a href="#docs/${i < 3 ? 'purchase' : 'rules'}"><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="${path}"/></svg>${label}</a>`,
    )
    .join('')
}

function stone() {
  return `<section class="stoneHero">
    <img class="colonnade" src="/colonnade.png" fetchpriority="high" alt="">
    <div class="stoneCopy">
      <h1>Launch your token<br><em>on your terms</em></h1>
      <p>Set who gets paid from creator fees on Pump.fun.</p>
      <div><a class="stoneLaunch" href="#create">Create token ${arrow}</a>
      <button type="button" class="stoneMore">How it works ${arrow}</button></div>
    </div>
  </section>
  <section class="stoneIndex" aria-label="Launch options">
    <dl><div><dt>Launch types</dt><dd>3</dd></div><div><dt>Fee rules</dt><dd>4</dd></div><div><dt>Vault per token</dt><dd>1</dd></div></dl>
    <div class="stoneModes"><div>Launch options<a href="#docs">Read the docs ${arrow}</a></div><nav aria-label="Launch guides">${modes()}</nav></div>
  </section>`
}

function ribbon() {
  return `<div class="silk" aria-hidden="true"><div class="spectrum"></div>
    <svg viewBox="0 0 1440 830" preserveAspectRatio="none" fill="none">
      <defs>
        <path id="strand" d="M-100 863C80 858 153 730 310 709S375 456 565 601S735 650 783 473S1030 663 1106 419S1241 411 1378 285Q1450 222 1540 280"/>
        <linearGradient id="prism" x1="0" x2="1" y1="0" y2="0">
          <stop stop-color="#8660d8"/><stop offset=".2" stop-color="#130f22"/><stop offset=".35" stop-color="#a484c4"/><stop offset=".42" stop-color="#6914a9"/><stop offset=".49" stop-color="#0a121b"/><stop offset=".54" stop-color="#6786c7"/><stop offset=".63" stop-color="#9220ca"/><stop offset=".72" stop-color="#1c1936"/><stop offset=".76" stop-color="#559fe4"/><stop offset=".85" stop-color="#50138d"/><stop offset=".93" stop-color="#84c5fb"/><stop offset="1" stop-color="#19013c"/>
        </linearGradient>
      </defs>
      <use href="#strand" stroke="url(#prism)" stroke-width="26" opacity=".19"/>
      <use href="#strand" stroke="#080711" stroke-width="19"/>
      ${Array.from({ length: 10 }, (_, i) => `<use href="#strand" transform="translate(${i * 0.55 - 1} ${i * 1.37 - 4})" stroke="url(#prism)" stroke-width="1.65" opacity="${0.17 + i * 0.07}"/>`).join('')}
      <use href="#strand" transform="translate(-4 -9)" stroke="url(#prism)" stroke-width="1.4"/>
      <use href="#strand" class="glint" transform="translate(-4 -9)" stroke="#dbd5ff" stroke-width="2" stroke-dasharray="2 42 23 410 6 210"/>
      <use href="#strand" class="glint slow" transform="translate(3 9)" stroke="#8ce2ff" stroke-width="1" stroke-dasharray="160 260 50 380"/>
    </svg></div>`
}

function night() {
  return `<section class="nightHero">
    ${ribbon()}
    <div class="nightCopy">
      <h1>Launch on Solana<br><span>with programmable fees.</span></h1>
      <p>Choose who joins your first buy on Pump.fun. Set how creator fees are shared, capped or released as your token grows.</p>
      <a href="#create">Create token <i>${arrow}</i></a>
    </div>
    <a href="#docs/origin" class="nightStory">
      <div class="storyArt" aria-hidden="true"><svg viewBox="0 0 38 38"><use href="#mark"/></svg></div>
      <div><strong>Why BUDGET?</strong><p>Solana retired its Budget Program in 2021. We took its idea of conditional payments and applied it to creator fees.</p><span>Read the story ${arrow}</span></div>
    </a>
    <a href="#faq" class="nightFaq">FAQ ${arrow}</a>
  </section>`
}

function guide(light) {
  return `<section class="editionGuide" tabindex="-1">
    <h2>How BUDGET works</h2>
    <div class="editionSteps">
      <a href="#docs/purchase"><h3>First purchase ${arrow}</h3><p>Launch publicly, invite wallets to buy together or reserve the first buy for BUDGET holders. After launch, anyone can trade on Pump.fun.</p></a>
      <a href="#docs/overview"><h3>Token vault ${arrow}</h3><p>Each token has its own Solana vault. It receives creator fees on Pump.fun and keeps collecting them after the move to PumpSwap.</p></a>
      <a href="#docs/rules"><h3>Payout rules ${arrow}</h3><p>Share creator fees, cap your earnings, tie payouts to milestones or take nothing. The program checks your rule before each payout.</p></a>
    </div>
    ${light ? `<aside><h3>The original Budget Program</h3><p>${history}</p><a href="#docs/origin">Read the story ${arrow}</a></aside>` : ''}
    <div class="editionLinks"><a href="#index">Explore tokens ${arrow}</a><a href="#home/${light ? '03' : '02'}">View ${light ? '03 · Dark' : '02 · Light'} ${arrow}</a></div>
  </section>`
}

export function editionHome(app, key) {
  if (!document.querySelector('link[href="/editions.css"]')) {
    const sheet = document.createElement('link')
    sheet.rel = 'stylesheet'
    sheet.href = '/editions.css'
    document.head.append(sheet)
  }
  const light = key === '02'
  const brand = document.querySelector('#nav .brand')
  brand.href = '#home/' + key
  brand.querySelector('strong').textContent = 'BUDGET'
  app.innerHTML = (light ? stone() : night()) + guide(light)
  app.querySelector('.stoneMore')?.addEventListener('click', () => {
    const target = app.querySelector('.editionGuide')
    target.focus({ preventScroll: true })
    target.scrollIntoView({
      behavior: document.documentElement.classList.contains('still')
        ? 'instant'
        : 'smooth',
    })
  })
}
