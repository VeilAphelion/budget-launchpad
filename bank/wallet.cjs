// Offline bank. Deterministic test identities, no mainnet transactions.
const fs = require('fs'),
  assert = require('assert/strict'),
  hash = (b) => require('crypto').createHash('sha256').update(b).digest()
const dep = require('module').createRequire(
  require('path').resolve(__dirname,'../package.json'),
)
const P = dep('@pump-fun/pump-sdk'),
  A = dep('@pump-fun/pump-swap-sdk'),
  BN = dep('bn.js'),
  s = dep('@solana/spl-token')
const {
  Keypair,
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
  ComputeBudgetProgram,
  TransactionInstruction,
} = dep('@solana/web3.js')
const p = P.PUMP_SDK,
  w = s.NATIVE_MINT,
  t = s.TOKEN_2022_PROGRAM_ID,
  amm = A.PUMP_AMM_SDK
const [dev, buyer, relayer, token, program] = [
  'dev',
  'buyer',
  'relayer',
  'asset',
  'probe',
].map((a) => Keypair.fromSeed(hash('budget-litesvm-only-' + a)))
const [user, b, r, mint, pid] = [dev, buyer, relayer, token, program].map(
  (x) => x.publicKey,
)
const cfg = P.feeSharingConfigPda(mint),
  bond = P.bondingCurvePda(mint),
  pool = P.canonicalPumpPoolPda(mint)
const [vault] = PublicKey.findProgramAddressSync(
  [Buffer.from('budget'), mint.toBuffer()],
  pid,
)
const snapshot = require('./snapshot.json')
const vm = require('child_process').spawn(
  process.env.VM_PYTHON,
  ['-u', 'vm.py'],
  { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true },
)
const lines = require('readline')
  .createInterface({ input: vm.stdout })
  [Symbol.asyncIterator]()
async function call(op, data = {}) {
  vm.stdin.write(JSON.stringify({ op, ...data }) + '\n')
  let x = JSON.parse((await lines.next()).value)
  if (x?.exception) throw Error(x.exception)
  return x
}
const getMany = async (keys) =>
  (await call('get', { keys: keys.map(String) })).map(
    (a) =>
      a && {
        lamports: a[0],
        executable: a[3],
        owner: new PublicKey(a[1]),
        data: Buffer.from(a[2], 'base64'),
      },
  )
const get = async (k) => (await getMany([k]))[0],
  balance = async (k) => (await get(k))?.lamports ?? 0
const rent = (n) => (128 + n) * snapshot.rate
const client = {
  getAccountInfo: get,
  getMultipleAccountsInfo: getMany,
  getMinimumBalanceForRentExemption: rent,
}
const late = process.argv.includes('--late'),
  zero = process.argv.includes('--zero')
const report = []
let i = 0,
  tables = []
async function send(label, signers, ixs, expectFailure = false) {
  const staged = ['staged', 'staged-swap'].includes(process.argv[2])
  if (staged && !['Claim and fund loader buffer','Write ELF','Deploy BUDGET'].includes(label))
    ixs = (await import('../fee-instructions.mjs')).withFees(ixs, signers[0].publicKey)
  const msg = new TransactionMessage({
    payerKey: signers[0].publicKey,
    recentBlockhash: await call('hash'),
    instructions: staged || label.startsWith('create +')
      ? ixs
      : [ComputeBudgetProgram.setComputeUnitLimit({ units: 1100000 }), ...ixs],
  }).compileToV0Message(tables)
  if (staged) (await import('../fee-policy.js')).verifyFees(msg)
  const tx =
    label === 'create + config + lock'
      ? (await import('../chain.mjs')).compile(
          ixs,
          user,
          { blockhash: msg.recentBlockhash },
          tables,
        )
      : new VersionedTransaction(msg)
  tx.sign(signers)
  let raw = tx.serialize()
  assert(raw.length <= 1232)
  const res = await call('send', {
    tx: Buffer.from(raw).toString('base64'),
    time: snapshot.time + ++i,
  })
  const status = res.error
    ? res.logs.find((l) => l.includes('Error Code:')) || res.error
    : 'OK'
  console.log(label, raw.length, status)
  if (label.includes('change split'))
    assert.match(status, /SharingConfigAdminRevoked/)
  if (label.includes('admin CTO')) assert.match(status, /NotAuthorized/)
  report.push({ label, status, size: raw.length, cu: res.cu, logs: res.logs })
  if (expectFailure !== 'either' && Boolean(res.error) !== expectFailure)
    throw Error(
      JSON.stringify(
        res.logs?.filter((l) => l.includes('Program log:')).slice(-3) || res,
      ),
    )
  return res
}

