# BUDGET

BUDGET lets creators set the terms of a Pump.fun launch on Solana. A creator can reserve the first purchase for a group, put their own tokens on a release schedule and tie their earnings to a market cap target. Participants can inspect those terms before they contribute SOL.

Locking $BUDGET gives a wallet access to a **Holders** launch. The wallet contributes SOL alongside other participants, and the group buys in a single transaction. Everyone in the group gets the same average entry price.

[First purchase](#first-purchase) · [Creator tokens](#creator-tokens) · [Creator fees](#creator-fees) · [Treasury](#treasury-accounting) · [Verification](#verifying-a-launch) · [Development](#running-the-project)

## A launch from start to finish

Here is one way to combine the launch settings. The numbers are illustrative. Each project publishes its own terms.

| Decision | Example terms | Effect |
| --- | --- | --- |
| First purchase | Holders, 2 SOL pool | Eligible wallets contribute to one purchase at the same average entry price. |
| Creator purchase | 30-day linear vesting | Half of the creator’s allocation becomes available by day 15. |
| Creator fees | Milestones, $50,000 market cap | Fees accumulate until a qualifying observation reaches the target. |
| Fee split | 60% creator, 40% holders | Once unlocked, the split applies to accumulated and future net fees. |

Suppose you lock 500,000 $BUDGET under the example tiers and contribute 0.5 SOL. The pool fills to 2 SOL, so you contributed a quarter of the total. If the group receives 8 million tokens, your allocation is 2 million tokens before rounding. The creator’s separate purchase has its own schedule.

Thirty minutes after a successful launch, you can reclaim the $BUDGET you locked. Your allocation of the new token follows the delivery time in the pool terms. You can check both on the token page.

Now suppose 10 SOL in creator fees have accumulated when the market cap target is verified. With the default 5% platform fee, 9.50 SOL remains. At the next distribution the creator receives 5.70 SOL and the holder reserve receives 3.80 SOL. The holder payout uses balances of the newly launched token at the qualifying snapshot. A participant’s original percentage of the pool does not determine that payout.

## First purchase

The launch type controls who can join the initial purchase. Once the launch transaction completes, anyone can trade directly on Pump.fun, including other wallets in the same slot. BUDGET does not reserve the rest of the block.

### Holders

Participants lock $BUDGET to qualify for a shared purchase. The creator can define one to four levels. Each level sets the minimum amount of $BUDGET to lock and the maximum amount of SOL that wallet may contribute.

The [default levels](tiers.mjs) are editable for each launch.

| $BUDGET locked | Maximum contribution |
| ---: | ---: |
| 100,000 | 0.1 SOL |
| 500,000 | 0.5 SOL |
| 1,000,000 | 1 SOL |
| 5,000,000 | 2 SOL |

The program checks the mint and the amount actually deposited. The highest qualifying level sets the wallet’s limit, subject to the remaining room in the pool. If your tier allows 0.5 SOL and only 0.2 SOL remains, you can contribute up to 0.2 SOL.

$BUDGET serves as collateral for access. Participants pay for the purchase in SOL. The deposited $BUDGET stays in program custody during the lock, so it cannot qualify a second wallet at the same time.

### Invite

The creator specifies which Solana addresses may contribute and sets the contribution limit. Each invited participant connects the listed wallet and deposits SOL directly into the pool. The creator never receives those deposits in their personal wallet.

An invitation grants access to the pool. The amount a wallet contributes determines its allocation. Invited wallets do not need a $BUDGET deposit.

### Public

Public launches have no shared funding window or $BUDGET requirement. The creator can include a purchase in the launch transaction or launch without buying. The creator can still choose a fee rule and, if buying, a release schedule.

### Filling the pool

For Invite and Holders, the creator registers a plan before participants contribute. The standard flow gives the creator 24 hours to complete the launch. The minimum raise is the smallest of 0.1 SOL, the wallet limit and pool capacity. The deadline and amounts appear in the launch terms.

When enough SOL has been contributed, the creator can authorize issuance. The purchase uses the actual amount raised. Each participant receives a proportional allocation from the tokens bought for the group.

```text
participant allocation = group tokens × participant SOL / total group SOL
```

Before issuance, [the quote calculation](first-purchase.mjs) reads Pump’s Global and FeeConfig accounts and estimates output for the combined purchase. It accounts for the upper bound on the creation-slot tax. A tax above 1% stops the launch flow. The default minimum tokens per SOL uses 97% of the adjusted estimate. The launch transaction checks the signed minimum and tax ceiling.

### Delivery and refunds

- **Successful launch.** The creator chooses immediate or delayed delivery. Once eligible, positions can be delivered in batches. If automatic delivery stalls, connect the wallet that contributed and select **Claim** on the token page.
- **Cancelled or expired pool.** Reopen the pool with the wallet that deposited and request a refund. A completed purchase cannot be reversed through this path.
- **Return of collateral.** A successful Holders launch has a separate 30-minute timer for reclaiming $BUDGET. Claiming the new token and recovering collateral are independent actions.

The [recovery utility](refund.mjs) can prepare an unsigned refund, collateral withdrawal or claim for a participant with an existing position. It checks the configured program and reads the participant’s account before preparing the transaction.

## Creator tokens

**Dev buy** is optional. If the creator buys, the chosen terms apply to that purchase. They leave participants’ allocations untouched. A creator’s later purchases on the open market are outside the launch schedule.

| Choice | When the creator can access the tokens |
| --- | --- |
| Unlocked | The purchase goes to the creator wallet at launch. |
| Time lock | The entire purchase becomes claimable when the lock expires. |
| Linear vesting | The claimable amount increases continuously from launch through the end of the schedule. |
| Earn by milestones | Migration and verified market cap stages release portions of the purchase. |
| Burn | A chosen percentage is destroyed at launch. The remainder goes to the creator wallet. |

### Time lock and vesting

For a creator purchase of 120,000 tokens over 30 days, the cumulative amounts available under each schedule are shown below.

| Time since launch | Time lock | Linear vesting |
| --- | ---: | ---: |
| At launch | 0 | 0 |
| Day 5 | 0 | 20,000 |
| Day 15 | 0 | 60,000 |
| Day 30 | 120,000 | 120,000 |

A creator who claims 20,000 vested tokens on day 5 can claim another 40,000 on day 15. Earlier claims count toward the cumulative total.

### Earn by milestones

After migration to PumpSwap, the first qualifying stage releases 10% of the creator purchase. The creator sets four increasing market cap targets for the remaining stages. These bring the cumulative amount unlocked to 25%, 50%, 75% and finally 100%.

The standard token-release schedule requires the market to sustain a qualifying level for five minutes with at least $5,000 in liquidity. The creator can leave unearned tokens locked or specify a deadline to burn the remainder.

**The fee milestone has a different trigger.** New fee rules unlock on the first qualifying observation. The five-minute period above applies to unlocking the creator’s purchased tokens.

### Partial or full burn

A 25% burn on a purchase of 4,000 tokens destroys 1,000 and sends 3,000 to the creator. A 100% burn destroys the whole creator purchase. This is a one-time action at issuance. A later buyback can also burn tokens, using fees collected after trading begins.

## Creator fees

Pump creator fees are the source of payouts. The default BUDGET platform share is 5% of the creator fees distributed through the treasury. It does not apply to trading volume, participants’ SOL deposits or the value of the creator purchase.

With 1 SOL in gross creator fees, the platform receives 0.05 SOL and the selected rule governs 0.95 SOL. If the token generates no creator fees, there is nothing new to distribute or set aside for buybacks. Previously funded reserves can still have a balance.

| Rule | When the creator earns | Available destinations |
| --- | --- | --- |
| **Milestones** | After a verified market cap target | Creator, Wallet, Holders, Buy & burn, Buy & lock |
| **Limit** | Until cumulative earnings reach the lifetime cap | Creator, Wallet, Holders, Buy & burn, Buy & lock |
| **Zero** | Never | Holders, Buy & burn, Buy & lock |
| **Sharing** | A fixed percentage of each eligible distribution | Wallet, Holders, Buy & burn, Buy & lock |

**Creator** selects the connected creator wallet for the full eligible net amount. **Wallet** opens an address field for a separate recipient. When splitting fees, **Your share** is the percentage the creator keeps after the platform deduction.

### Milestones

The creator sets a target in USD. New launches accumulate fees while the target is pending. The first verified market cap observation at or above the target with sufficient liquidity unlocks the accumulated balance. A later drop does not reverse that decision.

Consider a target of $50,000 with a $5,000 liquidity floor.

| Observed market cap | Liquidity | Result |
| ---: | ---: | --- |
| $42,000 | $7,000 | The treasury keeps accumulating fees. |
| $51,000 | $4,000 | The liquidity requirement is still unmet. |
| $52,000 | $7,000 | The target qualifies. The next distribution includes all pending fees. |
| $46,000 | $6,000 | The rule stays unlocked. |

A chart can briefly cross the target between observations. The program uses verified readings, so a chart alone cannot establish that the fees unlocked. The creator must keep up with the seven-day check-in while waiting for the target.

### Limit

The cap tracks cumulative creator payouts in SOL. The program compares the creator’s calculated share with the amount still available under the cap. The other destination keeps its normal share of the distribution that reaches the cap.

Suppose the lifetime limit is 5 SOL and the creator has received 4.90 SOL. The next distribution has 1 SOL in gross fees and a 60% creator share, with the remainder assigned to a wallet.

| Destination | SOL | Calculation |
| --- | ---: | --- |
| Platform | 0.05 | 5% of the gross fees |
| Creator | 0.10 | The last 0.10 SOL available under the cap |
| Other wallet | 0.38 | 40% of the 0.95 SOL net amount |
| Retained for this mint | 0.47 | The unused part of the creator’s 0.57 SOL share |

The creator has now earned 5 SOL. All later net fees stay in the treasury under this mint. The current program has no withdrawal instruction for retained funds. The cap covers earnings through this rule. Personal trading activity falls outside it.

### Zero

The creator receives no creator fees. The full net amount goes to one of three destinations.

- **Holders** credits the reserve for eligible holders of the launched token. Payments are proportional to balances at the approved snapshot.
- **Buy & burn** accumulates SOL to buy the launched token on its market and permanently destroy the tokens purchased.
- **Buy & lock** uses the same purchase process and keeps the purchased tokens permanently locked. They remain part of the supply.

The initial BUDGET mint has a separate reserve configuration. It retains 100% of gross creator fees in the treasury, without a platform transfer or a payout to another destination. This special configuration is available to the designated launch wallet during setup.

### Sharing

Choose a fixed creator percentage from 0.01% to 99.99%. Enter a separate public wallet address or select holders or a buyback for the remainder. A wallet receiving a share of fees does not need an invitation to the first purchase.

For a 60% creator share, each distribution follows the same calculation.

| Gross fees | Platform | Creator | Other destination |
| ---: | ---: | ---: | ---: |
| 1 SOL | 0.05 SOL | 0.57 SOL | 0.38 SOL |
| 5 SOL | 0.25 SOL | 2.85 SOL | 1.90 SOL |
| 10 SOL | 0.50 SOL | 5.70 SOL | 3.80 SOL |

## Treasury accounting

New SOL launches share one program-controlled collection address. Each mint has a separate ledger. The collection address is derived from the deployed program ID and `budget-treasury-v2`. The mint record is derived from `budget` and the mint address.

1. **Issue.** The Pump sharing configuration names the treasury as its sole recipient at 10,000 basis points. The ordinary authority to edit the split is revoked.
2. **Collect.** The collection instruction measures how much SOL arrived during the Pump distribution. It credits exactly that increase to the mint and updates the treasury total in the same transaction.
3. **Distribute.** The program checks the mint’s available balance and applies its fee rule. A failed transaction rolls back both transfers and accounting changes.
4. **Reconcile.** The shared balance includes available and retained amounts. Rent and unassigned transfers must be accounted for separately.

If token A has 3 SOL credited and token B has 7 SOL, the shared address contains 10 SOL of credits. Token A can use at most its own 3 SOL. Its payout cannot draw from token B’s balance. A token’s creator purchase, locked collateral and repurchased tokens use separate token accounts for their respective mints.

A direct third-party Pump distribution can reach the address outside the normal collection instruction. It stays unassigned until two independent witnesses verify the finalized distribution. A receipt tied to its signature prevents the same transfer from being credited twice. The [treasury guide](ops/SHARED-TREASURY.md) describes the evidence and the manual reconciliation path.

The platform’s operating wallet receives its own fee separately. Authority to sign a platform payment does not grant withdrawal rights over participant deposits or mint balances. The program upgrade authority is a separate role. An upgrade can change how the program behaves.

## Check-ins and holder payouts

### Seven-day check-in

When the creator earns a positive share, the seven-day deadline starts at treasury activation. The creator can open **My tokens**, select the launch and sign **Check in**. A confirmed check-in starts a new seven-day period using network time. Opening the site, refreshing the dashboard and trading do not reset the clock.

Missing the deadline permanently ends creator payouts. Future distributable net fees go to that token’s holder reserve. This is the community takeover rule, or **CTO**. It changes the fee recipient. Ownership of the token, control of the market and access to the creator wallet stay unchanged. Previously retained amounts remain retained.

### Who receives a distribution

The holder reserve can receive fees directly through a selected payout rule or after a missed check-in. Eligibility depends on balances of the **launched token**. The $BUDGET lock used to join a Holders pool serves a different purpose.

Balances are aggregated by owner. The calculation excludes the known creator address, empty balances, pool and escrow addresses, and other off-curve owners. A custodian counts as one owner. A separate wallet controlled by the creator can qualify because the program cannot establish every relationship between wallets.

### When a round starts

The reserve is checked at **00:00, 06:00, 12:00 and 18:00 UTC**. A round requires at least 1 SOL credited before the boundary, after previous payouts. Smaller balances carry forward.

For example, if there is 0.90 SOL at 06:00 and another 0.20 SOL arrives at 06:05, the first opportunity to distribute 1.10 SOL is the noon window. Balances for the recipients come from a finalized snapshot within that window.

Two independent witnesses must approve the same snapshot. They verify the eligible wallets and amounts against the same finalized slot. The operator sends up to 16 transfers per transaction. Recipients do not need to sign. If a round stops midway, it resumes from its confirmed position. The [holder guide](HOLDERS.md) covers rounding, witness responsibilities and recovery.

## Buybacks

Buybacks use the SOL assigned to a token’s buyback reserve. Sharing, Milestones and Zero allocate the remainder of the selected fee rule. Limit uses a market-dependent creator share bounded by the creator’s chosen percentage and remaining lifetime allowance.

The [keeper](keeper.mjs) is the background service that submits eligible transactions. It checks for a verified purchase route and a reserve of at least 0.1 SOL. Successive purchases must be at least 60 seconds apart. Each purchase is bounded by the smallest of three amounts.

| Constraint | Example |
| --- | ---: |
| Remaining buyback reserve | 0.80 SOL |
| Per-purchase maximum | 0.50 SOL |
| 0.5% of 60 SOL in real market reserves | 0.30 SOL |

In this example the next purchase can spend up to 0.30 SOL. An unavailable quote, insufficient liquidity or an execution price outside the signed limit can delay the purchase. The chosen burn or permanent lock applies to the tokens acquired by the buyback.

## Creating a launch

1. **Token.** Enter a name and ticker. Add the description and an image, or supply a suitable HTTPS metadata URI. The preview shows the chosen image and ticker. Uploaded images can be PNG, JPEG or WebP up to 1 MB. Uploaded metadata may be public before the token is issued.
2. **Launch type.** Choose Public, Invite or Holders. For a group purchase, check capacity, contribution limits, the deadline and delivery timing. Set the optional creator purchase and its release terms.
3. **Fees.** Choose the rule, creator percentage where applicable, and destination. Review the payout example and verify the complete recipient address before signing. A full creator payout under Milestones or Limit uses the connected creator wallet.
4. **Review.** Check the mint, wallets, SOL amounts, minimum purchase output and costs. For a pool, register the plan, wait for participants to contribute and then authorize issuance. Public launches can proceed without a funding round.

### Wallet prompts and issuance

The wallet flow uses a single-use message to authorize a draft. The challenge expires after three minutes and binds the draft to its network, program, origin and mint. The browser keeps the new mint signer as a non-exportable key in IndexedDB until confirmed issuance. Clearing browser storage before issuance can require a new draft.

Preparing the plan or creating and extending an address lookup table can require separate signatures and account rent. In the final launch transaction, token creation, fee setup and the optional first purchase succeed or fail together. If the selected instructions do not fit the versioned transaction or simulation fails, the launch stops.

If a tab closes after submission, [receipt recovery](receipts.mjs) checks the recorded signature and message digest against the finalized transaction. Check the existing receipt before starting again.

An existing Pump token has already had its first purchase. A compatible import can establish a fee route going forward, but earlier fees may have reached other recipients. The original launch history remains unchanged.

## Verifying a launch

Find the token by its full mint address. Open **Commitment passport** on the token page and use **Verify** to refresh the evidence. A result in Explore alone tells you that a market was found.

| Check | What to look for |
| --- | --- |
| Mint and creator | The exact mint and creator wallet associated with the launch |
| Program and treasury | The deployed program identity, upgrade authority and collection address |
| Mint ledger | The record that accounts for fees attributed to this mint |
| Recipient lock | A single treasury recipient at 100% and revoked Pump sharing administration |
| Atomic issue | A matching launch receipt for the original configuration |
| Creator commitments | The purchase schedule, earnings ceiling, amount paid and check-in deadline where applicable |
| Holder round | The reserve, snapshot slot and progress through the approved recipient list |

The [passport code](passport.mjs) compares the recorded terms with available chain evidence. Use **Export** for a JSON copy of the token record. The **Developer** link opens the creator’s history in the registry, including observed launches, payouts, locked amounts and releases. Two addresses can publicly link their profiles by signing the same message. The link documents control of both addresses at signing time.

### Managing a launch

Open **My tokens** with the creator wallet and select the mint. Check the amount still pending at Pump, the amount collected into the treasury and the amount already paid. Collection moves pending fees to the ledger. Distribution applies the signed terms to the eligible balance. A pending milestone, an empty ledger or a completed lifetime cap can explain why a creator receives nothing on a given run.

## Markets and orders

Explore lists Solana markets and accepts full mint addresses. The token page combines estimated USD market cap, volume, recent trades and wallet activity. **Live** indicates a connected feed. **Snapshot** shows the last available data.

The built-in chart combines historical candles with confirmed trades. It estimates historical market cap using inferred supply. Gaps in the source data, different supply estimates and different candle boundaries can produce differences from DEX Screener. The [market observation code](src/market.rs) handles the inputs used by the program independently from the chart.

The external market terminal submits Solana mainnet orders. Enter SOL for a buy or tokens for a sale. Check the mint, side, input amount, minimum output and slippage. Quotes expire after 20 seconds. A market moving outside the selected tolerance can cause execution to fail.

The [transaction configuration](fee-policy.js) adds a 0.001 SOL Jito tip and a 0.0001 SOL priority fee to transactions using that policy. Base fees and account rent are separate. The submission service sends identical signed bytes to multiple regions. An acceptance response precedes network finalization. Check the signature before retrying.

## Running the project

The repository uses Node.js 24, npm and stable Rust. Run the following commands from the repository root on Linux.

```sh
npm ci
cargo build --locked
npm run build
npm start
```

On Windows, the PowerShell build script places the native executable where the server expects it and builds the browser bundle.

```powershell
npm ci
& ./build.ps1
npm start
```

Open [127.0.0.1:4187](http://127.0.0.1:4187/). The default server binds to loopback. Change `PORT` for a separate instance. After editing the browser source, run `npm run build`. Registered purchase plans also require the Solana program binaries and Python environment described in the [development guide](DEVELOPMENT.md).

The default server shows live markets. BUDGET launches appear automatically after the server verifies a signed launch, its finalized receipt, the deployed program and the treasury route. Unissued drafts stay out of the public directory. The external market terminal can still request mainnet signatures. Wallet-backed issuance requires a matching deployment and the service configuration in the [operator guide](ops/README.md). Keep keys, credentials and runtime databases outside Git.

### Repository map

| Source | Responsibility |
| --- | --- |
| [Launch form](ui.js) and [compatibility rules](compatibility.mjs) | Validate selections and build the launch preview. |
| [First purchase](first-purchase.mjs) and [launch plan](deployment.mjs) | Calculate purchase bounds and encode the selected terms. |
| [Launch instructions](chain.mjs) and [receipts](receipts.mjs) | Prepare issuance and reconcile a submitted transaction. |
| [Program rules](src/lib.rs) and [deployment](src/deployment.rs) | Apply payout conditions, allocation, delivery, vesting and buyback rules. |
| [Shared treasury](src/treasury.rs) | Account for collection, assignment and retained funds by mint. |
| [Holder reserve](src/cto.rs), [snapshots](cto.mjs) and [witnesses](witness.mjs) | Calculate recipient lists and verify distribution rounds. |
| [Keeper](keeper.mjs) and [delivery](delivery.mjs) | Process eligible balances and deliver participant allocations. |
| [Registry](registry.mjs) and [passport](passport.mjs) | Preserve launch records and compare commitments with chain evidence. |

### Operating the services

The keeper is a separate process. Depending on configuration it can collect and distribute fees, submit market observations, process buybacks, deliver allocations and pay holders. A connected creator wallet remains responsible for launch authorization and check-ins.

Use an explicit mint list or select confirmed registry launches with `KEEPER_MINTS`. The operator configuration keeps submission disabled by default. The spending journal tracks up to 0.15 SOL over a rolling 24 hours for the configured operator and oracle together. Manual transfers, deployment and hosting are separate. Monitor both the last completed cycle and individual transaction outcomes.

- [Development guide](DEVELOPMENT.md) covers build dependencies, wallet flow, market feeds and compatibility with older launches.
- [Treasury guide](ops/SHARED-TREASURY.md) covers the initial BUDGET mint, shared balances and external distributions.
- [Holder guide](HOLDERS.md) covers eligibility, snapshots and interrupted payouts.
- [Operator guide](ops/README.md) covers signing services, limits and platform payments.
- [Deployment checklist](RELEASE-CHECK.md) covers artifact verification, independent review, backups and recovery.

## Why BUDGET

Solana’s original [Budget Program](https://github.com/solana-labs/solana/blob/v1.6.9/programs/budget/src/budget_expr.rs) let a payment wait for a condition such as a date or a signature. Solana [removed the program in 2021](https://github.com/solana-labs/solana/pull/17816). BUDGET is an independent project that applies the idea of conditional payments to the first purchase, creator allocations and fees on Pump.fun.
