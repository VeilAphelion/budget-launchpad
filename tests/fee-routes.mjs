import assert from 'node:assert/strict'
if (process.env.TEST_DB !== 'yes' || !process.env.PORT)
  throw Error('Use the isolated test server')
const host = 'http://127.0.0.1:' + process.env.PORT
async function api(path, body) {
  const response = await fetch(
    host + '/api/' + path,
    body
      ? {
          method: 'POST',
          headers: { 'content-type': 'application/json', Origin: host },
          body: JSON.stringify(body),
        }
      : {},
  )
  const data = await response.json()
  if (!response.ok) throw Error(path + ' ' + data.error)
  return data
}
const { config } = await api('list')
assert.equal(config.network, false)
{
  const draft = {
    name: 'Holder test',
    symbol: 'HOL',
    kind: 'Public',
    mode: 'Zero Dev',
    holderFees: '1',
    devBps: 0,
    dev: '0.1',
    vest: 4,
    maxTax: 200,
    rate: 1000000,
    deadlineLaunch: Math.floor(Date.now() / 1000) + 86400,
  }
  await assert.rejects(
    api('create', { ...draft, community: config.community }),
    /Holder payouts/,
  )
  let p = await api('create', draft)
  for (const [action, value] of [
    ['launch', {}],
    ['buy', '1'],
    ['distribute', {}],
    ['run', {}],
  ]) {
    if (action === 'launch' && p.campaign?.launched) continue
    const before = p.balance
    p = await api('action/' + p.mint, {
      action,
      value,
      actor: action === 'launch' ? config.owner : config.voters[0],
      seq: p.events.length,
    })
    if (action === 'run') {
      assert.ok(before > 0)
      assert.equal(
        p.chain.cto.credited,
        before - Math.floor((before * config.platformBps) / 10000),
      )
      assert.equal(p.chain.cto.address, p.ctoAddress)
      assert.equal(p.state.paid, 0)
    }
  }
  console.log('Zero · holders OK')
}
for (const [mode, terms] of [
  ['Dynamic Fees', {}],
  ['Dev Cap', { cap: '0.001' }],
  ['Milestone Fees', { target: 50000, sustain: 0, liquidity: 5000 }],
]) {
  for (const dev of ['0', '0.1']) {
    let p = await api('create', {
      name: 'Reserve', symbol: 'RSV', kind: 'Public', mode, ...terms,
      devBps: 6000, dev, holderFees: '1', vest: dev === '0' ? 0 : 4,
      rate: 1000000, maxTax: 200, deadlineLaunch: Math.floor(Date.now()/1000)+86400,
    })
    const run = async (action, value, actor = config.voters[0]) => {
      p = await api('action/'+p.mint, {action, value, actor, seq:p.events.length})
    }
    if (p.deployment && !p.campaign?.launched) await run('launch', {}, config.owner)
    assert.ok(p.chain.ruleMatch && p.chain.atomic)
    await run('buy','1')
    assert.ok(p.vmBalances[config.voters[0]] > 0)
    await run('sell','100')
    await run('distribute',{})
    const gross = p.balance
    assert.ok(gross > 0)
    const net = gross - Math.floor(gross * config.platformBps / 10000)
    if (mode === 'Milestone Fees') {
      await assert.rejects(run('run', {}), /Simulation blocked|not unlocked/)
      assert.equal(p.state.paid, 0)
      assert.equal(p.state.proposed, gross)
      continue
    }
    const payout = Math.min(Math.floor(net*0.6), mode === 'Dev Cap' ? 1000000 : Infinity)
    await run('run', {})
    assert.equal(p.state.paid, payout)
    assert.equal(p.chain.cto.credited, net-Math.floor(net*0.6))
    assert.equal(p.chain.cto.address, p.ctoAddress)
    assert.equal(p.balance, Math.floor(net*0.6)-payout)
    console.log(mode, 'holders', dev, 'OK')
  }
}
for (const [mode, terms] of [
  ['Dynamic Fees', {}],
  ['Milestone Fees', { target: 50000, sustain: 0, liquidity: 5000 }],
  ['Zero Dev', { devBps: 0 }],
  ['Dev Cap', { cap: 50 }],
]) {
  for (const buyback of [1, 2]) {
    let token = await api('create', {
      name: 'Route test',
      symbol: 'RTE',
      kind: 'Public',
      mode,
      devBps: 6000,
      ...terms,
      buyback,
      window: 300,
      slip: 300,
      floor: 5000,
      deadlineLaunch: Math.floor(Date.now() / 1000) + 86400,
    })
    assert.equal(
      token.deployment.buyback,
      mode === 'Dev Cap' ? buyback : buyback + 2,
    )
    assert.ok(token.campaign.match)
    assert.notEqual(token.deployment.treasury, config.community)
    assert.notEqual(token.deployment.treasury, config.platform)
    assert.notEqual(token.deployment.treasury, token.owner)
    if (!token.campaign.launched)
      token = await api('action/' + token.mint, {
        action: 'launch',
        actor: config.owner,
        seq: token.events.length,
      })
    assert.ok(
      token.campaign.match && token.campaign.launched && token.chain.full,
    )
    assert.equal(token.campaign.buyFund, 0)
    assert.equal(token.campaign.repurchased, 0)
    for (const [action, value] of [
      ['buy', '1'],
      ['distribute', {}],
      ['run', {}],
    ]) {
      if (action === 'run' && ['Dev Cap','Milestone Fees'].includes(mode)) break
      token = await api('action/' + token.mint, {
        action,
        actor: config.voters[1],
        value,
        seq: token.events.length,
      })
    }
    if (mode === 'Milestone Fees') {
      assert.ok(token.balance > 0)
      assert.equal(token.campaign.buyFund, 0)
    } else if (mode !== 'Dev Cap') assert.ok(token.campaign.buyFund > 0)
    console.log(mode, buyback, 'OK')
  }
}
