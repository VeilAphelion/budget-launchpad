import { signViaJito } from './wallet-send.js'
import { TIP, UNITS, PRICE, verifyFees } from './fee-policy.js'
const el = (id) => document.getElementById(id)
const sol = (n) => (n / 1e9).toFixed(9) + ' SOL'
const {
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
  ComputeBudgetProgram,
} = window.solanaWeb3
async function api(path, options) {
  const x = await (await fetch(path, options)).json()
  if (x.error) throw Error(x.error)
  return x
}
api('/status')
  .then((x) => {
    el('state').textContent = [
      'Treasury      ' + x.platform,
      'Owner wallet  ' + x.owner,
      'Balance       ' + sol(x.balance),
      'Rent reserve  ' + sol(x.minimum),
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
          throw Error('Enter a wallet address and a SOL amount on each line.')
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
      'Total              ' + sol(x.total),
      'Remaining balance  ' + sol(x.left),
      'Network fee incl. priority  ' + sol(x.fee),
      'Jito tip                   ' + sol(TIP),
      'Owner pays                 ' + sol(x.fee + TIP),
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
    if (!wallet?.signTransaction)
      throw Error('Connect a Solana wallet in your browser.')
    await wallet.connect()
    if (String(wallet.publicKey) !== x.owner)
      throw Error('Select the treasury owner’s wallet.')
    const basePubkey = new PublicKey(x.owner),
      programId = SystemProgram.programId
    const fromPubkey = await PublicKey.createWithSeed(
      basePubkey,
      x.seed,
      programId,
    )
    if (String(fromPubkey) !== x.platform)
      throw Error('The derived treasury address does not match.')
    const instructions = []
    for (const r of x.list)
      instructions.push(
        SystemProgram.transfer({
          basePubkey,
          fromPubkey,
          seed: x.seed,
          programId,
          toPubkey: new PublicKey(r.address),
          lamports: r.lamports,
        }),
      )
    instructions.push(
      ComputeBudgetProgram.setComputeUnitLimit({ units: UNITS }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: PRICE }),
      SystemProgram.transfer({
        fromPubkey: basePubkey,
        toPubkey: new PublicKey(x.destination),
        lamports: TIP,
      }),
    )
    const tx = new VersionedTransaction(
      new TransactionMessage({
        payerKey: basePubkey,
        recentBlockhash: x.blockhash,
        instructions,
      }).compileToV0Message(),
    )
    verifyFees(tx.message)
    if (x.tip !== TIP || btoa(String.fromCharCode(...tx.serialize())) !== x.raw)
      throw Error('Transfer preview changed.')
    const receipt = await signViaJito(
      wallet,
      tx,
      x.ticket,
      (path, data) =>
        api('/' + path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        }),
      () => String(wallet.publicKey) === x.owner && Date.now() < x.expires,
    )
    el('notice').textContent =
      'Transaction sent. Check confirmation in your wallet before the next payout. ' +
      (receipt.signature ?? receipt)
  } catch (e) {
    el('notice').textContent =
      e.message + ' Check your wallet history before retrying.'
  } finally {
    el('rows').disabled = el('check').disabled = false
  }
}
