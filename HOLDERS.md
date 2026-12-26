# Holder distributions

A launch can route fees to eligible holders directly. A second path, community takeover (CTO), applies when a creator with a positive fee share misses the seven-day check-in deadline. Both paths use the mint's holder reserve.

## Creator check-in

The seven-day clock starts when the treasury is activated. Each confirmed creator check-in resets it using Solana time. Trading or leaving a browser tab open has no effect. Launches with a zero creator share have no check-in deadline.

Until the deadline, the original fee rule applies with no additional withholding. At expiry the program stops creator payouts and rejects late check-ins. This change is permanent. Distributable fees after the platform share go to holders, even if the original rule named another recipient or funded a buyback. Existing obligations and permanently retained funds stay in place.

The keeper collects fees through Pump and calls `run`. Anyone can submit a distribution. The first positive net allocation creates a program-owned account derived from `cto` and the mint. The caller covers the network fee and any missing rent for 208 bytes. Use `getMinimumBalanceForRentExemption(208)` to estimate rent. Neither rent nor unsolicited transfers count toward payouts.

## When a round can begin

The program checks four boundaries each day at **00:00, 06:00, 12:00 and 18:00 UTC**. The amount available for a new round is the sum credited to the holder reserve strictly before the boundary, less payments already made. Uncollected Pump fees and amounts still in the main treasury do not count.

- **At least 1 SOL** qualifies the entire available amount for a round.
- **Below 1 SOL**, the balance rolls forward without requesting a snapshot.
- **Exactly on the boundary**, a new deposit first counts at the next boundary.

On the first credit of each window, the program records the balance just before that credit. For example, a reserve with 0.9 SOL at 06:00 that receives 0.2 SOL at 06:05 first qualifies for a 1.1 SOL round at 12:00 UTC.

Only one round can start per window. A missed window or an empty list of eligible holders leaves the balance in reserve. A partially paid round resumes at its confirmed cursor without waiting for another window or meeting the threshold again. It must finish before another round starts.

## Who receives SOL

The balance cutoff and the holder snapshot are separate. The keeper takes a full Token-2022 snapshot for the mint at a finalized slot within the current window, at or after reserve creation. A late keeper may therefore use a later set of holders than the set at the boundary. The calculation uses balances at that slot, with no weighting for holding time.

1. Query all token accounts for the mint using `getProgramAccounts` with `withContext` and `minContextSlot`. Record the actual finalized slot and reconcile all balances with supply before applying exclusions.
2. Aggregate by owner. Exclude zero balances, the known creator address, the all-zero system address and owners outside the Ed25519 curve, including program addresses for pools and escrow.
3. Count a custodian as one owner. Separate wallets belonging to the same person cannot be reliably linked. A creator's other wallet may qualify based on its balance.
4. Two independent witnesses verify the list against their own archives at that exact slot. Both sign the same message covering the window start, snapshot slot, round amount, total eligible balance, owner count, sequence number and list hash.
5. The keeper submits up to 16 transfers per transaction. The program checks the round, cursor, addresses and list continuation. Recipients do not sign. The payer covers network costs separately.

Each transfer is the difference between two cumulative shares, each rounded down to whole lamports. The sum equals the round amount. A very small share may round to zero. New credits during a round carry forward.

## Witness configuration

The program cannot read the full history of Token-2022 accounts. Both witnesses together could approve an incorrect list. Use independent infrastructure, signing authorities and historical data. An RPC minimum slot alone cannot prove balances at an exact historical slot.

The VM build recognizes two development program IDs with their own keys. For deployment, compile with a different `PROGRAM_ID` and distinct public keys in `CTO_SNAPSHOT_A` and `CTO_SNAPSHOT_B`. A deployment without configured witnesses cannot initialize a new creator-paying rule. Verify the deployed bytes and upgrade authority before enabling payments.

Configure `SIGNER_MODULE`, `CTO_MODULE_A` and `CTO_MODULE_B` as described in the [operator guide](ops/README.md). Sending requires `KEEPER_CTO=enabled` and `KEEPER_SEND=enabled`. Each witness implements `attest(messageBytes, { network, program, mint, manifest, actor })` and returns a 64-byte signature.

Each service must independently check the network, program, operator, deadline, reserve and archived accounts. Use `checkCommitMessage` in [cto.mjs](cto.mjs) with a separately constructed `buildSnapshot` scan and independently read reserve. Supply `now` and `snapshotTime` as network Unix timestamps in seconds. Both must fall within the same six-hour window.

## Recovery and verification

The `BDGCTO03` format uses 208 bytes. Earlier `BDGCTO02` reserves and snapshots require a separate migration.

Back up the committed lists in `data/cto`. The endpoint `/api/holders/<mint>` returns the latest synchronized round. If a list is lost, restore it and verify its checksum against the program before resuming at the confirmed cursor.

Missing signatures, RPC failures and low operator balances can delay a round. A previously empty recipient address may need a rent top-up before it can receive a small payout. Check the failed page, fund any required rent separately and retry from the confirmed cursor. Monitor errors and operator costs.

[Address and aggregation checks](tests/cto.test.mjs) and the [VM suite](bank/verify.ps1) cover grouping and payout behavior. A two-holder run used additional lamports to exercise the threshold, paid 1 SOL in each of two consecutive rounds and rejected a repeat within the same window. That run used local witnesses. Verify independent signers, archive accuracy and throughput separately before deployment.
