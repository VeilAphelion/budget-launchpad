import { topics } from './questions.js'
import { feeSample, mountFeeStream } from './fee-stream.js'
import { highlight, symbolFor } from './signal.js'
import { purchaseWidget, setupPurchase } from './purchase.js'

function chapters(c) {
  return [
    [
      'overview',
      'How it works',
      'index',
      `<p>One Solana treasury collects creator fees for new launches. The program tracks a separate balance and fee rule for every token.</p>
 <ol><li><b>Launch.</b> Choose the first buyers and fee rule, then sign the launch on Pump.fun. If launch fails, network and setup costs may still apply.</li>
 <li><b>Collect.</b> Pump sends 100% of creator fees to the shared treasury, including after migration to PumpSwap. The Pump split admin gives up control. Check the commitment passport for the program’s upgrade authority.</li>
 <li><b>Pay out.</b> Anyone can trigger a payout. The program checks the rules and distributes available fees. No fees means no payout.</li></ol>
 ${feeSample(c.platformBps)}
 <a href="https://github.com/pump-fun/pump-public-docs/blob/main/docs/instructions/CREATOR_FEE_SHARING.md">Pump fee sharing ↗</a>`,
    ],
    [
      'purchase',
      'First purchase',
      'dashboard',
      `${purchaseWidget()}
 <p>Invite uses a fixed wallet list. Holders checks the BUDGET mint and the deposit actually received. Your highest qualifying tier sets the wallet limit, capped by the room left in the pool.</p>
 <p>The creator sets the delivery delay. Holders can reclaim their BUDGET 30 minutes after launch, independently of delivery. If the launch is cancelled or misses its 24-hour deadline, participants can request a refund.</p>
 <a href="#faq/allocation">See a sample allocation →</a>`,
    ],
    [
      'rules',
      'Fee rules',
      'wallet',
      `<dl>${[
        [
          'Sharing',
          'Choose your share and enter the recipient wallet for the rest, or select holders or a buyback. For Milestones and Limit, choose Creator to send 100% of eligible net fees to your own wallet.',
        ],
        [
          'Limit',
          'Stop payouts at a lifetime cap for this token. Any excess creator share and future net fees stay in the treasury without withdrawal.',
        ],
        [
          'Milestones',
          'Fees accumulate until a verified market cap reaches the target with enough liquidity. The first payout splits the full balance. A later dip does not reverse the unlock. A missed seven-day check-in still transfers net fees to holders.',
        ],
        [
          'Zero',
          'The creator earns nothing. Distribute net SOL to eligible token holders by balance, or use it to buy and burn or permanently lock tokens. Holder payouts are checked every six hours from launch, with a 1 SOL minimum.',
        ],
      ]
        .map(([name, copy]) => `<dt>${name}</dt><dd>${copy}</dd>`)
        .join('')}</dl>
 <p>The creator’s own token purchase is separate. It can go to their wallet, unlock over time or by milestones, or be partially or fully burned.</p>
 <a href="#rules">Compare fee rules →</a>`,
    ],
    [
      'buybacks',
      'Project buybacks',
      'trend',
      `<p>Buy &amp; burn destroys the project tokens purchased with allocated fees. Buy &amp; lock keeps those tokens permanently in custody.</p>
 <details><summary>Market data and buyback limits</summary><p>Market checks use pool reserves and a validated Pyth SOL/USD price. A stale observation cannot unlock a milestone. The operator waits for a verified quote and at least 0.1 SOL in the buyback fund. Each buy spends the smallest of 0.5 SOL, 0.5% of SOL reserves and the available balance. Purchases are at least one minute apart.</p></details>`,
    ],
    [
      'cto',
      'Community takeover',
      'invite',
      `<p>If you earn creator fees, sign a check-in in <a href="#dashboard">My tokens</a> at least once every seven days. If you miss the deadline, creator payouts stop permanently. Net fees go to the token’s holder vault. Ownership stays unchanged.</p>
 <p>Every 6 hours, at 00:00, 06:00, 12:00 and 18:00 UTC, an operator checks the vault. Balances below 1 SOL carry over.</p>
 <details><summary>Who receives the payout?</summary><p>Two independent signers must approve a balance snapshot. An online operator distributes SOL to eligible wallets in proportion to their balances. The known creator, pool accounts and program-owned addresses are excluded. Additional wallets controlled by the creator may still qualify.</p></details>`,
    ],
    [
      'verify',
      'Verify a launch',
      'find',
      `<p>Start with the full mint address. In the commitment passport, check the program, vault, recipients, fee rule and revoked split authority. Check how many tokens a lock covers and when it expires.</p>
 <p>These commitments cover the specified assets only. Earlier fees on existing tokens and personal trades are outside their scope. Program upgrades, market data and operator availability remain dependencies.</p>`,
    ],
    [
      'origin',
      'Why BUDGET?',
      'docs',
      `<p>Solana’s early Budget Program let a sender put SOL aside and specify what had to happen before a recipient could be paid. The plan named the recipient, the amount and the evidence the program would accept.</p>
 <p>For example, two people could agree that a designated reviewer would sign to release a payment. A different plan could require a timestamp signed by a specific account. Reaching the date alone didn’t move funds. Someone had to submit the evidence in a transaction.</p>
 <p>The code also supported checking an account’s address, the program that owned it and a fingerprint of its data. These checks let a payment depend on the state of another program.</p>
 <p>On June 8, 2021, Solana’s maintainers merged the removal of the Budget Program during a code cleanup. The original source is still available in earlier releases.</p>
 <p>Today’s BUDGET is an independent implementation for token launches. One treasury receives creator fees and records how much belongs to each token. For example, if a creator sets a lifetime cap, the program checks how much has already been paid before releasing more. Once that creator reaches the cap, future net fees stay in the treasury under that token’s record.</p>
 <a href="https://github.com/solana-labs/solana/blob/v1.6.9/programs/budget/src/budget_expr.rs">Original payment rules ↗</a> · <a href="https://github.com/solana-labs/solana/pull/17816">Removal on GitHub ↗</a>`,
    ],
  ]
}
function guideEmblem(faq) {
  const ink = faq
    ? '<path fill="currentColor" d="M23 20C25 10 31 7 39 7C47 7 51 11 49 18C47 27 36 28 34 35H25C26 25 38 23 39 18C40 13 34 13 33 20ZM24 39H34L32 47H22Z"/>'
    : '<g stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" transform="skewX(-10) translate(4 0)"><path d="M11 13Q23 10 34 17Q45 10 57 13V43Q46 40 34 47Q22 40 11 43ZM34 17V47"/><path d="M16 8Q25 7 34 13Q42 7 52 8"/></g>'
  return `<svg viewBox="0 0 68 56" aria-hidden="true" class="guideEmblem" fill="none">
   <path d="M15 28C-22 57 32 47 56 22C70 8 56 5 48 6" stroke="#ff843e" stroke-width="1.7" stroke-linecap="round"/>
   ${ink}<path fill="#ff843e" class="guideSpark" d="M54 0Q55 9 64 10Q55 11 54 20Q53 11 44 10Q53 9 54 0"/>
  </svg>`
}
export function mountGuide(root, page, key, c) {
  const faq = page === 'faq',
    content = faq ? topics(c) : chapters(c)
  const nav = faq
    ? [
        ['all', 'All questions', 'faq', content.flatMap((x) => x[3])],
        ...content,
      ]
    : content
  const controller = new AbortController(),
    { signal } = controller
  const $ = (s) => root.querySelector(s),
    all = (s) => [...root.querySelectorAll(s)]
  root.innerHTML = `<article class="docs guide">
 <div class="guideTop">${guideEmblem(faq)}<h1>${faq ? 'FAQ' : 'How BUDGET works'}</h1>
 ${faq ? `<div class="guideSearch">${symbolFor('find')}<input type="text" id="qaSearch" placeholder="Search questions and answers" aria-label="Search questions and answers" aria-keyshortcuts="/"><kbd>/</kbd><button hidden aria-label="Clear search">×</button></div>` : ''}</div>
 <div class="guideGrid"><div class="guideMenu">
 <nav aria-label="${faq ? 'Topics' : 'Chapters'}">${nav.map(([slug, name, icon]) => `<button data-jump="${slug}">${symbolFor(icon)}${name}</button>`).join('')}</nav>
 <a href="#${faq ? 'docs' : 'faq'}">${faq ? 'Read the docs' : 'Browse FAQ'}${symbolFor('arrow')}</a>
 </div>
 <div class="guideBody">
 ${faq ? `<div class="guideLine"><span role="status"></span><button id="toggleQA">Expand all</button></div><div class="qaEmpty" hidden><p>No matches. Try a shorter search or choose another topic.</p><button>Show all questions</button></div>` : ''}
 ${content
   .map(
     ([slug, title, , items]) => `<section class="guideGroup" id="${faq ? 'topic-' : ''}${slug}"><h2>${slug === 'overview' ? 'Launching a token' : title}</h2>
 ${faq ? items.map(([id, q, a, link]) => `<details id="${id === 'cto' ? id : 'answer-' + id}" data-answer="${id}"><summary>${q}</summary><div><p>${a}</p>${link ? `<a href="#docs/${link}">Read more in Docs →</a>` : ''}</div></details>`).join('') : items}</section>`,
   )
   .join('')}
 </div></div></article>`
  const buttons = all('[data-jump]'),
    groups = all('.guideGroup')
  const choose = (slug) =>
    buttons.forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.jump === slug)),
    )
  buttons.forEach(highlight)
  const target = (faq ? all('details') : groups).find(
    (x) => (faq ? x.dataset.answer : x.id) === key,
  )

  if (faq) {
    let topic = 'all'
    const input = $('#qaSearch'),
      toggle = $('#toggleQA'),
      clear = $('.guideSearch button')
    const normalize = (s) =>
      s
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
    const entries = all('details').map((d) => [
      d,
      normalize(
        [
          d.dataset.answer,
          d.querySelector('summary').textContent,
          d.querySelector('p').textContent,
          d.closest('section').querySelector('h2').textContent,
        ].join(' '),
      ),
    ])
    const shown = () => all('details:not([hidden])')
    const expanded = () => shown().every((d) => d.open)
    const sync = () =>
      (toggle.textContent = expanded() ? 'Collapse all' : 'Expand all')
    function filter() {
      const query = normalize(input.value),
        terms = query.split(' ')
      choose(topic)
      clear.hidden = !input.value
      $('.guideSearch kbd').hidden = !clear.hidden
      entries.forEach(([el, index]) => {
        el.hidden =
          (topic !== 'all' && el.closest('section').id !== 'topic-' + topic) ||
          !terms.every((t) => index.includes(t))
        el.open = !!query && !el.hidden
      })
      groups.forEach(
        (g) => (g.hidden = !g.querySelector('details:not([hidden])')),
      )
      const n = shown().length
      $('[role=status]').textContent =
        n + (n === 1 ? ' question' : ' questions')
      $('.qaEmpty').hidden = !!n
      toggle.hidden = !n
      sync()
    }
    input.oninput = filter
    clear.onclick = () => {
      input.value = ''
      filter()
      input.focus()
    }
    $('.qaEmpty button').onclick = () => {
      topic = 'all'
      clear.click()
    }
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return
        if (
          e.key === '/' &&
          !e.target.matches('input,textarea,[contenteditable]')
        ) {
          e.preventDefault()
          input.focus()
        }
        if (e.key === 'Escape' && e.target === input) clear.click()
      },
      { signal },
    )
    toggle.onclick = () => {
      const open = !expanded()
      shown().forEach((d) => (d.open = open))
      sync()
    }
    $('.guideBody').addEventListener('toggle', sync, true)
    buttons.forEach(
      (b) =>
        (b.onclick = () => {
          topic = b.dataset.jump
          filter()
          window.scrollTo(0, 0)
        }),
    )
    filter()
    if (target) target.open = true
  } else {
    setupPurchase(root)
    mountFeeStream($('.feeLab'), c.platformBps, signal)
    function show(section) {
      groups.forEach((g) => { g.hidden = g !== section })
      choose(section.id)
      window.scrollTo(0, 0)
    }
    show(target || groups[0])
    buttons.forEach((b, i) => {
      b.onclick = () => {
        history.replaceState(null, '', '#docs/' + groups[i].id)
        show(groups[i])
      }
    })
  }
  if (faq && target) target.scrollIntoView()
  return () => controller.abort()
}
