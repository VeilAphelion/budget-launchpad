# Development guide

## Build and run

Use Node.js 24, npm and stable Rust. From the project root on Linux, run

```sh
npm ci
cargo build --locked
cargo test --lib --locked
npm run build
npm test
MODE=markets PORT=4187 node server.mjs
```

On Windows, use PowerShell. The build script places the native engine in the project root. Its temporary Cargo target directory avoids Windows linker issues with non-ASCII paths.

```powershell
npm ci
& ./build.ps1
node --test tests/*.test.mjs
$env:MODE = 'markets'
$env:PORT = '4187'
node server.mjs
```

Open [the local site](http://127.0.0.1:4187/). The server binds to loopback. The default port is 4187. Use `PORT=4195` for a separate layout preview. Rebuild the browser bundle after editing [ui.js](ui.js) with `node build.mjs`.

Use [.env.example](.env.example) as a configuration reference. Keep secrets and runtime files out of Git. Use `node --env-file=.env.local server.mjs` to load your own settings. External market orders can use real SOL in every mode. Do not approve a wallet transaction when exercising an offline flow.

### Execution modes

| Mode | Launch behavior | Storage |
| --- | --- | --- |
| `markets` (default) | Public market data. Issuance is unavailable until the deployed program is configured. | No launch fixtures |
| `TEST_DB=yes` with `MODE=sandbox` | Isolated browser checks with local identities and balances. | Separate QA registry and VM journal |
| `wallet` | Requires a matching deployment, verified authorities, service configuration and user signatures. | `data/wallet.sqlite` |

The wallet registry imports its legacy `wallet.json` on first use. Keep one writer per registry. For browser scenarios that change launch state, use a separate server with `TEST_DB=yes`. See [deployment checks](RELEASE-CHECK.md) for the full matrix.

### Native engine and Solana VM

A local launch without a registered plan uses the native Rust engine and `State::apply`. The example market uses a simplified curve, a 1% creator fee, a SOL price of $150, illustrative 24-hour figures and a modeled PumpSwap transition at 115 virtual SOL. Never fund development identities.

Registered plans use [lab.mjs](lab.mjs) and [bank/vm.py](bank/vm.py) to run Pump, Pump Fees, PumpSwap and BUDGET in LiteSVM. The VM clock follows the host. The local journal at `data/bank.jsonl` allows replay with blockhash expiry disabled in that environment. Preserve the VM dependencies, binaries, snapshot and journal together. Simulation can omit signature verification. Execution requires the appropriate signatures.

Install Python with `solders==0.29.0` and configure `VM_PYTHON` and `VM_PACKAGES` if needed. The Windows SBF build uses [Anza platform tools v1.59](https://github.com/anza-xyz/platform-tools/releases/tag/v1.59) under `.tools`, Rust GNU/gnullvm libraries, WinLibs GCC and the [Windows linker adapters](windows). Run `./build.ps1 -Sbf` to produce `budget.so`. The program binaries are excluded from Git. Use `node bank/restore.mjs` with [bank/snapshot.json](bank/snapshot.json) and require the recorded digests to match. Reproduce the intended build with the [Solana deployment toolchain](https://solana.com/docs/programs/deploying) before publishing it.

## Create a launch

Open `/#create` and complete **Token → Launch type → Fees**. Review the first purchase, creator token schedule and recipients. Cancel or press Escape to edit the draft. Confirming a local launch uses development balances. In wallet mode, signing a draft or creating a pool is separate from authorizing issuance.

### First purchase and delivery

**Public** allows normal trading once the market opens. A creator purchase can be part of the launch transaction. **Invite** and **Holders** allow a group to pool SOL before issuance. The invitation list or BUDGET collateral determines who can contribute. These conditions apply to the pool only.

The standard shared plan has a 24-hour funding window from review. It requires at least one participant and 0.1 SOL or the smaller configured limit. A participant can reclaim an eligible unspent contribution after expiry. Holders can reclaim BUDGET collateral independently after the configured delay, normally 30 minutes after launch.

For example, deposit 0.1 SOL as the first member of an eligible pool, switch to the creator, issue the token and wait for delivery. Each member receives a share proportional to the SOL contributed. The creator purchase, collateral and group allocations are tracked separately.

The server obtains Global and FeeConfig from the snapshot or RPC. The Pump SDK estimates a combined fill for the full pool and creator purchase. The default minimum tokens per SOL uses 97% of the estimate after accounting for the upper bound on first-block tax. The launch stops if the tax exceeds 1%. The program enforces the signed minimum and tax limit even if the actual pool size differs from the estimate.

Local delivery runs about every three seconds while the server is running, including when a tab closes. In wallet mode, a separate keeper finds eligible positions with `getProgramAccounts`. Instruction 16 checks the position, associated token account, unlock time and previous delivery. The recipient does not have to sign a delivery. **Claim** remains available as a manual fallback.

### Wallet authorization

A wallet must support `signMessage` and versioned `signTransaction`. The browser checks `window.phantom.solana` or `window.solana`. The single-use draft challenge expires in 180 seconds and binds the origin, network, genesis, program, mint and cost. Check the recipient addresses and terms before signing.

The browser stores the new mint signer as a non-exportable CryptoKey in IndexedDB and removes it after confirmed issuance. Clearing browser storage before issuance may require a new draft. Use a persistent HTTPS metadata URI of up to 200 characters or configure `PINATA_JWT` for [Pinata uploads](https://docs.pinata.cloud/api-reference/endpoint/upload-a-file). Uploaded PNG, JPEG or WebP images can be up to 1 MB. Uploaded metadata may become public before issuance.

The owner and mint sign plan registration before contributions or approvals. Preparing or extending a wallet-managed address lookup table can require separate confirmations and rent. Closing it after deactivation is manual.

### Issuance and verification

The server simulates a [versioned transaction](https://solana.com/docs/core/transactions) within the 1,232-byte size limit. It combines `create_v2`, initialization of the mint's [program-derived account](https://solana.com/docs/core/pda) using `budget` and the mint, sharing configuration, `update_fee_shares_v2`, revocation of the sharing administrator and any applicable purchase or plan instructions. If the selected combination cannot be prepared atomically, issuance stops.

Finalization checks the signed message digest, deployed program data against the reviewed artifact, owner, mint, rule, fee recipient, curve or pool, and slot context. An upgrade authority can change future program behavior. Recheck deployment identity after an upgrade.

Existing SOL-quoted Token-2022 launches with the original creator and no sharing configuration use a staged import. Fees accrued before configuration may still reach earlier recipients. See [Pump creator fee sharing](https://github.com/pump-fun/pump-public-docs/blob/main/docs/instructions/CREATOR_FEE_SHARING.md) and [compatibility.mjs](compatibility.mjs).

New launches use SOL quotes. The operator template sets `BUDGET_RAW=0`. An optional client payment in older flows does not impose a universal fee on direct program calls. Follow the [first-mint instructions](ops/SHARED-TREASURY.md) to bind the six-decimal BUDGET token for Holders.

## Treasury and fee rules

A new SOL launch permanently assigns 10,000 basis points of Pump creator fees to the shared treasury derived from `budget-treasury-v2` and the program ID. Each mint has its own ledger. Collection credits the change in balance for that mint in the same transaction. The platform payout account is separate.

After migration, wait for the canonical pool. The collection flow uses `transfer_creator_fees_to_pump_v2` where required and `distribute_creator_fees_v2`. The caller pays transaction costs. See [treasury accounting](ops/SHARED-TREASURY.md) for third-party distributions and unassigned deposits.

- **Sharing** applies a fixed creator percentage after the platform deduction. For 10 SOL of distributed fees at 5% platform and 60% creator share, the platform receives 0.50 SOL, the creator receives 5.70 SOL and the selected destination receives 3.80 SOL.
- **Milestones** accumulates the full amount until a qualifying verified market cap and liquidity observation. The first qualifying observation unlocks the accumulation. There is no five-minute timer. A later dip does not reverse that unlock. Crossings between observations can be missed.
- **Limit** caps cumulative creator earnings. The other recipient keeps their fraction of the final distribution that reaches the cap. Excess creator earnings and subsequent net fees remain in the treasury without a withdrawal instruction.
- **Zero** assigns no creator share. Eligible holders, buy and burn, or buy and lock receive the remainder. The special BUDGET reserve launch retains all gross fees without a platform transfer.

Where available, **Creator** refers to the signing creator. **Wallet** accepts another public address. A positive creator share requires a signed `heartbeat` within 604,800 seconds of initialization or the previous check-in. Missing the deadline permanently redirects distributable net fees to holders, including before a milestone. Trading and page visits do not count. See [holder distributions](HOLDERS.md).

### Observations and buybacks

The program checks Pyth SOL/USD freshness and confidence, mint supply, reserves and required liquidity. A milestone example uses a $5,000 liquidity floor. Older sustained-price rules use consecutive observations 30–90 seconds apart. A gap resets a pending series. Reached levels stay unlocked.

Fixed remainder routes 3 and 4 can accrue a buyback reserve in Sharing, Milestones and Zero without a fresh swap quote. Limit uses dynamic routes 1 and 2. Execution requires a verified quote and liquidity. An empty fee balance cannot fund a purchase.

A buyback requires at least 0.1 SOL in reserve. Each purchase is bounded by the available reserve, 0.5 SOL and the market's real SOL reserves divided by 200, rounded down. Purchases are at least 60 seconds apart. The 3% price tolerance preserves any stricter original constraint. The last buy timestamp uses the legacy `takeoverAt` field.

### Keeper

Run `node --env-file=.env.local keeper.mjs` for a dry pass with a configured wallet environment. Set `PROGRAM_ID`, `OPERATOR`, `SIGNER_MODULE` and `KEEPER_MINTS`. The mint scope can be an explicit list, `buybacks` or `launches`. Transaction submission requires `KEEPER_SEND=enabled`. Position delivery and holder rounds also require their respective `KEEPER_DELIVERY` and `KEEPER_CTO` flags.

The keeper can collect fees, run payouts, submit observations, execute buybacks and deliver tokens or holder payments. A delivery pass handles up to five recipients per mint, with confirmations and a 12-second pause between passes. Launches, refunds, votes, creator claims and collateral recovery still require their own actions.

The example budget is 0.15 SOL over a rolling 24 hours for automation. Deployment, manual transfers and hosting are separate costs. See [operations](ops/README.md) for enforcement, recovery and health monitoring.

## Market data and orders

| Route | Purpose |
| --- | --- |
| `/#index` | Recent Solana pairs ranked by volume. Search by full mint and press Enter to resolve a market. |
| `/#index/local` | Launches in the current registry. |
| `/#market/<mint>` | External SOL market data and wallet orders on mainnet. |

Discovery refreshes about once a minute using [DEX Screener](https://docs.dexscreener.com/api/reference). A listing does not establish token authenticity. Check the mint and canonical SOL market.

The chart estimates USD market cap from [GeckoTerminal OHLCV](https://docs.coingecko.com/reference/pool-ohlcv-contract-address) and inferred current supply. [Solana transaction logs](https://solana.com/docs/rpc/websocket/logssubscribe) supplement the history. Candle boundaries use UTC. Empty intervals are omitted. Historical supply changes and SOL/USD conversions can cause discrepancies. The contract never uses the chart to authorize payouts. Use the wheel to zoom and drag to pan.

Buy amounts are in SOL and sell amounts in tokens. Quotes expire in 20 seconds and slippage is capped at 10%. The order flow checks the canonical market, six-decimal mint, token extensions, freeze authority and associated accounts. Trading may be unavailable during migration. PumpSwap can require a wrapped SOL account.

The server uses `HELIUS_KEY` for RPC and [simulation](https://solana.com/docs/rpc/http/simulatetransaction). The browser wallet signs a transaction with minimum output checked against the simulated trade event. A one-use ticket binds the prepared order. After a server restart, prepare a fresh order.

[Jito submission](https://docs.jito.wtf/lowlatencytxnsend/) sends identical signed bytes to eight regions and accepts the first matching response. The server checks finality separately through its Solana RPC. Vision gRPC provides transaction notifications. The configured 0.001 SOL tip and 0.0001 SOL priority fee are in addition to the base fee and any account rent, including lookup table costs. These costs can exceed the proceeds of a small sale. Verify the signature before retrying.

## Compatibility and records

Earlier program versions supported salary payments without debt, job reserves with acceptance hashes and time limits, and batch approvals by a quorum of one to five signers. The first approval fixes the amount. A worker can cancel early under the signed conditions and anyone can cancel after expiry. There is no arbitration mechanism. V2 disables job reserves and proposals.

Legacy fixed-price redemption burns Token-2022 tokens in return for reserved SOL. It depends on willing sellers and can leave SOL unused. A zero creator payout only constrains direct fee payments. It cannot prevent trading through a different address. Preserve nonces, accrued amounts, rounding remainders, rent and reserves when reconciling older records.

Local history hashes cannot establish an independent audit trail. The recent account view covers up to 20 transactions. Use an independent indexer for a complete archive. Respect upstream RPC and proxy rate limits.

## Additional checks

- `node tests/choices.mjs` covers creation choices at three viewport widths. `node tests/markets.mjs` covers market navigation. Use a preview server on port 4195.
- `node tests/lab.mjs` exercises the local VM against the server selected by `PORT`. Use a separate database.
- `node tests/fixtures.mjs` checks the external program fixtures. The [VM report](bank/report.json) records a previous run.
- [Order](tests/orders.mjs), [ticket](tests/ticket.mjs), [live data](tests/real-time.mjs) and [terminal](tests/terminal.mjs) scenarios cover the market flow. Check each script's server and RPC requirements before running it.
- For accelerated buyback checks, run `node tests/auto-buyback.mjs` in a separate process with `PORT=39472`, `TEST_DB=yes` and `FAST_LAB=yes`. The clock change is confined to that process.

## Background and design

The name refers to Solana's original [Budget Program](https://github.com/solana-labs/solana/pull/17816), removed in 2021. The BUDGET launchpad has its own program and launch rules.

Early visual references included [rabbit](https://www.rabbit.tech/), [Teenage Engineering EP–133](https://teenage.engineering/products/ep-133) and [Uniswap Explore](https://app.uniswap.org/explore/tokens). The original terminal artwork used ImageGen. Local assets include Fontsource Space Grotesk and IBM Plex Mono, plus Lucide icons.
