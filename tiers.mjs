// Holder-only plans tag the otherwise unused auction commit field.
// Four free vesting step words each carry whole BUDGET and thousandths of SOL.
export const tierTag = 0x42444731
export const presets = [
  [100000, 0.1],
  [500000, 0.5],
  [1000000, 1],
  [5000000, 2],
]
export function tierWords(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 4)
    throw Error('Choose 1 to 4 levels.')
  let last = 0,
    prev = 0
  const words = rows.map((row) => {
    if (!Array.isArray(row) || row.length !== 2) throw Error('Invalid level.')
    const [tokens, sol] = row
    if (
      !/^\d{1,10}$/.test(String(tokens)) ||
      !/^\d{1,3}(?:\.\d{1,3})?$/.test(String(sol)) ||
      +tokens <= last ||
      +sol <= prev ||
      +tokens > 1e9 ||
      +sol > 500
    )
      throw Error(
        'Increase both amounts at each level. Use whole BUDGET and up to 3 decimals for SOL.',
      )
    last = +tokens
    prev = +sol
    return last * 1e6 + Math.round(prev * 1000)
  })
  while (words.length < 4) words.push(0)
  return words
}
export function holderLevels(d) {
  if (d.commit !== tierTag) return presets
  return [d.s1, d.s2, d.s3, d.s4]
    .filter(Boolean)
    .map((w) => [Math.floor(w / 1e6), (w % 1e6) / 1000])
}
