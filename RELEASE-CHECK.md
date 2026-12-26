# Deployment checklist

Use this checklist to identify a build, reproduce its checks and decide whether to enable signing. Keep deployment credentials, account keys and operator data outside the repository.

## Build verification

The development build referenced here used local signers. Its `budget.so` was 292,992 bytes with SHA-256 `b5ddfdd3a34dc39421d4b1a25605c17921e51786dc344d823cb94ef3af830f1c`. Build a new artifact with the intended authorities, review it and record its own digest.

The recorded verification covered seven Rust checks, the Node suite, 46 LiteSVM scenarios and five browser signing flows with simulated submission. The 408-case matrix combines three launch types, 17 fee rule and recipient combinations, and eight initial purchase configurations. Two additional loader checks exercise first-batch funding on the bonding curve and the migrated pool.

Additional cases covered holder payments, automated buy and burn, four mints sharing one treasury, selecting the next issuance from a developer wallet, milestone activation, excess funds above a lifetime cap, BUDGET reserve accumulation and crediting an external Pump distribution with two signatures.

These checks used no owner wallet and sent no transactions to mainnet. RPC checks of deployed programs and interfaces are read-only. The external market terminal has a separate mainnet order flow.

## Reproduce the checks

Start in the repository root with Node.js 24 and the dependencies in the [development guide](DEVELOPMENT.md). On Windows, install Rust, the platform tools, Chrome and Python with `solders==0.29.0`. Use the project package directory `.tools/vm-py` or configure `VM_PACKAGES`. Set `VM_PYTHON` if the Python executable is elsewhere.

```powershell
$env:Path="$HOME/.cargo/bin;$env:Path"
$env:CARGO_TARGET_DIR="$env:TEMP/budget-01a29b44"
cargo test --lib --locked
& ./build.ps1 -Sbf
node bank/restore.mjs
node --test tests/*.test.mjs
node tests/shared-treasury.mjs
node tests/launch-matrix.mjs --full
& ./bank/verify.ps1
& ./bank/verify.ps1 -Browser
node preflight.mjs --rpc --strict
```

Strict preflight returns a nonzero exit code when required settings are missing. Review each finding before enabling any signing service.

For creation and payout flows, run `node server.mjs` with `TEST_DB=yes`, `MODE=sandbox` and `PORT=39471`. In another shell with the same settings, run `node tests/dashboard.mjs`, `node tests/holders-ui.mjs` and `node tests/ui.mjs`. These scripts write to the isolated database. For layout checks on port 4195, use `tests/desktop.mjs`, `tests/discovery.mjs` and `tests/studio.mjs`.

## Before enabling transactions

1. **Identify the deployment.** Configure separate public addresses for `PROGRAM_ID`, `PLATFORM`, `ORACLE` and `OPERATOR`. Set distinct `CTO_SNAPSHOT_A` and `CTO_SNAPSHOT_B` public keys at compile time. Exclude development identities. Repeat all checks on the final artifact. Verify the authority and the signer policies independently of preflight's byte comparison.
2. **Configure the web service.** Set `PUBLIC_ORIGIN` to the exact HTTPS origin. Keep the server on loopback. Have the reverse proxy overwrite `Host` and `X-Real-IP`, limit connections and support server-sent events. Keep `HELIUS_KEY` server-side. Configure `PINATA_JWT` or provide persistent HTTPS metadata. For Holders, verify the six-decimal BUDGET mint and follow the [first-mint procedure](ops/SHARED-TREASURY.md).
3. **Provision signers.** The `SIGNER_MODULE` method `sign(messageBytes, context)` and independent `CTO_MODULE_A` and `CTO_MODULE_B` methods `attest(messageBytes, request)` each return a 64-byte signature. Follow [witness.mjs](witness.mjs). Each witness needs its own trusted configuration, signer and exact-slot archive. Reconcile the full account set with supply. `minContextSlot` only sets a lower bound. Stop a round when historical data cannot be verified.
4. **Check authority and review.** Set `RELEASE_SHA256` to the reviewed digest and `UPGRADE_AUTHORITY` to the expected address or `immutable`. Independently review the program, authority changes and external services. Verify wallet confirmation, Jito submission and finalization in a controlled environment with authorized wallets. The build checks cannot certify these services.
5. **Set execution limits.** Configure `KEEPER_DAILY_TX_LIMIT` and `KEEPER_DAILY_LAMPORTS`. Monitor balances, errors and `data/keeper-health.json`. A completed cycle may include failed payouts. `KEEPER_MINTS` accepts explicit mints, `buybacks` or `launches`. The latter selects signed launches with confirmed issuance in the registry. Run one keeper. Keep `KEEPER_SEND`, `KEEPER_DELIVERY` and `KEEPER_CTO` disabled until the deployment and spending are authorized.
6. **Protect the registry.** Use a single writer for `data/wallet.sqlite`. The initial import leaves the old `wallet.json` intact. Reconcile outstanding operations in `data/operator.sqlite` before retrying after an RPC interruption. Use `node registry.mjs` for backups. Pause writes and the keeper for a consistent copy, including `data/cto`, uploaded images and wallet-link proofs. Store copies off the server. Restore into a clean directory with processes stopped. Do not overlay an old WAL. Reconcile database state, slots and pending signatures before restarting payouts.
7. **Verify service health.** Check `/healthz` and run strict preflight again. Confirm the signer and keeper are ready separately. Review [operations](ops/README.md) before exposing the public endpoint.

## Reference material

- [Original Solana Budget program](https://github.com/solana-labs/solana/blob/v1.6.9/programs/budget/src/budget_expr.rs) and [its removal](https://github.com/solana-labs/solana/pull/17816)
- [Pump creator fee sharing](https://github.com/pump-fun/pump-public-docs/blob/main/docs/instructions/CREATOR_FEE_SHARING.md)
- [Jito transaction submission](https://docs.jito.wtf/lowlatencytxnsend/)
- [Solana account snapshots](https://solana.com/docs/rpc/http/getprogramaccounts)