async function go() {
  const { conn, prepareLaunch, plan, inspect, unsigned } =
    await import('../chain.mjs')
  const { rules, demo } = await import('../engine.mjs')
  const { AddressLookupTableAccount, SYSVAR_SLOT_HASHES_PUBKEY } =
    dep('@solana/web3.js')
  const c = {
    program: String(pid),
    sharedTreasury: process.argv[2] === 'shared',
    platform: (await import('../treasury.mjs')).platform,
    platformBps: 500,
  }
  const f = {
    mint: String(mint),
    owner: String(user),
    name: 'Web integration',
    symbol: 'LIVE',
    uri: 'https://ipfs.io/ipfs/' + 'b'.repeat(61),
    community: demo('community'),
    mode: 'Dev Cap',
    devBps: 10000,
    cap: '0.001',
  }
  let firstNet = 0
  let fixture = 'valid'
  const variant = /^(sharing|milestones|zero)-(burn|lock)$/.exec(
    process.argv[2],
  )
  const residual = variant?.[1]
  const permanent = process.argv[2] === 'permanent' || variant?.[2] === 'lock'
  const kind = permanent || residual ? 'dynamic' : process.argv[2] || 'normal'
  const stagedLaunch = kind === 'staged' || kind === 'staged-swap'
  if (stagedLaunch) c.sharedTreasury = true
  const auto = ['auto50', 'auto10'].includes(kind)
  const holders = kind === 'holders10' || kind === 'auto10'
  const participants = Array.from(
    {
      length: holders ? 10 : kind === 'invite50' || kind === 'auto50' ? 50 : 0,
    },
    (_, n) => Keypair.fromSeed(hash('local-only-group-' + n)),
  )
  const cases = {
    shared: { devBps: 6000 },
    escrow: {
      job: 0.005,
      worker: String(b),
      reviewer: String(r),
      terms: 'test',
      deadline: 1200,
    },
    multisig: { quorum: 3, voters: [user, b, r].join(',') },
    switch: { timeout: 604800 },
    cto: { devBps: 6000 },
    ctoSharing: { devBps: 6000 },
    ctoDisabled: { timeout: 0 },
    ctoExtended: { timeout: 604801 },
    salary: { salary: '0.002', period: 300 },
    market: { target: 1000, liquidity: 10, sustain: 120 },
    burn: { burnRate: 100, devBps: 0 },
    static: { mode: 'Static Split', devBps: 5000 },
  }
  if (cases[kind]) {
    delete f.cap
    f.mode = 'Dynamic Fees'
    Object.assign(f, cases[kind])
  }
  if (residual) {
    delete f.cap
    f.devBps = residual === 'zero' ? 0 : 6000
    f.mode = {
      sharing: 'Dynamic Fees',
      zero: 'Zero Dev',
      milestones: 'Milestone Fees',
    }[residual]
    if (residual === 'milestones')
      Object.assign(f, { target: 1000, liquidity: 10, sustain: 120 })
  }
  c.oracle = String(r)
  f.policy = rules(
    kind === 'dynamic' || kind === 'ctoSharing'
      ? { ...f, community: undefined, buyback: permanent ? 2 : 1 }
      : f,
    c,
  )
  await call('init', {
    rate: snapshot.rate,
    slot: snapshot.slot,
    program: stagedLaunch ? demo('unrelated-vm-program') : String(pid),
    binary: 'budget.so',
    fund: {
      ...Object.fromEntries(
        participants.map((k) => [String(k.publicKey), 3e9]),
      ),
      [user]: stagedLaunch ? 50000000 : 10e9,
      [b]: 1000e9,
      [r]: 10e9,
      [f.community]: 2e6,
      [c.platform]: 2e6,
    },
  })
  await call('load', { accounts: snapshot.accounts })
  const g = p.decodeGlobal(await get(P.GLOBAL_PDA))
  await call('load', {
    accounts: Object.fromEntries(
      [...g.buybackFeeRecipients, ...g.feeRecipients, g.feeRecipient]
        .filter((k) => !k.equals(PublicKey.default))
        .map((k) => [k, [1e9, String(PublicKey.default), '']]),
    ),
  })
  conn.testTime = () => snapshot.time + i
  let slot = Number(
    (await get(SYSVAR_SLOT_HASHES_PUBKEY)).data.readBigUInt64LE(8),
  )
  Object.assign(conn, client, {
    getSlot: async () => slot,
    getBlockTime: async () => Math.floor(Date.now() / 1000),
    getLatestBlockhash: async () => ({ blockhash: await call('hash') }),
    getMultipleAccountsInfoAndContext: async (keys) => ({
      value: await getMany(keys),
      context: { slot },
    }),
    getAddressLookupTable: async (key) => ({
      value: new AddressLookupTableAccount({
        key,
        state: AddressLookupTableAccount.deserialize((await get(key)).data),
      }),
    }),
    simulateTransaction: async (tx) => {
      tx = VersionedTransaction.deserialize(tx.serialize())
      tx.sign(
        [dev, token, buyer, relayer, ...participants].filter((signer) =>
          tx.message.staticAccountKeys
            .slice(0, tx.signatures.length)
            .some((k) => k.equals(signer.publicKey)),
        ),
      )
      const x = await call('simulate', {
        fixture,
        tx: Buffer.from(tx.serialize()).toString('base64'),
      })
      if (x.error && process.env.LOG_FAILURE) console.log(x)
      return { value: { err: x.error, logs: x.logs } }
    },
  })
  if (stagedLaunch) {
    // An optional two-stage funding experiment. No live wallet or RPC.
    const { SHARED_RETAIN } = await import('../compatibility.mjs')
    const { ceiling } = await import('../ops/deploy-cost.mjs')
    const staged = {
      ...f,
      mode: 'Zero Dev',
      devBps: 0,
      existing: true,
      retainFees: '1',
      community: undefined,
      cap: undefined,
      name: 'BUDGET',
      symbol: 'BUDGET',
    }
    staged.policy = rules(staged, c)
    const before = await balance(user)
    const create = await p.createV2Instruction({
      mint,
      user,
      creator: user,
      name: staged.name,
      symbol: staged.symbol,
      uri: staged.uri,
      mayhemMode: false,
    })
    await send('Native Pump launch', [dev, token], [create])
    const creation = before - (await balance(user))
    assert.ok(creation > 0 && creation <= ceiling)
    const first = await inspect(staged.mint, c)
    assert.equal(first.view.creator, staged.owner)
    assert.equal(first.split, null)
    assert.equal(first.view.full, false)
    console.log('Native issue in lamports', creation)
    const buy = async () =>
      send(
        'External purchase',
        [buyer],
        await plan(c, staged, String(b), 'buy', '1'),
      )
    const { firstBatch } = await import('../ops/first-batch.mjs')
    const code = fs.readFileSync('budget.so')
    const params = {
      mint,
      creator: user,
      program: pid,
      code,
      digest: hash(code).toString('hex'),
      fee: 5000,
    }
    const quote = async () =>
      firstBatch(conn, await inspect(staged.mint, c), params)
    assert.equal(await get(pid), null)
    const empty = await quote()
    assert.ok(empty.missing > 0 && !empty.fund)
    await buy()
    const low = await quote()
    assert.ok(low.accrued > 0 && low.missing > 0 && !low.fund)
    let swept = 0
    if (kind === 'staged-swap') {
      const curve = p.decodeBondingCurve(await get(bond))
      await send(
        'Complete native curve',
        [buyer],
        [
          await p.getBuyV3InstructionRaw({
            user: b,
            mint,
            amount: curve.realTokenReserves,
            quoteAmount: new BN(500e9),
          }),
        ],
      )
      await assert.rejects(quote(), /Waiting for the canonical/)
      await send(
        'Sweep before migration',
        [relayer],
        [
          await p.sweepCreatorFeeInstruction({
            payer: r,
            mint,
            creator: user,
            quoteMint: w,
          }),
        ],
      )
      swept = (await balance(P.creatorVaultPda(user))) - rent(0)
      assert.ok(swept > 0)
      await send(
        'Migrate',
        [buyer],
        [
          await p.migrateV2Instruction({
            withdrawAuthority: g.withdrawAuthority,
            mint,
            user: b,
            quoteMint: w,
            baseTokenProgram: t,
          }),
        ],
      )
      assert.ok(!(await quote()).fund)
      await send(
        'Synthetic pool purchase',
        [buyer],
        await plan(c, staged, String(b), 'buy', '450'),
      )
    } else {
      // Synthetic accrued income on this curve only. Keep both the fee counter
      // and its backing lamports consistent with the recorded Pump layout.
      const curve = await get(bond)
      const feeOffset = 8 + 5 * 8 + 1 + 32 + 2 + 32 + 8 + 2
      assert.equal(curve.data.readBigUInt64LE(feeOffset), BigInt(low.accrued))
      curve.data.writeBigUInt64LE(BigInt(low.accrued + low.missing), feeOffset)
      await call('load', {
        accounts: {
          [bond]: [
            curve.lamports + low.missing,
            String(curve.owner),
            curve.data.toString('base64'),
          ],
        },
      })
    }
    const batch = await quote()
    console.log('Accrued', batch.accrued, 'missing', batch.missing)
    assert.equal(batch.missing, 0)
    const preDeploy = await balance(user)
    await send('Claim and fund loader buffer', [dev], batch.fund)
    assert.equal(await balance(batch.buffer), batch.cost.temporaryBuffer)
    await assert.rejects(quote(), /already started/)
    for (const ixs of batch.writes) await send('Write ELF', [dev], ixs)
    assert.deepEqual((await get(batch.buffer)).data.subarray(37), code)
    await send('Deploy BUDGET', [dev, program], batch.finish)
    await call('advance', { slot: snapshot.slot + 2 })
    assert.ok((await get(pid)).executable)
    const deployed = await get(batch.data)
    assert.deepEqual(deployed.data.subarray(45), code)
    assert.deepEqual(deployed.data.subarray(13, 45), user.toBuffer())
    assert.equal(await balance(batch.buffer), 0)
    await assert.rejects(quote(), /already started/)
    assert.equal(
      preDeploy + batch.accrued - (await balance(user)),
      batch.cost.estimate + (kind === 'staged-swap' ? rent(165) : rent(0)),
    )
    console.log(
      'Deployment funded by synthetic creator fees in lamports',
      batch.cost.estimate,
    )
    const beforeSetup = await balance(user)
    for (let step = 0; step < 5; step++) {
      if ((await inspect(staged.mint, c)).view.full) break
      await send(
        'Attach treasury ' + step,
        [dev],
        await plan(c, staged, staged.owner, 'setup'),
      )
    }
    const { view, a } = await inspect(staged.mint, c)
    assert.ok(view.full && view.revoked)
    assert.deepEqual(view.shares, [[String(a.treasury), 10000]])
    assert.equal(view.state.terms, SHARED_RETAIN)
    assert.equal(view.state.owner, staged.owner)
    assert.equal(view.balance, 0)
    console.log(
      'Treasury setup in lamports, excluding program deployment',
      beforeSetup - (await balance(user)),
    )
    // This isolated creator has only one mint. Return its unused first-batch
    // proceeds via the verified Pump split so the mint ledger gets the credit.
    const surplus = batch.accrued - batch.cost.estimate + swept
    if (surplus) {
      const collect = swept
        ? [
            (
              await new P.OnlinePumpSdk(conn).collectCoinCreatorFeeInstructions(
                user,
                user,
              )
            )[0],
          ]
        : []
      await send(
        'Reserve unused creator income',
        [dev],
        [
          ...collect,
          dep('@solana/web3.js').SystemProgram.transfer({
            fromPubkey: user,
            toPubkey: P.creatorVaultPda(cfg),
            lamports: surplus,
          }),
        ],
      )
    }
    await buy()
    const afterLink = (await inspect(staged.mint, c)).view
    assert.ok(afterLink.pending > 0)
    const linkedBalance = await balance(user)
    await send(
      'Retain subsequent fees',
      [relayer],
      await plan(c, staged, String(r), 'distribute'),
    )
    const settled = (await inspect(staged.mint, c)).view
    const floor = await balance(P.creatorVaultPda(cfg))
    assert.equal(floor, rent(0))
    assert.equal(settled.state.reserved, afterLink.pending)
    assert.equal((await balance(a.treasury)) - rent(16), settled.state.reserved)
    assert.ok(settled.state.reserved >= surplus)
    assert.equal(settled.state.proposed, 0)
    assert.equal(await balance(user), linkedBalance)
    const debit = before - linkedBalance
    assert.ok(debit > 0 && debit <= ceiling)
    console.log('Total creator wallet debit in lamports', debit)
    console.log('Treasury retained in lamports', settled.state.reserved)
    return
  }
  if (
    [
      'browser',
      'browserlock',
      'browserwallet',
      'browserburn',
      'browserportion',
    ].includes(kind)
  ) {
    const withLock = kind.endsWith('lock')
    const devBuy = kind !== 'browser'
    {
      snapshot.time = Math.floor(Date.now() / 1000)
      await call('clock', { time: snapshot.time })
    }
    const { chromium } = dep('playwright-core')
    Object.assign(process.env, {
      MODE: 'wallet',
      TEST_DB: 'yes',
      PORT: '39175',
      PROGRAM_ID: String(pid),
      PLATFORM: c.platform,
      RELEASE_SHA256: hash(fs.readFileSync('budget.so')).toString('hex'),
      UPGRADE_AUTHORITY: 'immutable',
    })
    const { mainnet } = await import('../authority.mjs')
    // The relay validates the network, fee policy, message and all signatures.
    // No outbound HTTP is allowed. Mock each regional endpoint, settle once in LiteSVM.
    const { regions } = await import('../jito.mjs')
    conn.getGenesisHash = async () => mainnet
    process.env.SOLANA_GENESIS = mainnet
    const deliveries = new Map()
    global.fetch = async (url, options) => {
      const region = regions.find(
        (r) =>
          String(url) ===
          'https://' + r + '.mainnet.block-engine.jito.wtf/api/v1/transactions',
      )
      assert.ok(region, 'External network disabled in VM')
      const { params, method } = JSON.parse(options.body)
      assert.equal(method, 'sendTransaction')
      const raw = params[0]
      const tx = VersionedTransaction.deserialize(Buffer.from(raw, 'base64'))
      const signature = dep('bs58').encode(tx.signatures[0])
      if (!deliveries.has(signature))
        deliveries.set(signature, {
          raw,
          regions: new Set(),
          result: settle(tx, raw, signature),
        })
      const delivery = deliveries.get(signature)
      assert.equal(delivery.raw, raw)
      delivery.regions.add(region)
      await delivery.result
      if (region !== regions.at(-1)) throw Error('Simulated outage')
      return Response.json({ result: signature })
    }
    async function settle(tx, data, signature) {
      assert.equal(String(tx.message.staticAccountKeys[0]), String(user))
      const res = await call('send', { tx: data, time: snapshot.time + ++i })
      if (res.error) throw Error(res.error)
      history.set(signature, { transaction: tx, meta: { err: null }, slot })
      slot = snapshot.slot + 2 + i
      await call('advance', { slot, lab: true })
      console.log('Offline Jito → VM', tx.serialize().length)
    }
    const { sendJito } = await import('../jito.mjs')
    conn.testRelay = (raw, network) => sendJito(raw, network, global.fetch)
    const history = new Map()
    conn.getSignatureStatuses = async (keys) => ({
      value: keys.map((key) =>
        history.has(key) ? { confirmationStatus: 'finalized' } : null,
      ),
    })
    conn.getTransaction = async (key) => history.get(key)
    conn.getSignaturesForAddress = async () => []
    process.chdir('..')
    await import('../server.mjs')
    const browser = await chromium.launch({
      executablePath:
        process.env.CHROME ||
        'C:/Program Files/Google/Chrome/Application/chrome.exe',
      headless: true,
    })
    try {
      const board = await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'})
      await board.route('**/*',r => new URL(r.request().url()).origin === 'http://127.0.0.1:39175' ? r.continue() : r.abort())
      await board.goto('http://127.0.0.1:39175/#index/budget')
      await board.waitForSelector('.launchEmpty, #rows .row',{timeout:7000})
      const previousRows = await board.locator('#rows .row').count()
      const page = await browser.newPage()
      page.setDefaultTimeout(9000)
      const errors = []
      page.on('pageerror', (e) => {
        errors.push(e.message)
        console.log(e.message)
      })
      page.on('dialog', (d) => d.accept())
      page.on('response', async (res) => {
        if (res.status() === 400) console.log(await res.text())
      })
      await page.route('**/*', (r) =>
        new URL(r.request().url()).origin === 'http://127.0.0.1:39175'
          ? r.continue()
          : r.abort(),
      )
      await page.exposeFunction('localMessage', async (raw) => {
        const crypto = require('node:crypto')
        const key = crypto.createPrivateKey({
          key: Buffer.concat([
            Buffer.from('302e020100300506032b657004220420', 'hex'),
            dev.secretKey.slice(0, 32),
          ]),
          format: 'der',
          type: 'pkcs8',
        })
        return Array.from(crypto.sign(null, Buffer.from(raw), key))
      })
      await page.addInitScript((actor) => {
        window.solana = {
          publicKey: actor,
          connect: async () => ({ publicKey: actor }),
          signMessage: async (raw) => ({
            signature: await window.localMessage(Array.from(raw)),
          }),
          signTransaction: async (tx) => {
            tx.signatures[0] = Uint8Array.from(
              await window.localMessage(Array.from(tx.message.serialize())),
            )
            return tx
          },
        }
      }, String(user))
      await page.goto('http://127.0.0.1:39175/#create')
      await page.click('#wallet')
      await page.waitForFunction(() =>
        document.querySelector('#wallet').textContent.includes('…'),
      )
      await page.waitForSelector('[name=name]')
      await page.locator('details:has([name=uri]) > summary').click()
      for (const [name, value] of Object.entries({
        name: 'Wallet Check',
        symbol: 'WLT',

        uri: f.uri,
      }))
        await page.fill('[name=' + name + ']', value)
      assert.equal(await page.inputValue('#mode'), '8')
      assert.equal(await page.locator('#autoCto').count(), 0)
      if (devBuy) {
        await page.click('[data-step="1"]')
        await page.fill('[name=dev]', '0.1')
        if (withLock) {
          await page.click('[data-pick=devAction] [data-choice="1"]')
          await page.fill('[data-unit=duration]', '0.000011574074074074073')
        } else if (kind === 'browserburn' || kind === 'browserportion') {
          await page.click('[data-pick=devAction] [data-choice="2"]')
          if (kind === 'browserportion')
            await page.click('[data-dev-burn="25"]')
        }
      }
      await page.click('[data-step="2"]')
      await page.fill('[name=community]', f.community)
      await page.click('#submit')
      assert.ok(await page.isVisible('#review'))
      assert.equal(await page.textContent('#confirmLaunch'), 'Confirm draft')
      await page.click('#cancelLaunch')
      assert.equal(history.size, 0)
      await page.click('#submit')
      await page.click('#confirmLaunch')
      await page.waitForSelector(
        '[data-action=launch], #toast:has-text("Unexpected draft authorization")',
      )
      assert.ok(
        await page.isVisible('[data-action=launch]'),
        await page.textContent('#toast'),
      )
      for (let j = 0; j < 4; j++) {
        await page.click('[data-action=launch]')
        await page.waitForFunction(() =>
          document
            .querySelector('dialog[open] #confirm')
            ?.textContent.match(/ready|Finalized/),
        )
        const done = (await page.innerText('#confirm')).includes('Finalized')
        await page.click('#close')
        if (done && (!devBuy || j > 0)) break
      }
      await page.waitForSelector(
        'text=Atomic launch and current route verified',
      )
      const newMint = page.url().split('#token/')[1]
      assert.ok(newMint)
      await board.waitForSelector('#rows .row[href="#token/'+newMint+'"]',{timeout:12000})
      assert.equal(await board.locator('#rows .row').count(),previousRows+1)
      assert.match(await board.innerText('#rows'),/Wallet Check/)
      assert.ok(await board.evaluate(()=>document.documentElement.scrollWidth <= innerWidth))
      console.log('PASS auto-published BUDGET launch in an open mobile tab')
      await board.close()
      for (const [op, amount] of [
        ['heartbeat', ''],
        ['buy', '1'],
        ['sell', '1000'],
        ['distribute', ''],
        ['run', ''],
      ]) {
        if (amount) await page.fill('#amount', amount)
        await page.click('[data-action=' + op + ']')
        await page.waitForFunction(() =>
          document
            .querySelector('dialog[open] #confirm')
            ?.textContent.includes('Finalized'),
        )
        await page.click('#close')
      }
      if (withLock) {
        await page.click('[data-campaign=claimDev]')
        await page.waitForFunction(() =>
          document
            .querySelector('dialog[open] #confirm')
            ?.textContent.includes('Finalized'),
        )
        await page.click('#close')
      }
      const launched = await page.evaluate(async () =>
        (await fetch('/api/token/' + location.hash.split('/')[1])).json(),
      )
      assert.equal(launched.policy.timeout, 604800)
      assert.deepEqual(errors, [])
      assert.equal(launched.policy.devBps, 6000)
      if (devBuy) assert.ok(launched.deployment.rate > 1e12)
      if (devBuy && !withLock) {
        assert.equal(await page.locator('[data-campaign=claimDev]').count(), 0)
        const burn = kind === 'browserburn'
        const partial = kind === 'browserportion'
        assert.equal(launched.deployment.vest, partial ? 6 : burn ? 5 : 4)
        const g = launched.campaign
        assert.ok(g.devTokens > 0 && g.match)
        assert.equal(
          g.burned,
          partial ? Math.floor(g.devTokens / 4) : burn ? g.devTokens : 0,
        )
        assert.equal(g.burned + g.claimed, g.devTokens)
      }
      assert.deepEqual(launched.chain.shares, [[launched.vault, 10000]])
      assert.equal(launched.chain.revoked, true)
      assert.ok(launched.state.paid > 0)
      console.log('Sharing paid', launched.state.paid)
      await page.click('#verify')
      await page.waitForSelector('text=Finalized recipients match')
      assert.ok(deliveries.size > 0)
      for (const d of deliveries.values())
        assert.deepEqual(d.regions, new Set(regions))
      console.log('PASS headless wallet')
    } finally {
      await browser.close()
    }
    return
  }
  const submit = async (data, signers) => {
    const tx = VersionedTransaction.deserialize(Buffer.from(data.raw, 'base64'))
    tx.sign(signers)
    const res = await call('send', {
      tx: Buffer.from(tx.serialize()).toString('base64'),
      time: snapshot.time + ++i,
    })
    assert.ok(!res.error, JSON.stringify(res))
    if (data.launch && participants.length) {
      const ix = require('../idl/pump.json').instructions.find(
        (x) => x.name === 'buy_exact_quote_in_v3',
      )
      const keys = tx.message.getAccountKeys({
        addressLookupTableAccounts: [
          (await conn.getAddressLookupTable(new PublicKey(f.alt))).value,
        ],
      })
      const buys = res.groups
        .flatMap((x) => x.instructions)
        .filter(
          (x) =>
            keys.get(x.programIdIndex).equals(P.PUMP_PROGRAM_ID) &&
            Buffer.from(x.data, 'base64')
              .subarray(0, 8)
              .equals(Buffer.from(ix.discriminator)),
        )
      assert.equal(buys.length, 1)
      const input = Number(
        Buffer.from(buys[0].data, 'base64').readBigUInt64LE(8),
      )
      assert.equal(input, 10e9)
      assert.equal(tx.signatures.length, 2)
      console.log(
        'Single Pump CPI',
        ix.name,
        'lamports',
        input,
        'signatures',
        tx.signatures.length,
        'cu',
        res.cu,
      )
    }
    console.log(data.stage, data.size, 'OK')
  }
  const { makePlan, campaignIx, readPlan, locations, bidHash } =
    await import('../deployment.mjs')
  const action = async (signer, name, params = {}) => {
    const actor = String(signer.publicKey)
    const ixs = await campaignIx(c, f, actor, name, params)
    return submit(await unsigned(ixs, actor, [], name), [signer])
  }
  const advance = async (seconds) => {
    i += seconds
    await send(
      'advance clock',
      [dev],
      [ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1 })],
    )
  }
  const stamp = snapshot.time
  const deployCases = {
    nft: { kind: 'Conditional', collection: String(r) },
    devlock: {},
    devwallet: { vest: undefined, duration: 0 },
    devburn: { vest: 5, duration: 0 },
    devportion: { vest: 6, devBurnPct: '25', duration: 0 },
    poolportion: {
      kind: 'Private Allocation',
      invites: String(b),
      vest: 6,
      devBurnPct: '33.33',
      duration: 0,
    },
    poolwallet: {
      kind: 'Private Allocation',
      invites: String(b),
      vest: 4,
      duration: 0,
    },
    poolburn: {
      kind: 'Private Allocation',
      invites: String(b),
      vest: 5,
      duration: 0,
    },
    expiration: { future: String(b), futureBps: 2000 },
    partial: { kind: 'Auction', commit: stamp + 60, reveal: stamp + 120 },
    private: { kind: 'Private Allocation', invites: String(b) },
    refund: { kind: 'Private Allocation', invites: String(b) },
    deadline: { kind: 'Conditional' },
    auction: { kind: 'Auction', commit: stamp + 60, reveal: stamp + 120 },
    conditions: {
      kind: 'Conditional',
      team: String(b) + ',' + String(user) + ',' + String(r),
      teamN: 3,
    },
    rollback: { rate: '999999999' },
    linear: { vest: 1 },
    steps: { vest: 2, steps: '10,20,30,40' },
    earn: { vest: 3, expiry: 100, forfeit: 1 },
    ctoMarket: { buyback: 1 },
    ctoSharing: { buyback: 2 },
    ctoFuture: { future: String(b), futureBps: 2000 },
    takeover: { takeover: 604800, team: String(b) + ',' + String(r), teamN: 2 },
    dynamic: {
      buyback: permanent ? 2 : 1,
      ...(residual ? { dev: '0', vest: 0 } : { vest: 3, expiry: 1200 }),
      thresholds: '10000,20000,30000,40000',
    },
    holder: {
      kind: 'Holder-Only',
      hold: 30,
      holderTiers: JSON.stringify([
        [100000, 0.05],
        [400000, 0.2],
      ]),
    },
  }
  if (participants.length) {
    if (holders) {
      const collateral = Keypair.generate(),
        asset = collateral.publicKey
      c.budgetMint = String(asset)
      await send(
        'Test Token-2022',
        [dev, collateral],
        [
          dep('@solana/web3.js').SystemProgram.createAccount({
            fromPubkey: user,
            newAccountPubkey: asset,
            lamports: rent(82),
            space: 82,
            programId: t,
          }),
          s.createInitializeMintInstruction(asset, 6, user, null, t),
        ],
      )
      for (const who of participants) {
        const ata = s.getAssociatedTokenAddressSync(
          asset,
          who.publicKey,
          false,
          t,
        )
        await send(
          'Test balance',
          [dev],
          [
            s.createAssociatedTokenAccountIdempotentInstruction(
              user,
              ata,
              who.publicKey,
              asset,
              t,
            ),
            s.createMintToInstruction(asset, ata, user, 1000000000000n, [], t),
          ],
        )
      }
    }
    deployCases[kind] = {
      kind: holders ? 'Holder-Only' : 'Private Allocation',
      invites: holders
        ? ''
        : participants.map((k) => String(k.publicKey)).join(','),
      count: participants.length,
      dev: '0',
      limit: holders ? '2' : '0.2',
      maximum: '10',
      minRaise: '10',
      hold: 300,
      lock: 30,
    }
  }
  const tokenBalance = async (asset, owner) =>
    Number(
      (
        await get(s.getAssociatedTokenAddressSync(asset, owner, true, t))
      ).data.readBigUInt64LE(64),
    )
  const advanced = deployCases[kind]
  if (advanced) {
    let nft
    if (kind === 'nft') {
      const test = Keypair.generate(),
        mk = test.publicKey
      const ata = s.getAssociatedTokenAddressSync(mk, b)
      await send(
        'legacy SPL collectible',
        [dev, test],
        [
          dep('@solana/web3.js').SystemProgram.createAccount({
            fromPubkey: user,
            newAccountPubkey: mk,
            lamports: rent(82),
            space: 82,
            programId: s.TOKEN_PROGRAM_ID,
          }),
          s.createInitializeMintInstruction(mk, 0, user, null),
          s.createAssociatedTokenAccountIdempotentInstruction(user, ata, b, mk),
          s.createMintToInstruction(mk, ata, user, 1),
          s.createSetAuthorityInstruction(
            mk,
            user,
            s.AuthorityType.MintTokens,
            null,
          ),
        ],
      )
      const mpl = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s')
      const [addr] = PublicKey.findProgramAddressSync(
        [Buffer.from('metadata'), mpl.toBuffer(), mk.toBuffer()],
        mpl,
      )
      nft = {
        asset: String(mk),
        stake: 1,
        load: async (verified) => {
          const data = Buffer.concat([
            Buffer.from([4]),
            user.toBuffer(),
            mk.toBuffer(),
            Buffer.alloc(19),
            Buffer.from([1, verified]),
            r.toBuffer(),
            Buffer.alloc(128),
          ])
          await call('load', {
            accounts: { [addr]: [1e8, String(mpl), data.toString('base64')] },
          })
        },
      }
    }
    if (kind === 'holder') {
      const test = Keypair.generate(),
        mint = test.publicKey
      c.budgetMint = String(mint)
      const ata = s.getAssociatedTokenAddressSync(mint, b)
      await send(
        'test collateral',
        [dev, test],
        [
          dep('@solana/web3.js').SystemProgram.createAccount({
            fromPubkey: user,
            newAccountPubkey: mint,
            lamports: rent(82),
            space: 82,
            programId: s.TOKEN_PROGRAM_ID,
          }),
          s.createInitializeMintInstruction(mint, 6, user, null),
          s.createAssociatedTokenAccountIdempotentInstruction(
            user,
            ata,
            b,
            mint,
          ),
          s.createMintToInstruction(mint, ata, user, 500000000000n),
        ],
      )
    }
    const d = {
      deadlineLaunch: stamp + 1200,
      maximum: '0.2',
      minRaise: '0.1',
      count: 1,
      limit: '0.2',
      dev: '0.5',
      vest: 0,
      duration: 20,
      lock: 30,
      rate: 1000000,
      maxTax: 200,
      floor: 10,
      window: 120,
      slip: 300,
      ...advanced,
    }
    f.deployment = makePlan(c, f, d)
    await (await import('../deployment.mjs')).bindIssue(f)
    const register = await prepareLaunch(c, f, f.owner)
    assert.ok(register.mintSigner)
    await submit(register, [dev, token])
    if (kind === 'takeover') {
      await action(relayer, 'vote')
      await action(buyer, 'vote')
    }
    if (participants.length) {
      const args = holders
        ? { amount: '1', stake: '1000000000000' }
        : { amount: '0.2' }
      await assert.rejects(action(relayer, 'join', args))
      await assert.rejects(
        action(participants[0], 'join', {
          ...args,
          amount: holders ? '1.01' : '0.21',
        }),
      )
      for (const who of participants) {
        await action(who, 'join', args)
        if (holders) {
          const stakeMint = new PublicKey(c.budgetMint)
          assert.equal(await tokenBalance(stakeMint, who.publicKey), 0)
          assert.equal(
            await tokenBalance(
              stakeMint,
              locations(c, f.mint, who.publicKey).seat,
            ),
            1e12,
          )
        }
      }
      await assert.rejects(action(participants[0], 'join', args))
      assert.equal((await readPlan(c, f, user)).deposited, 10e9)
      assert.equal(await get(mint), null)
    } else if (d.kind) {
      const winningTier = kind === 'partial' ? 6 : 8,
        otherTier = kind === 'partial' ? 4 : 1
      const salt = '07'.repeat(32),
        commitment = bidHash(f.mint, b, 200000000, winningTier, salt)
      if (d.invites)
        await assert.rejects(action(relayer, 'join', { amount: '0.1' }))
      if (kind === 'holder') {
        await assert.rejects(
          action(buyer, 'join', { amount: '0.06', stake: '100000000000' }),
        )
        await assert.rejects(
          action(buyer, 'join', { amount: '0.2', stake: '399999999999' }),
        )
      }
      if (nft) {
        await nft.load(0)
        await assert.rejects(action(buyer, 'join', { amount: '0.2', ...nft }))
        await nft.load(1)
      }
      await action(buyer, 'join', {
        amount: '0.2',
        commitment,
        stake: kind === 'holder' ? 500000000000 : 0,
        ...nft,
      })
      if (kind === 'holder') await assert.rejects(action(buyer, 'unstake'))
      await assert.rejects(action(buyer, 'join', { amount: '0.1', commitment }))
      if (['deadline', 'refund'].includes(kind)) {
        const { recover } = await import('../refund.mjs')
        await assert.rejects(recover(c.program, f.mint, b))
        if (kind === 'refund') await action(dev, 'cancelLaunch')
        else await advance(1201)
        await submit(await recover(c.program, f.mint, b), [buyer])
        await assert.rejects(action(buyer, 'refund'))
        return
      }
      if (d.kind === 'Auction') {
        await action(relayer, 'join', {
          amount: '0.2',
          commitment: bidHash(f.mint, r, 200000000, otherTier, salt),
        })
        await advance(65)
        await assert.rejects(action(buyer, 'reveal', { tier: 3, salt }))
        await action(buyer, 'reveal', { tier: winningTier, salt })
        await action(relayer, 'reveal', { tier: otherTier, salt })
        await advance(65)
      }
      if (kind === 'conditions') {
        for (const k of [dev, buyer]) await action(k, 'vote')
        await assert.rejects(action(buyer, 'vote'))
      }
    }
  }
  for (let n = 0; n < 6; n++) {
    if (kind === 'private' && n === 2) {
      const original = f.uri
      f.uri = 'https://example.invalid/changed'
      await assert.rejects(prepareLaunch(c, f, f.owner), /Simulation blocked/)
      f.uri = original
      assert.equal(await get(mint), null)
    }
    if (kind === 'conditions' && n === 2) {
      await assert.rejects(prepareLaunch(c, f, f.owner))
      await action(relayer, 'vote')
    }
    if ((kind === 'ctoDisabled' || kind === 'ctoExtended') && n >= 2) {
      await assert.rejects(prepareLaunch(c, f, f.owner), /Simulation blocked/)
      assert.equal(await get(mint), null)
      assert.equal(await get(vault), null)
      console.log(
        'Invalid inactivity deadline rejected before issue',
        f.policy.timeout,
      )
      return
    }
    if (['poolwallet', 'poolburn', 'poolportion'].includes(kind) && n === 2) {
      const { launchIx, compile } = await import('../chain.mjs')
      const table = (await conn.getAddressLookupTable(new PublicKey(f.alt)))
        .value
      const ixs = await launchIx(c, f)
      const keys = ixs.at(-1).keys
      // Replace the destination with the buyer ATA or strip the burn CPI program.
      if (kind !== 'poolburn') keys[26] = keys[17]
      else keys.pop()
      const tx = compile(ixs, user, await conn.getLatestBlockhash(), [table])
      tx.sign([dev, token])
      const res = await call('send', {
        tx: Buffer.from(tx.serialize()).toString('base64'),
        time: stamp + ++i,
      })
      assert.ok(res.error)
      assert.equal(await get(mint), null)
      assert.equal(await get(vault), null)
      console.log('Rejected tampered settlement', res.error)
    }
    if (kind === 'rollback' && n >= 2) {
      const { launchIx, compile } = await import('../chain.mjs')
      const table = (await conn.getAddressLookupTable(new PublicKey(f.alt)))
        .value
      const tx = compile(
        await launchIx(c, f),
        user,
        await conn.getLatestBlockhash(),
        [table],
      )
      tx.sign([dev, token])
      const res = await call('send', {
        tx: Buffer.from(tx.serialize()).toString('base64'),
        time: stamp + ++i,
      })
      assert.ok(res.error)
      console.log('Rollback', res.error)
      assert.equal(await get(mint), null)
      assert.equal(await get(vault), null)
      return
    }
    const data = await prepareLaunch(c, f, f.owner)
    await submit(data, data.launch ? [dev, token] : [dev])
    if (data.launch) break
    f.alt = data.alt
    slot = snapshot.slot + 2 + n
    await call('advance', { slot })
  }
  async function check() {
    const x = await inspect(f.mint, c)
    console.log(x.view.route, x.view.full, x.view.mc)
    assert.ok((kind === 'static' ? x.view.matched : x.view.full) && x.view.mc)
  }
  async function execute(signer, action, value) {
    const actor = String(signer.publicKey)
    const ixs = await plan(c, f, actor, action, value)
    await submit(await unsigned(ixs, actor, [], action), [signer])
  }
  await check()
  if (advanced) {
    const campaign = () => readPlan(c, f, user)
    const current = await campaign()
    console.log('Allocation', current.received, current.devTokens, current.tax)
    if (
      [
        'devwallet',
        'devburn',
        'poolwallet',
        'poolburn',
        'poolportion',
        'devportion',
      ].includes(kind)
    ) {
      const burn = kind.endsWith('burn'),
        pooled = kind.startsWith('pool')
      const share = pooled ? Number((BigInt(current.received) * 2n) / 7n) : 0
      const amount = current.received - share
      const custody = locations(c, f.mint, user).buyer
      const ata = s.getAssociatedTokenAddressSync(mint, user, true, t)
      const partial = kind.endsWith('portion')
      const pct = pooled ? 3333n : 2500n
      const burned = partial
        ? Number((BigInt(amount) * pct) / 10000n)
        : burn
          ? amount
          : 0
      assert.equal(f.deployment.vest, partial ? 6 : burn ? 5 : 4)
      if (partial) assert.equal(f.deployment.forfeit, Number(pct))
      assert.ok(amount > 0)
      assert.equal(current.devTokens, amount)
      assert.equal(current.remaining, burned)
      assert.equal(current.burned, burned)
      assert.equal(current.claimed, amount - burned)
      assert.equal(
        Number((await get(ata))?.data.readBigUInt64LE(64) || 0n),
        current.claimed,
      )
      assert.equal(
        (await get(mint)).data.readBigUInt64LE(36),
        1000000000000000n - BigInt(current.burned),
      )
      assert.equal(await tokenBalance(mint, custody), share)
      await assert.rejects(action(dev, 'claimDev'), /Simulation blocked/)
      await assert.rejects(action(dev, 'expire'), /Simulation blocked/)
      if (pooled) {
        await assert.rejects(action(buyer, 'claim'), /Simulation blocked/)
        await advance(31)
        await action(buyer, 'claim')
        assert.equal(await tokenBalance(mint, b), share)
        assert.equal(await tokenBalance(mint, custody), 0)
        await assert.rejects(action(buyer, 'claim'), /Simulation blocked/)
      }
      console.log('PASS', kind, amount, share)
      return
    }
    if (participants.length) {
      const custody = locations(c, f.mint, user).buyer
      assert.equal(current.devTokens, 0)
      assert.equal(current.accepted, 10e9)
      assert.ok(current.received > 0)
      assert.equal(await tokenBalance(mint, custody), current.received)
      await assert.rejects(action(participants[0], 'claim'))
      const recipient = String(participants[0].publicKey)
      if (auto)
        await assert.rejects(
          action(relayer, 'deliver', { recipient }),
          /Simulation blocked/,
        )
      await advance(31)
      if (auto) {
        const { deliverRound } = await import('../delivery.mjs')
        const bad = await campaignIx(c, f, String(r), 'deliver', { recipient })
        const redirect = await campaignIx(c, f, String(r), 'deliver', {
          recipient: String(r),
        })
        bad[0] = redirect[0]
        bad.at(-1).keys[5] = redirect.at(-1).keys[5]
        await assert.rejects(
          unsigned(bad, String(r), [], 'redirect'),
          /Simulation blocked/,
        )
        bad.at(-1).keys[7] = redirect.at(-1).keys[7]
        await assert.rejects(
          unsigned(bad, String(r), [], 'wrong-seat'),
          /Simulation blocked/,
        )
        assert.equal((await campaign()).distributed, 0)
        conn.getProgramAccounts = async (program, { filters }) => {
          assert.equal(filters[1].memcmp.bytes, f.mint)
          return (
            await call('seats', { program: String(program), mint: f.mint })
          ).map(([id, a]) => ({
            pubkey: new PublicKey(id),
            account: {
              owner: new PublicKey(a[1]),
              data: Buffer.from(a[2], 'base64'),
              executable: a[3],
            },
          }))
        }
        const before = await balance(r)
        const pay = async (packet, actor) => {
          assert.equal(actor, String(r))
          const msg = VersionedTransaction.deserialize(
            Buffer.from(packet.raw, 'base64'),
          ).message
          assert.equal(msg.header.numRequiredSignatures, 1)
          assert.ok(msg.staticAccountKeys[0].equals(r))
          await submit(packet, [relayer])
        }
        let delivered = 0
        for (let pass = 0; pass <= participants.length / 5; pass++) {
          const count = await deliverRound(c, f, String(r), pay, stamp + i)
          if (!count) break
          delivered += count
        }
        assert.equal(delivered, participants.length)
        await assert.rejects(
          action(relayer, 'deliver', { recipient }),
          /Simulation blocked/,
        )
        assert.equal((await campaign()).distributed, current.received)
        console.log(
          'Automatic delivery',
          delivered,
          'payer lamports',
          before - (await balance(r)),
          'participant signatures 0',
        )
      }
      const balances = []
      for (const who of participants) {
        if (!auto) await action(who, 'claim')
        balances.push(await tokenBalance(mint, who.publicKey))
      }
      await assert.rejects(action(participants[0], 'claim'))
      assert.equal(await tokenBalance(mint, custody), 0)
      assert.equal(
        balances.reduce((a, b) => a + b, 0),
        current.received,
      )
      assert.ok(Math.max(...balances) - Math.min(...balances) <= 1)
      if (holders) {
        await assert.rejects(action(participants[0], 'unstake'))
        await advance(301)
        for (const who of participants) {
          await action(who, 'unstake')
          assert.equal(
            await tokenBalance(new PublicKey(c.budgetMint), who.publicKey),
            1e12,
          )
        }
        await assert.rejects(action(participants[0], 'unstake'))
      }
      console.log(
        'Verified token balances',
        balances.length,
        'min',
        Math.min(...balances) / 1e6,
        'max',
        Math.max(...balances) / 1e6,
        'total',
        current.received / 1e6,
        'collateral returned',
        holders,
      )
      return
    }
    if (residual) {
      assert.equal(current.received, 0)
      assert.equal(f.deployment.buyback, permanent ? 4 : 3)
    } else assert.ok(current.received > 0 && current.devTokens > 0)
    if (kind === 'earn') {
      await advance(101)
      await action(relayer, 'expire')
      assert.equal((await campaign()).burned, current.devTokens)
      return
    }
    if (kind !== 'dynamic') {
      if (kind === 'linear' || kind === 'steps') {
        await advance(11)
        await action(dev, 'claimDev')
        assert.ok((await campaign()).claimed < current.devTokens)
      } else await assert.rejects(action(dev, 'claimDev'))
      await advance(45)
      await action(dev, 'claimDev')
      await assert.rejects(action(dev, 'claimDev'))
      if (kind === 'partial') {
        await action(relayer, 'claim')
        await action(buyer, 'refund')
        await action(relayer, 'refund')
        await assert.rejects(action(relayer, 'refund'))
        assert.equal((await campaign()).refunded, 200000000)
      }
      if (kind === 'auction') {
        await action(relayer, 'refund')
        await assert.rejects(action(relayer, 'claim'))
      }
      if (kind === 'holder' || kind === 'nft') {
        await action(buyer, 'unstake')
        await assert.rejects(action(buyer, 'unstake'))
      }
      if (advanced.kind) {
        await action(buyer, 'claim')
        await assert.rejects(action(buyer, 'claim'))
      }
    }
    if (advanced.kind) {
      const done = await campaign()
      assert.equal(done.distributed + done.devTokens, done.received)
      assert.equal(
        done.deposited - done.refunded,
        done.accepted - f.deployment.dev,
      )
    }
    if (
      ![
        'dynamic',
        'takeover',
        'expiration',
        'ctoMarket',
        'ctoSharing',
        'ctoFuture',
      ].includes(kind)
    )
      return
  }
  await execute(buyer, 'buy', '2')
  await execute(buyer, 'sell', '500000')
  if (kind === 'shared') {
    const { addresses, distribute } = await import('../chain.mjs')
    const { recoveryInstruction } = await import('../ops/reconcile.mjs')
    const { treasury } = addresses(f.mint, c.program)
    const { split } = await inspect(f.mint, c)
    const direct = await distribute(mint, r, split, false)
    const steps = await plan(c, f, String(r), 'distribute')
    const outside = await unsigned([...steps.slice(0,-1), ...direct], r)
    const tx = VersionedTransaction.deserialize(Buffer.from(outside.raw,'base64'))
    tx.sign([relayer])
    const signature = dep('bs58').encode(tx.signatures[0])
    const before = (await get(treasury))?.lamports || 0
    await submit(outside, [relayer])
    const amount = (await get(treasury)).lamports - before
    assert.ok(amount > 0)
    assert.equal((await inspect(f.mint,c)).view.balance, 0)
    const signers = ['cto-a','cto-b'].map(k=>Keypair.fromSeed(hash('local-only:'+k)))
    c.witnesses=signers.map(s=>s.publicKey)
    const credit = (n) => unsigned([recoveryInstruction(c,r,f.mint,signature,n)],r)
    await assert.rejects(credit(amount+1))
    await submit(await credit(amount),[relayer,...signers])
    assert.equal((await inspect(f.mint,c)).view.balance, amount)
    await assert.rejects(credit(amount))
    await execute(relayer,'run')
    assert.equal((await inspect(f.mint,c)).view.balance, 0)
    return
  }
  if (kind === 'keeper') {
    const { cycle } = await import('../keeper.mjs')
    const { launch } = await import('../sandbox.mjs')
    const project = launch(f, { ...c, network: true })
    const tick = () =>
      cycle(
        project,
        c,
        String(r),
        null,
        async (tx) => submit(tx, [relayer]),
        snapshot.time + i,
      )
    assert.equal(await tick(), 'distribute')
    assert.equal(await tick(), 'run')
    assert.equal(await tick(), 'idle')
    return
  }
  await execute(relayer, 'distribute')
  if (['cto', 'ctoMarket', 'ctoSharing', 'ctoFuture'].includes(kind)) {
    const read = async () => (await inspect(f.mint, c)).state
    const initial = await read()
    assert.equal(initial.timeout, 604800)
    let paidBefore = 0
    if (kind === 'cto') {
      const view = (await inspect(f.mint, c)).view
      assert.equal(view.revoked, true)
      assert.deepEqual(view.shares, [[String(vault), 10000]])
      assert.ok(view.balance > 0)
      const recipients = [user, f.community, c.platform]
      const previous = await Promise.all(recipients.map(balance))
      const { cycle } = await import('../keeper.mjs')
      const { launch } = await import('../sandbox.mjs')
      const project = launch(f, { ...c, network: true })
      assert.equal(
        await cycle(
          project,
          c,
          String(r),
          null,
          async (tx) => submit(tx, [relayer]),
          stamp + i,
        ),
        'run',
      )
      const after = await Promise.all(recipients.map(balance))
      const delta = after.map((v, j) => v - previous[j])
      const fee = Math.floor((view.balance * 500) / 10000)
      paidBefore = Math.floor(((view.balance - fee) * 6000) / 10000)
      assert.deepEqual(delta, [
        paidBefore,
        view.balance - fee - paidBefore,
        fee,
      ])
      console.log(
        'Split vault',
        view.balance,
        'creator/community/platform',
        delta.join('/'),
      )
      assert.equal((await inspect(f.mint, c)).view.balance, 0)
      await execute(buyer, 'buy', '1')
      await execute(relayer, 'distribute')
    }
    await assert.rejects(execute(buyer, 'heartbeat'))
    await advance(300)
    await execute(dev, 'heartbeat')
    const signed = await read()
    assert.ok(signed.beat > initial.beat)
    await advance(604801)
    await assert.rejects(execute(dev, 'heartbeat'))
    const before = await balance(f.community)
    const { buildSnapshot, holderRound, ctoAddress } =
      await import('../cto.mjs')
    const reserveKey = ctoAddress(pid, mint)
    assert.equal(await get(reserveKey), null)
    const wrong = await plan(c, f, String(r), 'run')
    wrong[0].keys.at(-2).pubkey = new PublicKey(f.community)
    await assert.rejects(unsigned(wrong, r), /Simulation blocked/)
    const ownerBefore = await balance(user)
    await execute(relayer, 'run')
    const expired = await read()
    assert.equal(expired.paid, paidBefore)
    assert.equal(await balance(user), ownerBefore)
    assert.equal(await balance(f.community), before)
    const reserve = async () => (await inspect(f.mint, c)).view.cto
    const payout = (await reserve()).credited
    assert.ok(payout > 0)
    assert.equal(
      payout,
      expired.total -
        Math.floor(expired.total * 0.05) -
        signed.total +
        Math.floor(signed.total * 0.05),
    )
    if (advanced) {
      const g = await readPlan(c, f, user)
      assert.equal(g.buyFund, 0)
      assert.equal(g.funded, 0)
    }
    await assert.rejects(execute(relayer, 'run'))
    console.log(
      'Automatic CTO',
      kind,
      'sent to dedicated reserve',
      payout,
      'creator since expiry',
      expired.paid - paidBefore,
    )
    if (kind === 'cto') {
      const other = new PublicKey(demo('holder-2'))
      const otherATA = s.getAssociatedTokenAddressSync(mint, other, false, t)
      const from = s.getAssociatedTokenAddressSync(mint, b, false, t)
      const qty = (await get(from)).data.readBigUInt64LE(64)
      await send(
        'Distribute holdings to second wallet',
        [buyer],
        [
          dep('@solana/web3.js').SystemProgram.transfer({
            fromPubkey: b,
            toPubkey: other,
            lamports: 2000000,
          }),
          s.createAssociatedTokenAccountIdempotentInstruction(
            b,
            otherATA,
            other,
            mint,
            t,
          ),
          s.createTransferCheckedInstruction(
            from,
            mint,
            otherATA,
            b,
            qty / 4n,
            6,
            [],
            t,
          ),
        ],
      )
      const attestors = ['cto-a', 'cto-b'].map((n) =>
        Keypair.fromSeed(hash('local-only:' + n)),
      )
      let holderSlot = (await reserve()).firstSlot
      const scan = async () => {
        const wallets = await call('holders', {
          mint: String(mint),
          token: String(t),
        })
        const rows = wallets.map(([k, a]) => ({
          pubkey: new PublicKey(k),
          account: {
            owner: new PublicKey(a[1]),
            data: Buffer.from(a[2], 'base64'),
            executable: a[3],
          },
        }))
        return buildSnapshot(f.mint, f.owner, holderSlot, rows)
      }
      const snapshot = await scan()
      assert.equal(snapshot.rows.length, 2)
      const { commit, seal } = await import('../cto.mjs')
      const { windowStart, interval, minimum } =
        await import('../cto-policy.mjs')
      const boundary = () => windowStart(stamp + i)
      const next = async () => advance(boundary() + interval - stamp - i - 1)
      const rejectCommit = async (label, amount, start = boundary()) => {
        const plan = seal(snapshot, amount, 1, start)
        const ix = commit(
          c.program,
          String(r),
          attestors.map((k) => String(k.publicKey)),
          plan,
        )
        await send(label, [relayer, ...attestors], [ix], true)
        assert.equal((await reserve()).round, 0)
      }
      // Balance fixture only. Move funds through the normal vault and apply
      // its real platform fee and carried fraction, never edit the CTO PDA.
      const fund = async (delta) => {
        const { carry } = await read()
        const net = (n) => n - Math.floor((n * 500 + carry) / 10000)
        let n = Math.floor((delta * 10000) / 9500)
        while (net(n) < delta) n++
        while (net(n) > delta) n--
        const start = (await reserve()).credited
        await send(
          'Synthetic fee top-up',
          [buyer],
          [
            dep('@solana/web3.js').SystemProgram.transfer({
              fromPubkey: b,
              toPubkey: vault,
              lamports: n,
            }),
          ],
        )
        await execute(relayer, 'run')
        assert.equal((await reserve()).credited, start + delta)
      }
      let scans = 0
      const round = async () =>
        holderRound({
          program: c.program,
          p: f,
          payer: String(r),
          reserve: await reserve(),
          now: stamp + i,
          folder: '../data/test-cto',
          attestors: attestors.map((k) => String(k.publicKey)),
          scan: async () => {
            scans++
            return scan()
          },
          submit: async (ix, role, manifest) => {
            const isCommit = role === 'ctoCommit'
            if (!isCommit) {
              const { payout: page, seal } = await import('../cto.mjs')
              const saved = await reserve()
              ix = page(
                c.program,
                String(r),
                seal(manifest, saved.amount, saved.round),
                saved.cursor,
                1,
              )
              const forged = new TransactionInstruction({
                ...ix,
                data: Buffer.from(ix.data),
              })
              forged.data[49] ^= 1
              await assert.rejects(unsigned([forged], r), /Simulation blocked/)
            }
            const bad = new TransactionInstruction({
              ...ix,
              keys: ix.keys.map((k) => ({ ...k })),
            })
            bad.keys[2].pubkey = dev.publicKey
            await assert.rejects(unsigned([bad], r), /Simulation blocked/)
            await send(role, isCommit ? [relayer, ...attestors] : [relayer], [
              ix,
            ])
            await assert.rejects(unsigned([ix], r), /Simulation blocked/)
          },
        })
      await fund(minimum - 1 - payout)
      await next()
      assert.equal(await round(), 'waiting')
      await rejectCommit('One lamport below the minimum', minimum - 1)
      await fund(1)
      assert.equal(await round(), 'waiting')
      await rejectCommit('Reached threshold after cutoff', minimum)
      await rejectCommit('Future window', minimum, boundary() + interval)
      assert.equal(scans, 0)
      await next()
      assert.equal(stamp + i, boundary())
      await rejectCommit('Stale window', minimum, boundary() - interval)
      await fund(100000)
      await rejectCommit('Includes late fees', minimum + 100000)
      const beforeB = await balance(b),
        beforeOther = await balance(other)
      assert.equal(await round(), 'committed')
      assert.equal((await reserve()).amount, minimum)
      assert.equal((await reserve()).settled, boundary())
      assert.equal(await round(), 'paid')
      assert.equal((await reserve()).cursor, 1)
      assert.ok((await reserve()).paid < minimum)
      assert.equal(await round(), 'paid')
      assert.equal(await round(), 'waiting')
      assert.equal(scans, 1)
      const paidB = (await balance(b)) - beforeB,
        paidOther = (await balance(other)) - beforeOther
      assert.equal(paidB + paidOther, minimum)
      assert.ok(Math.abs(paidOther - minimum / 4) <= 1)
      assert.equal((await reserve()).paid, minimum)
      assert.equal((await reserve()).credited - minimum, 100000)
      console.log(
        'UTC 6h check, 1 SOL minimum, held back 100000 late lamports, snapshot scans',
        scans,
      )
      console.log(
        'Holder balances credited',
        paidB,
        paidOther,
        'No holder signatures',
      )
      await fund(minimum - 100000)
      holderSlot++
      await call('advance', { slot: holderSlot })
      await call('clock', { time: stamp + i })
      assert.equal(await round(), 'waiting')
      assert.equal(scans, 1)
      const duplicate = commit(
        c.program,
        String(r),
        attestors.map((k) => String(k.publicKey)),
        seal(await scan(), minimum, 2, boundary()),
      )
      await send(
        'Second round in the same window',
        [relayer, ...attestors],
        [duplicate],
        true,
      )
      await next()
      assert.equal(await round(), 'committed')
      assert.equal((await reserve()).round, 2)
      assert.equal(scans, 2)
      assert.equal(await round(), 'paid')
      assert.equal(await round(), 'paid')
      assert.equal(await round(), 'idle')
      assert.equal((await reserve()).paid, minimum * 2)
      console.log(
        'Second UTC window paid 1 SOL including carryover, total 2 SOL',
      )
    }
    return
  }
  if (kind === 'expiration') {
    await execute(relayer, 'run')
    const bal = await balance(f.community)
    const g = await readPlan(c, f, user)
    assert.ok(g.funded > 0)
    await assert.rejects(action(buyer, 'releaseFunding'))
    await advance(2592001)
    await action(buyer, 'releaseFunding')
    assert.equal((await balance(f.community)) - bal, g.funded)
    await assert.rejects(action(buyer, 'releaseFunding'))
    return
  }
  if (kind === 'takeover') {
    await advance(604801)
    await assert.rejects(execute(relayer, 'run'))
    await action(relayer, 'takeover')
    const proposed = (await readPlan(c, f, user)).takeoverAmount
    assert.ok(proposed > 0)
    await execute(buyer, 'buy', '1')
    await execute(relayer, 'distribute')
    await action(buyer, 'takeover')
    const before = await balance(f.community)
    await execute(relayer, 'run')
    assert.equal(await balance(f.community), before)
    assert.ok((await inspect(f.mint, c)).view.cto.credited > 0)
    assert.equal((await inspect(f.mint, c)).state.total, proposed)
    await assert.rejects(execute(relayer, 'run'))
    return
  }
  if (kind === 'dynamic') {
    if (residual) {
      const before = await inspect(f.mint, c)
      const gross = before.view.balance
      const net = gross - Math.floor((gross * c.platformBps) / 10000)
      firstNet = net
      assert.ok(net > 0)
      const payout = residual === 'sharing' ? Math.floor(net * 0.6) : 0
      const treasury = await balance(f.community)
      await execute(relayer, 'run')
      assert.equal((await inspect(f.mint, c)).state.paid, payout)
      assert.equal(await balance(f.community), treasury)
      assert.equal((await readPlan(c, f, user)).buyFund, net - payout)
      await assert.rejects(action(relayer, 'repurchase'))
      await assert.rejects(execute(relayer, 'run'))
      console.log('Before samples', residual, payout, net - payout)
    } else await assert.rejects(execute(relayer, 'run'))
    conn.getBlockTime = async () => stamp + i
    Date.now = () => (stamp + i) * 1000
    for (fixture of [
      'wrong-owner',
      'wrong-feed',
      'partial',
      'uncertain',
      'stale',
    ]) {
      await assert.rejects(action(relayer, 'price'), /Simulation blocked/)
    }
    fixture = 'valid'
    console.log('Invalid oracle fixture checks OK')
    for (let n = 0; n < 3; n++) {
      await action(relayer, 'price')
      if (residual === 'milestones') await execute(relayer, 'observe')
      await advance(60)
    }
    if (!residual) await execute(relayer, 'run')
    const small = await readPlan(c, f, user)
    assert.ok(small.buyFund > 0 && small.buyFund < 1e8)
    await assert.rejects(action(relayer, 'repurchase'), /Simulation blocked/)
    // Synthetic SOL fee income through the normal vault, never edit reserve state.
    await send(
      'Fee fixture',
      [buyer],
      [
        dep('@solana/web3.js').SystemProgram.transfer({
          fromPubkey: b,
          toPubkey: vault,
          lamports: 4e9,
        }),
      ],
    )
    await execute(relayer, 'run')
    const start = await readPlan(c, f, user)
    assert.ok(start.buyFund > 1e9)
    const size = async () =>
      Math.min(
        5e8,
        Math.floor(
          Number((await inspect(f.mint, c)).view.realSolLamports) / 200,
        ),
      )
    const curveSize = await size()
    assert.ok(curveSize > 0 && curveSize < 5e8)
    fixture = 'stale'
    await assert.rejects(action(relayer, 'repurchase'), /Simulation blocked/)
    fixture = 'valid'
    assert.equal((await readPlan(c, f, user)).lastBuyAt, 0)
    await action(relayer, 'repurchase')
    const final = await readPlan(c, f, user)
    assert.ok(final.repurchased > 0)
    assert.equal(final.burned, permanent ? 0 : final.repurchased)
    assert.equal(final.buyFund, start.buyFund - curveSize)
    assert.equal(final.lastBuyAt, stamp + i)
    await assert.rejects(action(relayer, 'repurchase'))
    await action(relayer, 'price')
    await advance(final.lastBuyAt + 59 - stamp - i - 1)
    await assert.rejects(action(buyer, 'repurchase'), /Simulation blocked/)
    assert.equal((await readPlan(c, f, user)).buyFund, final.buyFund)
    const second = await size()
    const { cycle } = await import('../keeper.mjs')
    const { record } = await import('../sandbox.mjs')
    const project = { ...f, events: [] }
    record(project, 'test', {
      policy: hash(JSON.stringify(f.policy)).toString('hex'),
      deployment: hash(JSON.stringify(f.deployment)).toString('hex'),
    })
    const tick = async () =>
      cycle(
        project,
        c,
        String(r),
        null,
        async (tx) => submit(tx, [relayer]),
        stamp + i,
      )
    const { buybackSize } = await import('../keeper.mjs')
    assert.equal(buybackSize(final, '100000000000', stamp + i), 0)
    await advance(0)
    assert.equal(await tick(), 'repurchase')
    const next = await readPlan(c, f, user)
    assert.equal(next.buyFund, final.buyFund - second)
    assert.ok(next.lastBuyAt >= final.lastBuyAt + 60)
    console.log(
      'Curve slices',
      curveSize,
      second,
      'interval',
      next.lastBuyAt - final.lastBuyAt,
      'remaining',
      next.buyFund,
    )
    await assert.rejects(action(dev, 'claimDev'))
  }
  const state = async () => (await inspect(f.mint, c)).state
  if (kind === 'static') {
    assert.ok((await balance(f.community)) > 2e6)
    return
  }
  if (kind === 'multisig') {
    await execute(dev, 'approve')
    await execute(buyer, 'approve')
    await assert.rejects(execute(buyer, 'approve'))
    await assert.rejects(execute(relayer, 'run'))
    await execute(relayer, 'approve')
  }
  if (kind === 'market') {
    await assert.rejects(execute(dev, 'observe'))
    // Bank clock advances only when a transaction lands.
    for (let j = 0; j < 4; j++) {
      await execute(relayer, 'observe')
      i += 60
      await send(
        'advance clock',
        [dev],
        [ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1 })],
      )
    }
    assert.equal((await state()).stage, 1)
  }
  if (kind === 'switch') {
    await assert.rejects(execute(buyer, 'heartbeat'))
    await execute(dev, 'heartbeat')
    i += 604801
    await send(
      'advance clock',
      [dev],
      [ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1 })],
    )
    await assert.rejects(execute(dev, 'heartbeat'))
  }
  if (kind !== 'dynamic') await execute(relayer, 'run')
  if (kind === 'escrow') {
    assert.equal((await state()).reserved, 5000000)
    await assert.rejects(execute(dev, 'accept'))
    const pre = await balance(b)
    await execute(relayer, 'accept')
    assert.equal((await balance(b)) - pre, 5000000)
    await assert.rejects(execute(relayer, 'accept'))
    return
  }
  if (kind === 'burn') {
    const pre = (await get(mint)).data.readBigUInt64LE(36)
    await assert.rejects(execute(buyer, 'burn', '0.000001'))
    await execute(buyer, 'burn', '100')
    assert.equal(pre - (await get(mint)).data.readBigUInt64LE(36), 100000000n)
    assert.equal((await state()).burn, 0)
    return
  }
  if (kind === 'salary') {
    assert.equal((await state()).paid, 2000000)
    return
  }
  if (kind === 'multisig') {
    assert.equal((await state()).approvals, 0)
    return
  }
  if (kind === 'switch') {
    assert.equal((await state()).paid, 0)
    return
  }
  if (kind === 'market') {
    assert.ok((await state()).paid > 0)
    return
  }
  const curve = p.decodeBondingCurve(await get(bond))
  await send(
    'complete',
    [buyer],
    [
      await p.getBuyV3InstructionRaw({
        user: b,
        mint,
        amount: curve.realTokenReserves,
        quoteAmount: new BN(500e9),
      }),
    ],
  )
  const { withdrawAuthority } = p.decodeGlobal(await get(P.GLOBAL_PDA))
  await send(
    'sweep before migrate',
    [relayer],
    [
      await p.sweepCreatorFeeInstruction({
        payer: r,
        mint,
        creator: cfg,
        quoteMint: w,
      }),
    ],
  )
  await send(
    'migrate',
    [buyer],
    [
      await p.migrateV2Instruction({
        withdrawAuthority,
        mint,
        user: b,
        quoteMint: w,
        baseTokenProgram: t,
      }),
    ],
  )
  await check()
  await execute(buyer, 'buy', '2')
  await execute(buyer, 'sell', '200000')
  await execute(relayer, 'distribute')
  if (kind === 'dynamic') {
    if (process.env.LOG_FAILURE) {
      const x = await inspect(f.mint, c)
      const poolraw = (await get(x.a.pool)).data
      console.log(
        'Pool',
        String(x.a.pool),
        poolraw.length,
        poolraw.subarray(243, 261).toString('hex'),
      )
      for (let address of [
        x.poolData.poolBaseTokenAccount,
        x.poolData.poolQuoteTokenAccount,
      ]) {
        const raw = await get(address)
        console.log(
          'Reserves',
          String(address),
          String(raw.owner),
          String(new PublicKey(raw.data.subarray(32, 64))),
          raw.data[108],
        )
      }
    }
    for (let n = 0; n < 4; n++) {
      await action(relayer, 'price')
      await advance(60)
    }
    if (!residual) {
      assert.equal((await readPlan(c, f, user)).stage, 5)
      await action(dev, 'claimDev')
    }
  }
  await execute(relayer, 'run')
  if (kind === 'dynamic') {
    const prior = await readPlan(c, f, user)
    const ammSize = Math.min(
      prior.buyFund,
      5e8,
      Math.floor(Number((await inspect(f.mint, c)).view.realSolLamports) / 200),
    )
    await action(relayer, 'repurchase')
    const after = await readPlan(c, f, user)
    assert.ok(after.repurchased > prior.repurchased)
    assert.equal(after.buyFund, prior.buyFund - ammSize)
    assert.equal(after.lastBuyAt, stamp + i)
    await assert.rejects(action(relayer, 'repurchase'))
    console.log('PumpSwap slice', ammSize, 'remaining', after.buyFund)
    assert.equal(after.burned, permanent ? 0 : after.repurchased)
    assert.equal(after.claimed, after.devTokens)
    await assert.rejects(action(dev, 'claimDev'))
    const signer = locations(c, f.mint, user).buyer
    const vaultATA = s.getAssociatedTokenAddressSync(mint, signer, true, t)
    assert.equal(
      Number((await get(vaultATA)).data.readBigUInt64LE(64)),
      permanent ? after.repurchased : 0,
    )
    console.log('Repurchased', after.repurchased, 'burned', after.burned)
  }
  const end = (await inspect(f.mint, c)).state
  if (residual) {
    if (residual === 'milestones') assert.equal(end.stage, 1)
    assert.equal(
      end.paid,
      residual === 'zero'
        ? 0
        : Math.floor(
            ((end.total -
              Math.floor((end.total * c.platformBps) / 10000) -
              (residual === 'milestones' ? firstNet : 0)) *
              6) /
              10,
          ),
    )
  } else assert.equal(end.paid, 1000000)
  console.log('PASS wallet path')
}
go()
  .then(() => console.log('PASS', process.argv[2] || 'default'))
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => {
    vm.stdin.end()
    if (process.argv[2]?.startsWith('browser'))
      process.exit(process.exitCode || 0)
  })
