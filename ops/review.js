const el = (id) => document.getElementById(id)
const sol = (n) => (n / 1e9).toFixed(9) + ' SOL'
const { PublicKey, SystemProgram, Transaction } = window.solanaWeb3
async function api(path, options) {
  const x = await (await fetch(path, options)).json()
  if (x.error) throw Error(x.error)
  return x
}
api('/status')
  .then((x) => {
    el('state').textContent = [
      'Казна   ' + x.platform,
      'Подпись ' + x.owner,
      'Баланс  ' + sol(x.balance),
      'Резерв  ' + sol(x.minimum),
    ].join('\n')
  })
  .catch((e) => (el('state').textContent = e.message))
let pending, timer
function reset() {
  clearTimeout(timer)
  pending = null
  el('send').hidden = true
  el('result').textContent = ''
}
el('rows').oninput = reset
el('check').onclick = async () => {
  reset()
  const raw = el('rows').value
  el('check').disabled = true
  try {
    const rows = raw
      .trim()
      .split(/\n/)
      .map((line) => {
        const [address, amount, ...extra] = line.trim().split(/\s+/)
        if (extra.length || !amount)
          throw Error('Укажи адрес и сумму в каждой строке')
        return { address, sol: amount }
      })
    const x = await api('/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(rows),
    })
    if (raw !== el('rows').value) return
    el('result').textContent = [
      ...x.list.map((r) => r.address + '  ' + sol(r.lamports)),
      'Всего ' + sol(x.total),
      'Остаток ' + sol(x.left),
      'Комиссия ' + sol(x.fee),
    ].join('\n')
    pending = x
    el('send').hidden = false
    timer = setTimeout(reset, 45000)
  } catch (e) {
    el('result').textContent = e.message
  } finally {
    el('check').disabled = false
  }
}
el('send').onclick = async () => {
  const x = pending
  if (!x) return
  clearTimeout(timer)
  pending = null
  el('send').hidden = true
  el('check').disabled = el('rows').disabled = true
  try {
    const wallet = window.phantom?.solana ?? window.solflare ?? window.solana
    if (!wallet?.signAndSendTransaction)
      throw Error('Подключи Solana-кошелёк в браузере.')
    await wallet.connect()
    if (String(wallet.publicKey) !== x.owner)
      throw Error('Выбери кошелёк владельца казны.')
    const basePubkey = new PublicKey(x.owner),
      programId = SystemProgram.programId
    const fromPubkey = await PublicKey.createWithSeed(
      basePubkey,
      x.seed,
      programId,
    )
    if (String(fromPubkey) !== x.platform)
      throw Error('Адрес казны не совпадает.')
    const tx = new Transaction({
      feePayer: basePubkey,
      recentBlockhash: x.blockhash,
    })
    for (const r of x.list)
      tx.add(
        SystemProgram.transfer({
          basePubkey,
          fromPubkey,
          seed: x.seed,
          programId,
          toPubkey: new PublicKey(r.address),
          lamports: r.lamports,
        }),
      )
    const receipt = await wallet.signAndSendTransaction(tx)
    el('notice').textContent =
      'Отправлено. Проверь подтверждение в кошельке перед следующей выплатой. ' +
      (receipt.signature ?? receipt)
  } catch (e) {
    el('notice').textContent =
      e.message + ' Проверь историю кошелька перед повтором.'
  } finally {
    el('rows').disabled = el('check').disabled = false
  }
}
