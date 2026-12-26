# BUDGET

BUDGET lets creators set the terms of a Pump.fun launch on Solana. Choose who can join the first purchase, when the creator can access their tokens and how creator fees are paid.

## First purchase

- **Holders** lock $BUDGET to join a shared purchase. Each participant gets the same average entry price, with tokens allocated in proportion to their SOL contribution.
- **Invite** lets the creator choose the wallets that can contribute to the shared purchase.
- **Public** opens trading on Pump.fun without a group deposit.

These settings apply to the first purchase. Anyone can trade once the public market opens.

## Creator tokens

A creator can take delivery at launch, lock the purchase until a specified date, release it gradually through vesting or burn it. For example, a 30-day linear vest makes half the purchase available by day 15.

## Creator fees

| Rule | How it works |
| --- | --- |
| **Milestones** | Fees accumulate until the first verified market cap target is met with sufficient liquidity. The next payout includes the accumulated fees. |
| **Limit** | The creator can earn up to a lifetime cap in SOL. The treasury retains any excess above the cap. |
| **Zero** | The creator takes no fees. The remaining funds go to eligible holders or fund a buyback. |
| **Sharing** | The creator sets a percentage and chooses a destination for the remainder, including another wallet. |

Buybacks can burn or lock the purchased tokens. The platform share defaults to 5% of distributed creator fees. Each mint has its own balance in the shared SOL treasury.

## Documentation

- [Treasury accounting and payout rules](ops/SHARED-TREASURY.md)
- [Holder distributions and the seven-day check-in](HOLDERS.md)
- [Development guide](DEVELOPMENT.md)
- [Operator guide](ops/README.md)
- [Deployment checklist](RELEASE-CHECK.md)
