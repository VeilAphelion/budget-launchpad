// Common policy for new BUDGET drafts. Existing on-chain terms are never rewritten.
export const CTO_SECONDS = 7 * 86400
// Mirrors Rules::holder_fees without changing the existing account layout.
export const HOLDER_TERMS =
  '4255444745542d5a45524f2d484f4c444552532d56312e2e2e2e2e2e2e2e2e2e'
export const SHARED_FEES = '4255444745542d5348415245442d464545532d56322e2e2e2e2e2e2e2e2e2e2e'
export const SHARED_HOLDERS = '4255444745542d5348415245442d484f4c444552532d56322e2e2e2e2e2e2e2e'
export const SHARED_RETAIN = '4255444745542d5348415245442d52455441494e2d56322e2e2e2e2e2e2e2e2e'
export const sharedFees = (policy) => [SHARED_FEES, SHARED_HOLDERS, SHARED_RETAIN].includes(policy?.terms)
export const awaitingTarget = (s, at) => !!(sharedFees(s) && s.target && !s.stage &&
  !(s.timeout === CTO_SECONDS && at >= s.beat + s.timeout))
export const paysHolders = (policy) => [HOLDER_TERMS, SHARED_HOLDERS].includes(policy?.terms)
function validGoals(raw) {
  const goals = String(raw).split(',').map(Number)
  return (
    goals.length === 4 &&
    goals.every((x, i) => Number.isSafeInteger(x) && x > (goals[i - 1] || 0))
  )
}
export function devRelease(f) {
  if (f.vest != null && f.vest !== '') return Number(f.vest)
  return Number(f.dev) > 0 ? 4 : 0
}
// Form percentages are decimal strings. A missing value is valid only for
// existing full-burn plans or non-burn modes.
export function devBurnShare(f) {
  const mode = devRelease(f)
  if (f.devBurnPct == null) return mode === 6 ? null : mode === 5 ? 10000 : 0
  const raw = String(f.devBurnPct)
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(raw)) return null
  const bps = Math.round(+raw * 100)
  if (mode === 5 && bps === 10000) return bps
  if (mode === 6 && bps > 0 && bps < 10000) return bps
  return null
}
export function creatorTimeout(f) {
  return Number(f.devBps) > 0 ? CTO_SECONDS : 0
}
export function automaticCTO(r, d) {
  return !!(r?.devBps && r.timeout === CTO_SECONDS && !d?.takeover)
}
const time = (value) =>
  typeof value === 'string' && value.includes('T')
    ? Date.parse(value + 'Z') / 1000
    : Number(value || 0)
const addresses = (value) =>
  String(value || '')
    .split(/[\s,]+/)
    .filter(Boolean)
