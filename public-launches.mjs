import { mainnet } from './authority.mjs'
import { sharedFees, SHARED_RETAIN } from './compatibility.mjs'
import { checkIdentity } from './release-config.mjs'

export function registryEntry(p, config) {
  return Boolean(
    config.network &&
    config.genesis === mainnet &&
    config.program &&
    !p.labId &&
    !p.simCto &&
    p.mint &&
    p.owner &&
    p.author &&
    p.settings?.program === config.program &&
    p.settings?.genesis === mainnet &&
    p.settings.platform === config.platform,
  )
}

// A saved draft or a linked external mint is not a BUDGET issuance.
// Check the last finalized receipt before masking stale market values.
export function publishedLaunch(p, config, release) {
  const v = p.chain
  if (
    !registryEntry(p, config) ||
    v?.program !== config.program ||
    !v.full ||
    !v.revoked ||
    !v.ruleMatch ||
    !v.checkedAt ||
    !checkIdentity(v.identity, release) ||
    v.state?.mint !== p.mint ||
    v.state.owner !== p.owner ||
    !sharedFees(v.state) ||
    v.state.platform !== config.platform ||
    !p.vault ||
    v.vault !== p.vault ||
    v.shares?.length !== 1 ||
    v.shares[0]?.[0] !== p.vault ||
    v.shares[0][1] !== 10000
  )
    return false
  if (p.deployment && (!p.campaign?.launched || p.campaign.cancelled))
    return false
  if (p.existing)
    return p.mint === config.budgetMint && v.state.terms === SHARED_RETAIN
  return Boolean(p.launchSignature && p.messageHash && v.atomic)
}

// Confirmed gRPC notifications are hints only. Recheck the saved signed
// request at finalized commitment, including after a disconnect or a restart.
export function launchIndexer({
  items,
  config,
  release,
  sync,
  now = Date.now,
  onError = () => {},
}) {
  const due = new Map()
  let busy = false
  function candidate(p) {
    return (
      registryEntry(p, config) &&
      (p.pendingIssue ||
        (p.launchSignature && p.messageHash) ||
        (p.existing && p.mint === config.budgetMint))
    )
  }
  async function tick() {
    if (busy) return
    busy = true
    try {
      const work = items
        .filter((p) => candidate(p) && (due.get(p.mint) || 0) <= now())
        .sort(
          (a, b) =>
            Number(!!b.pendingIssue) - Number(!!a.pendingIssue) ||
            (due.get(a.mint) || 0) - (due.get(b.mint) || 0),
        )
      for (const p of work.slice(0, 4)) {
        try {
          await sync(p)
          if (!candidate(p)) due.delete(p.mint)
          else
            due.set(
              p.mint,
              now() +
                (publishedLaunch(p, config, release)
                  ? 60000
                  : p.pendingIssue
                    ? 2500
                    : 8000),
            )
        } catch (e) {
          due.set(p.mint, now() + 8000)
          onError(p.mint, e)
        }
      }
    } finally {
      busy = false
    }
  }
  return {
    tick,
    notify(signature) {
      const p = items.find(
        (x) =>
          x.pendingIssue?.signature === signature ||
          x.launchSignature === signature,
      )
      if (p && candidate(p)) {
        due.delete(p.mint)
        return tick()
      }
    },
  }
}
