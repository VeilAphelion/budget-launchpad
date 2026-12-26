import { automaticCTO, paysHolders, sharedFees } from './compatibility.mjs'
import { validEvidence } from './authority.mjs'
import { encode, hash } from './engine.mjs'
export function passport(p, network = false) {
  const r = p.policy,
    c = p.chain,
    actual = c?.state,
    a = c?.campaign
  const fresh = !!c && (!network || validEvidence(p))
  const fee = !!(
    fresh &&
    c.ruleMatch &&
    c.full &&
    c.identity?.verified &&
    c.revoked &&
    actual?.mint === p.mint &&
    actual.owner === p.owner &&
    c.vault === p.vault &&
    c.shares?.length === 1 &&
    c.shares[0][0] === p.vault &&
    c.shares[0][1] === 10000 &&
    encode(r).equals(encode(actual)) &&
    (!p.deployment || (a?.match && a.launched))
  )
  const staticOK = !!(
    fresh &&
    c.staticMatch &&
    c.revoked &&
    JSON.stringify(c.shares) === JSON.stringify(p.shares)
  )
  const scope = sharedFees(r) ?
    'One shared SOL treasury. Only fees credited to this mint count toward these terms.' :
    'Only creator fees received by this PDA. Other wallets and personal trades are outside the policy.'
  const lines = []
  const row = (name, ok, proof, limit) =>
    lines.push({
      name,
      status: ok
        ? network
          ? 'Confirmed'
          : 'No mainnet receipt'
        : ok === false
          ? 'Not confirmed'
          : 'Not configured',
      proof,
      limit,
    })
  row('Pump mint', fresh, p.mint, 'Token-2022 · SOL or approved direct quote')
  if (sharedFees(r))
    row('Mint ledger', !!fee && !!c?.ledger, c?.ledger || 'Awaiting launch', scope)
  row(
    'Program and treasury',
    p.mode === 'Static Split' ? null : !!c?.identity?.verified && fee,
    [p.vault, c?.identity?.hash].filter(Boolean).join(' / '),
    'Current deployment · upgrade authority ' +
      (c?.identity?.upgradeAuthority ||
        (c?.identity?.verified ? 'none' : 'unknown')),
  )
  row(
    'Recipient lock',
    !!(fee || staticOK),
    (c?.shares || p.shares)
      .map(([address, share]) => address + ' · ' + share / 100 + '%')
      .join(' / '),
    'Admin revoked ' + (c?.revoked ? 'yes' : 'unconfirmed') + ' · ' + scope,
  )
  row(
    'Atomic issue',
    !!(c?.atomic && (fee || staticOK)),
    p.launchSignature || 'No verified launch receipt',
    'Initial split from launch only',
  )
  row(
    'Creator ceiling',
    r.cap || !r.devBps ? fee : null,
    r.cap / 1e9 + ' SOL · paid ' + (actual?.paid || 0) / 1e9,
    'Lifetime, creator wallet only',
  )
  row(
    'Release delay',
    r.age || r.start ? fee : null,
    r.age + ' s · UTC epoch ' + r.start,
    'Fee batches only',
  )
  if (paysHolders(r))
    row(
      r.devBps ? 'Remaining fees · Holders' : 'Zero · Holders',
      fee,
      c?.cto?.address || p.ctoAddress || 'Awaiting verification',
      'After platform and creator payouts, remaining fees go to holders by balance. The creator wallet is excluded. Checks every 6 hours, 1 SOL minimum, two snapshot approvals.',
    )
  if (automaticCTO(r, p.deployment)) {
    const deadline =
      fee && actual.beat
        ? new Date((actual.beat + actual.timeout) * 1000).toISOString()
        : null
    row(
      'Automatic CTO',
      !!deadline,
      'Per-mint holder vault · ' +
        (c?.cto?.address || p.ctoAddress || 'Awaiting verification'),
      '7 days without a creator signature. ' +
        (deadline ? 'Deadline ' + deadline + '. ' : '') +
        'Creator pay ends permanently. Every 6 hours, holders share the net fees if the vault has at least 1 SOL. Two snapshot approvals are required. Token ownership stays unchanged.',
    )
  }
  if (c?.cto?.active)
    row(
      'Holder distribution',
      fee && c.cto.address === p.ctoAddress,
      c.cto.address +
        ' · ' +
        c.cto.credited +
        ' lamports received · ' +
        c.cto.paid +
        ' paid',
      'Round ' +
        c.cto.round +
        ' · snapshot slot ' +
        c.cto.slot +
        ' · ' +
        c.cto.cursor +
        '/' +
        c.cto.count +
        ' wallets processed. Eligibility depends on signed balances.',
    )
  row(
    'Approvals',
    r.quorum ? fee : null,
    r.quorum +
      ' required · ' +
      [r.v1, r.v2, r.v3, r.v4, r.v5]
        .filter((x) => !x.startsWith('1111111111111111'))
        .join(', '),
    'Per fee batch',
  )
  row(
    'First purchase',
    p.deployment?.dev || p.deployment?.mode
      ? !!(fee && c?.atomic && a?.match && a?.launched && a?.received)
      : null,
    a?.address || 'No confirmed escrow',
    'Only actual escrowed tokens · ' +
      (a?.received || 0) +
      ' base units received',
  )
  const instant = p.deployment?.vest
  if ([4, 5, 6].includes(instant)) {
    const burn = instant !== 4
    const share = instant === 6 ? p.deployment.forfeit : burn ? 10000 : 0
    const total = a?.devTokens || 0
    const valid =
      instant !== 6 || (Number.isInteger(share) && share > 0 && share < 10000)
    const destroyed =
      valid && Number.isSafeInteger(total)
        ? Number((BigInt(total) * BigInt(share)) / 10000n)
        : 0
    row(
      burn ? 'Developer burn' : 'Developer wallet',
      !!(
        fee &&
        c?.atomic &&
        a?.match &&
        a?.launched &&
        a?.devTokens &&
        valid &&
        (!burn || (destroyed > 0 && a.burned >= destroyed)) &&
        a.remaining === destroyed &&
        a.claimed === total - destroyed
      ),
      (a?.devTokens || 0) + ' base units',
      burn
        ? share / 100 +
            '% burned at launch · ' +
            (10000 - share) / 100 +
            '% to creator'
        : 'Sent to the creator at launch without a lock',
    )
  } else
    row(
      'Developer lock',
      p.deployment?.dev
        ? !!(
            fee &&
            c?.atomic &&
            a?.match &&
            a?.launched &&
            a?.devTokens &&
            a.claimed + a.remaining <= a.devTokens
          )
        : null,
      (a?.devTokens || 0) + ' base units · ' + (a?.claimed || 0) + ' claimed',
      ['Time lock', 'Linear', 'Four steps', 'Earn'][p.deployment?.vest || 0] +
        ' · ' +
        JSON.stringify(
          p.deployment?.vest === 2
            ? p.deployment.schedule
            : p.deployment?.vest === 3
              ? p.deployment.thresholds ||
                [1, 2, 3, 4].map((i) => p.deployment['t' + i])
              : p.deployment?.duration || 0,
        ) +
        ' · launch epoch ' +
        (a?.launched || 'pending'),
    )
  row(
    'Burn policy',
    r.burnRate || [1, 3].includes(p.deployment?.buyback)
      ? fee && (!p.deployment || !!a?.match)
      : null,
    r.burnRate
      ? 'Minimum ' + r.burnRate + ' raw units per SOL'
      : (a?.burned || 0) + ' raw units burned',
    'Only funds reserved by this policy',
  )
  if (p.deployment) {
    const d = p.deployment,
      verified = !!(fee && a?.match && a?.launched)
    row(
      'Launch approvals',
      d.quorum ? verified : null,
      [d.team1, d.team2, d.team3].filter(Boolean).join(', '),
      d.quorum + ' approvals before ' + d.deadline + ' UTC epoch',
    )
    row(
      'Continuity',
      d.takeover ? verified : null,
      d.treasury,
      d.takeover +
        ' s without heartbeat · ' +
        d.quorum +
        ' committee approvals per batch',
    )
    row(
      'Repurchase',
      d.buyback ? verified : null,
      (a?.repurchased || 0) +
        ' units · ' +
        ([1, 3].includes(d.buyback) ? 'burn' : 'permanent lock') +
        (d.buyback > 2 ? ' · remaining fees' : ' · dynamic share'),
      '0.1 SOL trigger · 60 s minimum interval · smaller of 0.5 SOL and 0.5% of SOL reserves · ' +
        Math.min(d.slip, 300) / 100 +
        '% max price change · ' +
        d.sustain +
        ' s · oracle ' +
        d.oracle,
    )
    row(
      'Funding',
      d.futureBps ? verified : null,
      d.future || 'None',
      d.futureBps / 100 + '% of remaining fees, capped by fee vault rent',
    )
  }
  if (p.deployment) {
    const d = p.deployment,
      committed = !!(fee && c?.atomic && a?.match && a?.launched)
    row(
      'Committed issuance',
      committed,
      d.issuance,
      'Pump create_v2 data · slot ' + (a?.launchSlot || 'pending'),
    )
    row(
      'Participant accounting',
      d.mode ? committed : null,
      JSON.stringify({
        deposited: a?.deposited,
        refunded: a?.refunded,
        allocated: a?.distributed,
      }),
      'Lamports deposited and refunded · token units claimed',
    )
    row(
      'Vesting balance',
      d.dev && d.vest < 4 ? committed : null,
      String((a?.devTokens || 0) - (a?.claimed || 0) - (a?.remaining || 0)) +
        ' raw units outstanding',
      'Already released and forfeited units are excluded',
    )
    row(
      'Market observations',
      d.vest === 3 || d.buyback ? committed && !!a?.priceTime : null,
      'Pyth SOL/USD at ' + (a?.priceTime || 'pending'),
      'Historical sample · current price validity is checked at execution',
    )
  }
  return { slot: c?.slot || null, policyHash: hash(encode(r)), lines }
}