export function optionsFor(f, index, c, now = Date.now() / 1000) {
  const existing = !!(f.existing || String(f.existingMint || '').trim())
  const fixed = index === 8
  const pooled = (f.kind || 'Public') !== 'Public'
  const salary = index === 1 || Number(f.salary) > 0
  const goal = index === 0 || Number(f.target) > 0
  const plan =
    pooled ||
    +f.dev > 0 ||
    +f.teamN > 0 ||
    +f.takeover > 0 ||
    !!f.enforceSchedule ||
    time(f.opening) > now ||
    +f.futureBps > 0 ||
    +f.buyback > 0
  const simple = existing || fixed || +f.burnRate > 0 || f.pair === 'BUDGET'
  const noBuy = simple
    ? 'Automatic buybacks require a new programmable SOL launch.'
    : salary
      ? 'A salary is paid first. Buybacks would change the creator share each time.'
      : goal && index !== 0
        ? 'Select Milestones for goal-based payouts with buybacks.'
        : index !== 7 && !+f.devBps
          ? 'Automatic buybacks need a creator share above 0%.'
          : !c.oracle
            ? 'Automatic buybacks need a configured price source.'
            : ''
  return { existing, fixed, salary, goal, pooled, plan, simple, noBuy }
}
// Sharing routes fixed percentages through the BUDGET vault.
export function payoutMode(_form, index) {
  return index === 8 ? 6 : index
}
export function conflictFor(
  f,
  index,
  c,
  now = Date.now() / 1000,
  { pendingQuote = false } = {},
) {
  const { existing, fixed, salary, goal, pooled, plan, simple, noBuy } =
    optionsFor(f, index, c, now)
  const team = addresses(f.team),
    voters = addresses(f.voters),
    invites = addresses(f.invites)
  const n = (k) => Number(f[k] || 0)
  if (
    f.holderFees &&
    (f.holderFees !== '1' ||
      ![0, 2, 6, 7].includes(index) ||
      n('buyback') ||
      f.community ||
      n('futureBps') ||
      n('takeover') ||
      n('burnRate') ||
      f.terms ||
      f.pair === 'BUDGET')
  )
    return 'Holder payouts require a supported rule without a wallet or buyback.'
  if (f.pair === 'BUDGET' && creatorTimeout(f))
    return 'Creator pay with automatic CTO needs a SOL pair. Choose SOL or set the creator share to 0%.'
  if (index < 0 || index > 8) return 'Choose a payout rule.'
  if (![undefined, 'SOL', 'BUDGET'].includes(f.pair))
    return 'Choose a supported pair.'
  if (
    f.pair === 'BUDGET' &&
    (!fixed || existing || !c.budgetMint || !c.network)
  )
    return 'BUDGET pairs require a new fixed split and an available quote token.'
  if (simple && plan)
    return 'Pooled buys, launch conditions, locks and funding require a new programmable SOL launch without a fixed burn offer.'
  if (fixed && n('burnRate'))
    return 'A fixed split cannot reserve fees for burning.'
  if (!pooled && (invites.length || f.gate || f.collection || f.previous))
    return 'Public launches do not use entry requirements.'
  if (f.kind === 'Private Allocation' && !invites.length)
    return 'Add at least one invited wallet.'
  if (f.kind === 'Holder-Only' && (!c.budgetMint || f.gate || f.collection))
    return 'Holder access needs the configured BUDGET token as its only deposit asset.'
  if (f.gate && f.collection)
    return 'Choose either a token or an NFT collection for entry.'
  if (f.gate && !n('collateral'))
    return 'Set the minimum token deposit above zero.'
  if (
    pooled &&
    (!(n('minRaise') > 0) ||
      !(n('maximum') > 0) ||
      !(n('limit') > 0) ||
      !Number.isInteger(n('count')) ||
      n('count') < 1 ||
      n('limit') > n('maximum') ||
      n('minRaise') > n('maximum'))
  )
    return 'Check the funding goal, wallet limit and total limit.'
  if (
    pooled &&
    invites.length &&
    (n('count') > new Set(invites).size ||
      n('minRaise') > new Set(invites).size * n('limit') + 1e-10)
  )
    return 'The invited wallets cannot meet the funding or participant goal.'
  if (
    plan &&
    (!(time(f.deadlineLaunch) > now) ||
      time(f.opening) >= time(f.deadlineLaunch))
  )
    return 'Choose a future deadline after the opening time.'
  if (
    f.kind === 'Auction' &&
    !(
      now < time(f.commit) &&
      time(f.commit) < time(f.reveal) &&
      time(f.reveal) < time(f.deadlineLaunch)
    )
  )
    return 'Bidding must close in the future, followed by reveal and then the launch deadline.'
  if (
    team.length > 3 ||
    team.length !== new Set(team).size ||
    n('teamN') > team.length
  )
    return 'Use up to three different team wallets and a matching approval count.'
  if (
    n('takeover') &&
    (!n('teamN') ||
      n('quorum') ||
      !n('devBps') ||
      (n('timeout') && n('timeout') !== n('takeover')))
  )
    return 'For takeover, add team wallets and approvals under Launch type and set a creator share above 0%.'
  const release = devRelease(f)
  if (![0, 1, 2, 3, 4, 5, 6].includes(release))
    return 'Choose a valid dev buy option.'
  if (devBurnShare(f) == null)
    return 'Choose a burn share from 0.01% to 100%, or turn Burn off.'
  if (release && !n('dev'))
    return 'Enter your first purchase amount before setting its release schedule.'
  if (n('dev') && release < 2 && !n('duration'))
    return 'Choose a positive lock duration.'
  if (release >= 4 && (n('duration') || n('expiry') || n('forfeit')))
    return 'Wallet and Burn cannot include a lock schedule.'
  if (
    release === 3 &&
    (!n('expiry') || (f.thresholds != null && !validGoals(f.thresholds)))
  )
    return 'Set a positive goal period and four increasing market caps in USD.'
  if (!pendingQuote && (n('dev') || pooled) && !n('rate'))
    return 'Set the minimum tokens per SOL above zero.'
  const rules = ['target', 'salary', 'cap', 'timeout', 'job', 'quorum']
  if (
    index !== 6 &&
    rules.some(
      (k, i) =>
        i !== index && n(k) && !(k === 'timeout' && n(k) === creatorTimeout(f)),
    )
  )
    return 'Choose one fee rule.'
  if (index < 6 && !n(rules[index]))
    return 'Set a positive value for the selected payout rule.'
  if (index !== 6 && (n('minimum') || n('start') || n('age')))
    return 'Extra payout dates and balance conditions are unavailable.'
  if (index === 7 && n('devBps'))
    return 'No creator payout requires a 0% share.'
  if (salary && (n('devBps') !== 10000 || !n('period')))
    return 'A salary needs a pay period. It is paid first and cannot have a parallel percentage split.'
  if (salary && n('second'))
    return 'A salary can have a market cap requirement, but not a second percentage tier.'
  if ((goal || n('cap') || n('timeout')) && !n('devBps'))
    return 'This rule needs a creator share above 0%.'
  if (
    goal &&
    (!c.oracle || !n('liquidity') || (n('sustain') !== 0 && n('sustain') < 120))
  )
    return 'Market goals require a price source and minimum liquidity. Timed goals require at least two minutes.'
  if (
    n('second') &&
    (!goal || n('second') <= n('target') || n('firstBps') > n('devBps'))
  )
    return 'The second goal must be higher. The first payout cannot exceed the final share.'
  if (n('firstBps') && !n('second'))
    return 'The first goal share only applies with a second goal.'
  if (
    n('quorum') &&
    (voters.length > 5 ||
      new Set(voters).size !== voters.length ||
      n('quorum') > voters.length)
  )
    return 'Use up to five different approvers. You cannot require more signatures than wallets.'
  if (
    n('job') &&
    (!f.worker || f.worker === f.owner || !f.terms?.trim() || !n('deadline'))
  )
    return 'Add a different worker wallet, a task and a cancellation period.'
  if (f.community && f.community === f.owner)
    return 'The remaining fees must go to a different wallet.'
  if (![0, 1, 2].includes(n('buyback')))
    return 'Choose Wallet, Buy & burn or Buy & lock.'
  if (n('buyback') && noBuy) return noBuy
  if (n('buyback') && f.slip != null && n('slip') !== 300)
    return 'Buybacks use a fixed 3% price tolerance.'
  if (
    (n('buyback') || n('vest') === 3) &&
    (!c.oracle || n('window') < 120 || !n('floor') || n('slip') > 1000)
  )
    return 'Set a price source, a liquidity minimum, at least two minutes and a price tolerance up to 10%.'
  if (n('futureBps') && !f.future)
    return 'Add the future token address or set its share to 0%.'
  if (
    n('futureBps') &&
    n('devBps') === 10000 &&
    !n('buyback') &&
    !rules.some(
      (k) => k !== 'job' && k !== 'quorum' && k !== 'timeout' && n(k),
    ) &&
    !n('takeover')
  )
    return 'With 100% going to the creator there is nothing left to fund another launch.'
  return ''
}
