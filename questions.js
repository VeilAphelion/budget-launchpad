import { feeNotice } from './fee-policy.js'

// IDs double as shareable routes, e.g. #faq/cto.
export function topics(c) {
  const fee = c.platformBps / 100
  const net = (10000 - c.platformBps) / 10000
  return [
    [
      'start',
      'Getting started',
      'index',
      [
        [
          'budget',
          'What does BUDGET do?',
          'BUDGET lets you launch on Pump.fun with rules for the first purchase, the creator’s tokens and future fees. The Solana program enforces those rules.',
          'overview',
        ],
        [
          'name',
          'Why is it called BUDGET?',
          'Solana’s original Budget Program let payments wait for conditions such as a signature or a date. Solana removed it in 2021. This independent project applies that idea to token launches with its own program.',
          'origin',
        ],
        [
          'signing',
          'What should I check before signing?',
          'Check the network, mint, amount and minimum output in your wallet. Orders on external markets settle on Solana mainnet. Reject any request that differs from your order.',
        ],
        [
          'need',
          'Do I need BUDGET tokens to launch?',
          'Public and Invite do not require a BUDGET deposit from participants. In Holders, participants lock BUDGET to qualify for the first purchase. Check the mint address and the launch terms before depositing.',
          'purchase',
        ],
        [
          'wallet',
          'Which wallet should I use?',
          'Connect a Solana wallet that can sign versioned transactions. Use the same wallet to manage a launch, recover a deposit or sign a check-in. Never enter a seed phrase or private key on this site.',
        ],
        [
          'verify',
          'How can I tell if a token uses BUDGET?',
          'Check the mint and open the commitment passport on the token page. Look for the program, vault, fee recipients and revoked authority to change the split. A listing in Explore alone does not establish any of these.',
          'verify',
        ],
      ],
    ],
    [
      'launch',
      'Creating a token',
      'create',
      [
        [
          'create',
          'How do I launch a token?',
          'Open Create, enter the token details, choose a launch type and set the fee rules. Review the wallets, any first purchase, locks and costs before signing. A pooled launch also needs participants to deposit before the creator signs the final launch.',
          'overview',
        ],
        [
          'image',
          'What can I upload as a token image?',
          'Use a PNG, JPG or WebP file up to 1 MB. The preview shows the image and ticker before you sign. A new wallet launch needs an image unless you provide suitable hosted metadata.',
        ],
        [
          'sign',
          'Why does my wallet ask more than once?',
          'Preparing a launch plan or an address lookup table can take separate signatures. The final transaction creates the token, fixes its fee route and executes any first purchase together. Check the mint and costs at each prompt.',
          'overview',
        ],
        [
          'cost',
          'How much SOL should I have ready?',
          'Allow for any purchase you choose, network costs and deposits for new accounts. The total depends on how many transactions and accounts the launch needs. ' +
            feeNotice,
        ],
        [
          'dev',
          'Do I have to buy my own token?',
          'No. Leave Dev buy off to skip it. If you enter an amount and leave Lock and Burn off, your purchase goes to your wallet. Select Lock to restrict access or Burn to destroy a percentage of that purchase.',
        ],
        [
          'burn',
          'Can I burn just part of my dev buy?',
          'Yes. Choose Burn and enter a percentage of your own purchase. At 25%, a purchase of 4,000 tokens burns 1,000 and sends 3,000 to your wallet. This does not burn participants’ shares.',
        ],
        [
          'vesting',
          'How do a time lock and linear vesting differ?',
          'A time lock releases the entire amount at the end. Linear vesting releases it gradually from launch. With a 30-day schedule, half is available after 15 days. You can claim unlocked tokens without waiting for the whole period.',
        ],
        [
          'earn',
          'How do I unlock my purchase by milestones?',
          'Migration to PumpSwap unlocks the first 10%. The remaining stages use your four market cap targets. Each percentage shown is the total unlocked so far. The market must hold the level for five minutes with at least $5,000 in liquidity. You can keep unearned tokens locked or set a deadline to burn the remainder.',
          'rules',
        ],
      ],
    ],
    [
      'pool',
      'First purchase',
      'dashboard',
      [
        [
          'public',
          'Who can buy at launch?',
          'Public opens trading to everyone. Invite and Holders reserve the shared first purchase for eligible wallets. Anyone can trade on Pump.fun after launch, even in the same slot.',
          'purchase',
        ],
        [
          'invite',
          'How does Invite work?',
          'The creator fixes a list of wallet addresses. Each invited wallet deposits its own SOL into the program. The program makes one shared purchase at launch. The creator never receives participants’ deposits.',
          'purchase',
        ],
        [
          'holders',
          'How does Holders check my balance?',
          'You transfer BUDGET into program custody. The program checks the mint and the actual deposit. Your highest qualifying level sets your SOL limit, up to the room left in the pool. The locked tokens cannot be reused in another wallet.',
          'purchase',
        ],
        [
          'unlock',
          'When can I get my BUDGET back?',
          'For a successful Holders launch, you can reclaim your BUDGET 30 minutes after launch. This collateral has its own timer. The new token may arrive earlier or later.',
        ],
        [
          'allocation',
          'How many tokens will I receive?',
          'Your share follows your contribution to the group purchase. If you provide 0.2 SOL of a 10 SOL pool, your share is 2%. If the pool receives 200 million tokens, that works out to 4 million tokens before rounding.',
        ],
        [
          'delivery',
          'When do I get my tokens?',
          'The creator chooses immediate delivery or a delay. Once eligible, wallets receive tokens in batches from an operator. If delivery stalls, connect the wallet that joined the pool and use Claim manually on the token page.',
        ],
        [
          'refund',
          'What if the creator never launches?',
          'If the launch is cancelled or misses its 24-hour deadline, reopen the pool with the wallet that deposited and request a refund. A successful first purchase cannot be reversed this way.',
        ],
        [
          'bots',
          'Can an invite stop outside buyers or bots?',
          'No. The list only controls the initial allocation. Other wallets can buy or sell directly on Pump.fun after the launch transaction. BUDGET does not reserve the rest of the block.',
        ],
      ],
    ],
    [
      'fees',
      'Fees & payouts',
      'wallet',
      [
        [
          'platform',
          'Which fees does BUDGET collect?',
          `The platform receives ${fee}% of creator fees collected through the vault. For 1 SOL of creator fees, ${c.platformBps / 10000} SOL goes to BUDGET and ${net} SOL follows the token’s rule. The percentage applies to creator fees, not trading volume. Zero creator fees means zero platform payout.`,
          'overview',
        ],
        [
          'destinations',
          'Can I send remaining fees to holders?',
          'Choose Holders in Sharing, Milestones or Limit. Your share follows the selected rule. Remaining fees go to eligible holders by balance. Zero sends all net fees to your chosen destination. Holder payouts have a 1 SOL minimum and are checked every six hours.',
          'rules',
        ],
        [
          'sharing',
          'What does my Sharing percentage mean?',
          `It applies to the amount left after the platform fee. For 1 SOL in creator fees and a 60% share, you receive ${Number((net * 0.6).toFixed(5))} SOL and the other destination receives ${Number((net * 0.4).toFixed(5))} SOL. Check the total split in the preview.`,
          'rules',
        ],
        [
          'limit',
          'What happens when I reach my Limit?',
          'On new launches, if 0.1 SOL remains under the cap, the creator can receive at most 0.1 SOL. The excess creator share stays in the treasury. The other recipient still gets their share of that payout. All later net fees stay in the treasury without withdrawal. Personal trading is outside the cap.',
          'rules',
        ],
        [
          'milestones',
          'Why hasn’t a market cap milestone paid out?',
          'On new launches, fees accumulate in the shared treasury until a verified reading reaches the target with enough liquidity. The next distribution applies your split to all accumulated fees. A chart crossing can be missed between readings. A missed seven-day check-in still redirects net fees to holders. Older launches keep their original terms.',
          'buybacks',
        ],
        [
          'zero',
          'Where do fees go with Zero?',
          'The creator earns no fees. Choose Holders to distribute net SOL by token balance, Buy & burn to destroy repurchased tokens or Buy & lock to lock them permanently. Holder payouts exclude the creator wallet and require two signed snapshots. The reserve is checked every six hours and carries over until it reaches 1 SOL.',
          'rules',
        ],
        [
          'change',
          'Can I change the split later?',
          'New verified BUDGET launches revoke the ordinary right to edit Pump shares at issue. The rule can redirect payments only under its published conditions. Review every address and threshold before signing.',
          'verify',
        ],
        [
          'payout',
          'How do I distribute fees?',
          'Open My tokens with the creator wallet and select the mint. Check Creator fees for pending fees at Pump, available funds in the vault and previous payouts. Move pending fees first if needed, then distribute eligible funds. An empty vault has nothing to pay.',
        ],
        [
          'buybacks',
          'How often do project buybacks run?',
          'The operator checks for at least 0.1 SOL in the buyback fund and a verified route. Purchases are at least one minute apart. Each spends at most 0.5 SOL, 0.5% of SOL reserves or the remaining fund, whichever is smallest. Missing quotes or insufficient reserves can delay a buy.',
          'buybacks',
        ],
        [
          'lock',
          'What is the difference between Buy & burn and Buy & lock?',
          'Both buy the project token with allocated fees. Burn destroys the purchased tokens. Lock keeps them permanently in custody. Neither option spends the SOL that participants deposited for the first purchase.',
          'buybacks',
        ],
      ],
    ],
    [
      'community',
      'Community takeover',
      'invite',
      [
        [
          'cto',
          'What happens if I miss a check-in?',
          'If you earn fees, sign a check-in in My tokens at least once every seven days. Missing the deadline permanently ends creator payouts. Net fees then go to the token’s holder vault. Opening the site alone does not count.',
          'cto',
        ],
        [
          'ownership',
          'Does community takeover transfer ownership?',
          'No. Community takeover (CTO) changes who receives net fees. It does not hand over the creator wallet, token ownership or control of the market.',
          'cto',
        ],
        [
          'schedule',
          'How often do holders get paid after CTO?',
          'The operator checks at 00:00, 06:00, 12:00 and 18:00 UTC. If the vault has less than 1 SOL, it rolls over. Payments require a verified snapshot and an available operator. Eligible wallets receive SOL automatically.',
          'cto',
        ],
        [
          'snapshot',
          'How are holder payouts calculated?',
          'Two independent signers approve a snapshot. The payout is proportional to eligible balances at that snapshot. The known creator, pool accounts and program-owned addresses are excluded. Another wallet controlled by the creator may still qualify.',
          'cto',
        ],
      ],
    ],
    [
      'trading',
      'Trading & wallets',
      'trend',
      [
        [
          'market',
          'Why does Explore show tokens I did not launch here?',
          'Explore includes external Pump.fun and PumpSwap markets. Search by the full mint address to distinguish tokens that share a ticker. My tokens shows launches associated with your connected wallet.',
        ],
        [
          'live',
          'What do Live and Snapshot mean?',
          'Live indicates that the feed is connected. Snapshot shows the last available data. Estimates can lag behind trades. Refresh the market and review a current quote before signing.',
        ],
        [
          'candles',
          'Why do Candles and DEX Screener differ?',
          'The built-in chart shows estimated market cap in USD. It combines available history with confirmed trades and may skip intervals without data. DEX Screener uses its own feed and timing. Check the pair and interval on both charts.',
        ],
        [
          'trade',
          'How do I buy or sell?',
          'Open the correct mint, choose Buy or Sell, enter the amount and review slippage. Connect a wallet and inspect the quote before signing.',
        ],
        [
          'slippage',
          'What does max slippage control?',
          'It limits how far the execution price can move against your quote. A trade outside that limit can fail. Review the amounts and request a fresh quote if the previous one expires.',
        ],
        [
          'migration',
          'What happens when the token moves to PumpSwap?',
          'The trading route changes after migration. During the transition a quote may be unavailable. A verified BUDGET fee route continues to use the same token vault.',
          'overview',
        ],
        [
          'retry',
          'What if a transaction is still pending?',
          'Check the signature in your wallet or on a Solana explorer before trying again. If it landed, refresh the token or dashboard. If the final launch transaction failed, its instructions roll back together. Earlier setup transactions and network charges may remain.',
        ],
      ],
    ],
  ]
}
