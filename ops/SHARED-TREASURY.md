# SOL treasury and token balances

Each new SOL launch uses the same account derived from the seed `budget-treasury-v2` and the deployed program ID. Pump's locked sharing config must have this one recipient at 10,000 basis points. Existing launches keep their signed terms. Updating the website does not migrate them.

The treasury stores total credited lamports. Each mint's `budget` record stores its own spendable amount in `proposed` and its retained amount in `reserved`. V2 disables proposals and job reserves. Normal collection calls Pump, credits the balance delta to that mint and updates the aggregate in a single transaction. A distribution can debit only that credit. A failed transaction rolls back the accounting and transfers together. Exclude rent and unassigned transfers when reconciling the balance.

## Payout rules

The platform fee defaults to 5% of distributed creator fees. The percentages below apply to the rest. No fees means no payout or funded buyback. Operator transactions still cost SOL.

* **Sharing** sends the chosen share to the creator. Select Wallet and enter a different public address, or choose holders, buy and burn, or buy and lock.
* **Milestones** keeps all fees pending until the first qualifying market cap observation with sufficient liquidity. The next payout includes the full accumulation. Creator assigns all net fees to the signing creator. Wallet allows a split. A short crossing between observations can be missed.
* **Limit** caps lifetime creator earnings. The last payout still honors the other recipient’s fraction. The excess creator share and all subsequent net fees remain in the treasury. The current program has no instruction to withdraw those amounts.
* **Zero** pays the creator nothing. Choose eligible holders or either buyback route. The initial BUDGET reserve instead retains 100% of the gross amount with no platform transfer or distribution.

For creator-paying launches the existing seven-day check-in deadline still applies, including before a milestone. Expiration permanently redirects distributable net fees to the mint's holder reserve. Previously retained funds cannot be distributed. Each holder round requires two independent snapshot approvals. Delivery, repurchase and holder transfers use separate execution accounts. Token custody uses mint-specific token accounts controlled by the program. The SOL collection address cannot itself store different SPL token balances.

The platform's separate operating address receives the platform fee. Only its base wallet can sign manual payouts of the platform funds. That signature does not authorize treasury withdrawals. The deployed program's upgrade authority is a separate role. An upgrade can change how the program behaves. Rebuild, review and repin the release after any change.

## First BUDGET launch

1. Set the public dev wallet in `BUDGET_GENESIS_WALLET`. For bootstrap leave `BUDGET_MINT` and `BUDGET_DEV_WALLET` empty, with `REQUIRE_HOLDERS=no`. The other production checks still apply. Keep the bootstrap web service private.
2. **Before creating the token**, start `node ops/watch-budget.mjs PUBLIC_DEV_WALLET` with the same RPC environment and working directory as the server. Wait for the initial slot to be recorded in `data/budget-discovery.json`. Run only one watcher. Restart with the same command to resume.
3. Sign the initial BUDGET launch through this program using the same wallet. In Fees choose Zero and the BUDGET treasury reserve. A separate launch on Pump requires the owner to sign compatible fee setup. Detection alone never changes a token’s fee recipient.
4. The watcher records the first finalized matching Pump creation, including inner instructions. It checks the signing user and creator and stops on ambiguous same-slot launches. Preserve the file. Do not discard a failed first candidate to skip to a later token.
5. Set `BUDGET_DEV_WALLET` to that wallet, clear `BUDGET_GENESIS_WALLET`, set `REQUIRE_HOLDERS=yes` and optionally pin the same mint as `BUDGET_MINT`. Restart the web and keeper services. Both check the transaction, mint, signed owner, deployed identity and permanent reserve route. Run `node preflight.mjs --rpc --strict` before opening access.

## External Pump distributions

A direct third-party distribution to the treasury bypasses the program's collection instruction. Those SOL stay unassigned. For a single direct Pump SOL distribution both witnesses must independently verify the finalized transaction using `reviewDirectDistribution` in `ops/reconcile.mjs`. Compare the exact instruction and sign only the matching transaction. The receipt PDA is unique to the distribution signature. The program requires both witnesses and sufficient unassigned funds. This is a manual attestation path, not an on-chain proof of past transactions. Ambiguous, bundled or unrecognized deposits require separate review.

## Verification

Run `node tests/shared-treasury.mjs`, `node tests/launch-matrix.mjs --full` and `./bank/verify.ps1 -Cases shared` after building the local Solana VM. The last test covers an external distribution, receipt reuse and balance limits. See [release checks](../RELEASE-CHECK.md) and [operations](README.md) for dependencies.
