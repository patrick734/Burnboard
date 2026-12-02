# Burnboard ($BURN)

Buy and burn any coin launched on Montra on **Elysium mainnet** (chain 99901) in one transaction, or burn tokens you
already hold. Every burn is counted, so each coin has a public leaderboard of its burners.

| Folder | What's in it |
|---|---|
| `contracts/` | Foundry: `Burnboard`, `BurnFeeVault`, tests (incl. a fuzz test and a fork test on $ROOM), deploy and verify scripts |
| `web/` | Next.js site: burn box (buy & burn with a live quote and slippage, or burn held tokens, with a note), each coin's leaderboard, most-burned coins, your burns, creator fee claims, docs |
| `brand/` | Token image, X profile picture and banner |

## The contract

- **Buy & burn.** `buyAndBurn(coin, minOut, deadline, note)` (payable) swaps through the coin's Montra pool (HYPE
  currency0, Montra's hook, dynamic fee, tick spacing 200).
  - The pool sends the tokens straight to `0x…dEaD`; Burnboard never holds them.
  - It reverts below `minOut`, after `deadline`, or if the pool can't take the whole amount.
- **Burn held tokens.** `burn(coin, amount, note)` (approve first) moves tokens from your wallet to the dead address.
  It's free.
- **Counting.** Every burn counts what actually reached the dead address in that transaction: per coin (`statsOf`:
  burned, HYPE spent, burners, burns) and per wallet (`burnedBy`, `hypeSpentBy`). `burnersPage` lists a coin's burners
  with their totals so the site can rank them.
- **Fees.** Buy-and-burns pay `feeBps` (1% at launch, capped at 2%). Half goes to the coin's `creator()` (claimable,
  anyone can trigger it, always pays the creator) and the rest to the fee vault.
- **Reading.** `quote(coin, amountIn)` reverts with `QuoteResult(out)`; also `statsMany`, `coinsPage`, `coinsOf`,
  `totalHypeSpent`, `totalBurns`; event `Burned(coin, wallet, tokens, hype, fee, creatorCut, note)`.
- **Owner:** can change only the fee and the creator's share.

## Tests

```bash
cd contracts && npm install && forge test        # 5 tests incl. a fuzz test: HYPE adds up and every token reaches the dead address
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract BurnboardFork -vv   # real $ROOM
cd ../web && npm install && npm run typecheck && npm run build
```

On the fork, 1 HYPE bought and burned 22.21M $ROOM (exactly the quote), all of it at the dead address, and $ROOM's
creator was owed 0.005 HYPE.

The site was also tested end to end on a fork with $ROOM, using browser wallets:
- a buy & burn of 1 HYPE with a note burned 22.21M;
- a second wallet burned 50M held $ROOM for free;
- another 0.5 HYPE buy & burn;
- the leaderboard ranked them correctly (50M at 5.00%, then 32.95M at 3.30% for 1.5 HYPE);
- the coin's stats matched the dead address (82.95M, 8.30% of supply);
- the home page's most-burned list and My burns were correct;
- $ROOM's creator claimed its 0.0075 HYPE;
- no page errors, and no horizontal overflow on a phone.

## Launch runbook

1. **Deploy** from a fresh wallet: `forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --broadcast --account <keystore>`.
   Optional env: `OWNER`, `TREASURY`, `FEE_BPS`, `CREATOR_SHARE_BPS`. The pool settings default to Montra's.
2. **Verify**: `OWNER=0x… ./script/verify.sh <vault> <burnboard>`.
3. **Fill in `web/src/config/site.ts`** (`burnboard`, `feeVault`, `deployBlock`) and put the site on Vercel (root `web`).
4. **Before launching $BURN**: `python3 tools/launch-check.py bots` from the Flip repo; afterwards its `report` command.
5. **After $BURN launches**: set `addresses.token`.
