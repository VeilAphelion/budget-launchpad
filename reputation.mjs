import { verifiedSignature } from './authority.mjs'
import fs from 'node:fs'
import { pk } from './engine.mjs'
const file =
  process.env.TEST_DB === 'yes' ? 'data/qa-links.json' : 'data/links.json'
const all = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : [])
export async function link({ addresses, signatures }) {
  if (
    !Array.isArray(addresses) ||
    !Array.isArray(signatures) ||
    addresses.some((k) => typeof k !== 'string' || String(pk(k)) !== k) ||
    addresses?.length !== 2 ||
    new Set(addresses).size !== 2
  )
    throw Error('Two different addresses required')
  const text =
    'BUDGET / Solana / public developer link / v1\n' + addresses.join('\n')
  if (signatures.length !== 2) throw Error('Both wallet signatures required')
  for (let i = 0; i < 2; i++) {
    if (!(await verifiedSignature(addresses[i], text, signatures[i])))
      throw Error('Both wallet signatures required')
  }
  const links = all().filter(
    (x) => !x.addresses.every((k) => addresses.includes(k)),
  )
  links.push({ addresses, signatures, text })
  fs.writeFileSync(file + '.tmp', JSON.stringify(links), { flush: true })
  fs.renameSync(file + '.tmp', file)
  return { ok: true }
}
export function profile(items, address, network) {
  const links = all().filter((x) => x.addresses.includes(address))
  const wallets = [...new Set([address, ...links.flatMap((x) => x.addresses)])]
  return {
    wallets,
    links,
    network,
    projects: items
      .filter(
        (p) =>
          wallets.includes(p.owner) &&
          (!network ||
            (p.chain?.ruleMatch && p.chain.state.owner === p.owner) ||
            (p.chain?.staticMatch && p.chain.atomic)),
      )
      .map((p) => ({
        mint: p.mint,
        name: p.name,
        owner: p.owner,
        route: p.route,
        paid: p.mode === 'Static Split' ? null : p.state.paid,
        peak: Math.max(...p.points, p.campaign?.peak || 0) || null,
        checked: p.chain?.slot,
        beat: p.state.beat,
        limit: p.state.cap,
        locked: p.deployment?.vest >= 4 ? 0 : p.campaign?.devTokens || 0,
        released: p.campaign?.claimed || 0,
        role: !network
          ? 'Local record'
          : p.chain?.ruleMatch
            ? 'Matched policy'
            : p.chain?.staticMatch
              ? 'Direct split'
              : 'Local record',
        work: p.state.job
          ? ['Pending', 'Accepted', 'Cancelled'][p.state.jobStatus]
          : '—',
        future: p.deployment?.future,
        funded: p.campaign?.funded,
        spent: p.campaign?.spent,
      })),
  }
}
