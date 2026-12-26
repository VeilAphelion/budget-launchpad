export async function signViaJito(wallet, tx, ticket, api, current) {
  if (!wallet?.signTransaction)
    throw Error('A wallet supporting signTransaction is required for Jito.')
  if (!ticket || !current())
    throw Error('Refresh the transaction before signing.')
  const expected = tx.message.serialize()
  const signed = await wallet.signTransaction(tx)
  const actual = signed.message.serialize()
  if (
    !current() ||
    actual.length !== expected.length ||
    expected.some((v, i) => v !== actual[i])
  )
    throw Error('Wallet or transaction changed. Nothing sent.')
  const raw = btoa(String.fromCharCode(...signed.serialize()))
  return api('jito', { ticket, raw })
}
