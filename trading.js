import { speedMark } from './speed.js'
import { signViaJito } from './wallet-send.js'
import { review, displayUnits as fmt } from './order-review.js'
const provider = () => window.phantom?.solana || window.solana
export function ticket(root, x, { api, esc, short, account, kv }) {
  const actor = account()
  const unit = esc(x.symbol)
  let buy = true,
    balance,
    quote,
    busy = false,
    expiry
  const $ = (s) => root.querySelector(s)
  root.innerHTML =
    '<h2 class="deskBar">Market order <span>Solana mainnet</span></h2><div class="sides"><button aria-pressed="true">Buy</button><button aria-pressed="false">Sell</button></div><div class="tradeBal"></div><label for="liveAmount"></label><div class="amountBox"><input id="liveAmount" type="text" inputmode="decimal" autocomplete="off" maxlength="24" placeholder="0.0"><span></span></div><div class="quickAmount"></div><div class="slippage"><label for="limitPrice">Max slippage</label><button data-slip="0.5">0.5%</button><button data-slip="1">1%</button><button data-slip="3">3%</button><div><input type="number" min="0.01" max="10" step="0.01" id="limitPrice" value="1">%</div></div><div class="quoteBox" aria-live="polite"></div><button class="button orange wide tradeSubmit"></button><p class="tradeStatus fine" role="status"></p><p class="fine">Verify the mint and amounts before signing. Network fees and account rent may apply.</p>'
  const btn = $('.tradeSubmit'),
    input = $('#liveAmount'),
    limit = $('#limitPrice'),
    status = $('.tradeStatus'),
    receipt = $('.quoteBox')
  root
    .querySelectorAll('.sides button')
    .forEach((el, i) =>
      el.innerHTML = speedMark(i ? 'Sell' : 'Buy', i ? 'sell' : 'buy'),
    )
  const connected = () =>
    actor && actor === account() && actor === String(provider()?.publicKey)
  function enabled() {
    btn.disabled = busy || !!balance?.blocked
    for (const n of root.querySelectorAll(
      'input,.sides button,.quickAmount button,[data-slip]',
    ))
      n.disabled = busy
    const caption = !actor
      ? 'Connect wallet'
      : busy
        ? 'Waiting…'
        : quote
          ? 'Confirm in wallet'
          : buy
            ? 'Review buy'
            : 'Review sell'
    btn.classList.toggle('walletLink', !actor)
    btn.innerHTML = !actor ? caption : speedMark(caption, quote ? 'wallet' : buy ? 'buy' : 'sell', quote ? 'utility' : 'primary')
  }
  function reset() {
    for (const option of root.querySelectorAll('.quickAmount button')) {
      const chosen = buy
        ? input.value.trim() !== '' &&
          Number(input.value.replace(',', '.')) === Number(option.textContent)
        : option.dataset.amount === input.value && input.value !== ''
      option.setAttribute('aria-pressed', String(chosen))
    }
    for (const preset of root.querySelectorAll('[data-slip]'))
      preset.setAttribute(
        'aria-pressed',
        String(Number(limit.value) === Number(preset.dataset.slip)),
      )
    clearTimeout(expiry)
    quote = null
    receipt.innerHTML = ''
    status.textContent = balance?.blocked || ''
    enabled()
  }
  function balanceLine() {
    $('.tradeBal').innerHTML = actor
      ? kv('Wallet', short(actor)) +
        kv('SOL', balance ? fmt(balance.sol, 9) : '—') +
        kv(unit + ' available', balance ? fmt(balance.tokens, 6) : '—')
      : ''
  }
  async function refresh() {
    if (!actor) return
    try {
      const data = await api('asset/' + x.mint, { actor, pair: x.pair })
      if (!root.isConnected || data.actor !== actor || data.pair !== x.pair)
        return
      balance = data
      balanceLine()
      if (balance.blocked) status.textContent = balance.blocked
    } catch {
      status.textContent =
        'Could not update balances. Check your wallet and retry.'
    }
    enabled()
  }
  function side(isBuy) {
    buy = isBuy
    root.dataset.side = buy ? 'buy' : 'sell'
    $('.amountBox span').textContent = buy ? 'SOL' : x.symbol
    input.value = ''
    root.querySelectorAll('.sides button').forEach((b, i) => {
      b.setAttribute('aria-pressed', String(isBuy === (i === 0)))
      b.onclick = () => side(i === 0)
    })
    $('label[for=liveAmount]').textContent = buy
      ? 'Spend up to'
      : 'Sell (' + x.symbol + ')'
    $('.quickAmount').innerHTML = (
      buy ? ['0.1', '0.5', '1', '5'] : ['25', '50', '75', '100']
    )
      .map((n) => '<button>' + n + (buy ? '' : '%') + '</button>')
      .join('')
    root.querySelectorAll('.quickAmount button').forEach(
      (b) =>
        (b.onclick = () => {
          if (!buy && !balance) {
            status.textContent = 'Connect a wallet with a token balance first.'
            return
          }
          input.value = buy
            ? b.textContent
            : fmt(
                (BigInt(balance.tokens) * BigInt(parseInt(b.textContent))) /
                  100n,
                6,
              )
          if (!buy) {
            root
              .querySelectorAll('.quickAmount button')
              .forEach((option) => delete option.dataset.amount)
            b.dataset.amount = input.value
          }
          reset()
        }),
    )
    reset()
  }
  const request = () => ({
    actor,
    mint: x.mint,
    venue: x.venue,
    pair: x.pair,
    side: buy ? 'buy' : 'sell',
    input: input.value.trim().replace(',', '.'),
    tolerance: limit.value,
    tokenProgram: balance?.tokenProgram,
  })
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  async function checkStatus(signature) {
    const link =
      '<a target="_blank" rel="noopener" href="https://solscan.io/tx/' +
      signature +
      '">View on Solscan ↗</a>'
    for (let j = 0; j < 25 && root.isConnected; j++) {
      status.innerHTML = 'Submitted. Checking confirmation… ' + link
      await wait(1800)
      const result = await api('trade-status/' + x.mint, { signature }).catch(
        () => null,
      )
      if (['finalized', 'confirmed', 'failed'].includes(result?.state)) {
        status.innerHTML =
          (result.state === 'failed'
            ? 'Transaction failed. '
            : 'Transaction confirmed. ') + link
        await refresh()
        return
      }
    }
    status.innerHTML = 'Confirmation pending. Check before retrying. ' + link
  }
  btn.onclick = async () => {
    if (!actor) {
      document.querySelector('#wallet').click()
      return
    }
    if (busy) return
    let sending = false
    try {
      busy = true
      enabled()
      if (!connected())
        throw Error('Wallet changed. Disconnect and reconnect before trading.')
      if (!balance) await refresh()
      if (!balance || balance.blocked)
        throw Error(balance?.blocked || 'Wallet balances unavailable.')
      const order = request()
      if (!quote) {
        status.textContent = 'Checking the pool and trade…'
        const result = await api('trade-quote/' + x.mint, order)
        if (!root.isConnected || !connected()) return
        review(result, order, solanaWeb3)
        quote = result
        const out = (v) => fmt(v, buy ? 6 : 9) + ' ' + (buy ? x.symbol : 'SOL')
        receipt.innerHTML =
          kv('Market', x.venue) +
          kv('Mint', x.mint) +
          kv('Wallet', actor) +
          kv(
            buy ? 'Max spend' : 'Sell amount',
            fmt(quote.input, buy ? 9 : 6) + ' ' + (buy ? 'SOL' : x.symbol),
          ) +
          (quote.fixed ? '' : kv('Estimated output', out(quote.estimate))) +
          kv(
            buy ? 'Minimum received' : 'Minimum before fees',
            out(quote.minimum),
          ) +
          kv('Jito tip', fmt(quote.tip, 9) + ' SOL') +
          kv('Priority fee', fmt(quote.priority, 9) + ' SOL') +
          kv('Base fee', fmt(quote.fee - quote.priority, 9) + ' SOL') +
          kv('Total fees incl. tip', fmt(quote.fee + quote.tip, 9) + ' SOL') +
          kv('Net SOL change', fmt(quote.solDelta, 9) + ' SOL') +
          kv('Estimated token change', fmt(quote.tokenDelta, 6)) +
          '<button class="cancelQuote">Cancel</button>'
        $('.cancelQuote').onclick = () => {
          if (!busy) reset()
        }
        status.textContent =
          !buy && BigInt(quote.solDelta) <= 0n
            ? 'Warning: fees exceed or equal sale proceeds. Your SOL balance will not increase.'
            : 'Transaction check passed. Review before signing · Jito only.'
        expiry = setTimeout(
          () => {
            if (busy || !root.isConnected) return
            reset()
            status.textContent = 'Quote expired. Request a new one.'
          },
          Math.max(0, quote.expires - Date.now()),
        )
        return
      }
      const w = provider()
      if (
        !w?.signTransaction ||
        (w.supportedTransactionVersions &&
          !w.supportedTransactionVersions.has(0))
      )
        throw Error('Use a Solana wallet supporting v0 transactions.')
      const relayTicket = quote.ticket
      const tx = review(quote, order, solanaWeb3)
      if (
        !root.isConnected ||
        !connected() ||
        location.hash !== '#market/' + x.mint
      )
        throw Error('Market or wallet changed.')
      reset()
      sending = true
      status.textContent = 'Review in your wallet · Jito only.'
      const { signature } = await signViaJito(
        w,
        tx,
        relayTicket,
        api,
        () =>
          root.isConnected &&
          connected() &&
          location.hash === '#market/' + x.mint,
      )
      if (!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(signature))
        throw Error('No transaction signature received.')
      input.value = ''
      await checkStatus(signature)
    } catch (e) {
      reset()
      status.textContent =
        e.code === 4001
          ? 'Wallet request declined.'
          : sending
            ? 'Wallet request interrupted. Check wallet activity before retrying.'
            : e.message
    } finally {
      busy = false
      enabled()
    }
  }
  input.oninput = () => {
    root
      .querySelectorAll('.quickAmount button')
      .forEach((option) => delete option.dataset.amount)
    reset()
  }
  limit.oninput = reset
  for (const b of root.querySelectorAll('[data-slip]'))
    b.onclick = () => {
      limit.value = b.dataset.slip
      reset()
    }
  balanceLine()
  side(true)
  refresh()
}
