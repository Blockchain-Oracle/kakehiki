---
title: Market mechanism for minute-scale crypto price markets with few traders (and a $50 seed)
last_verified: 2026-12-04
sources:
  - https://github.com/thales-markets/overtime-improvement-proposals (TIP-149, 173, 174, 188, 202, 238; OIP-248, 252, 256, 265)
  - https://github.com/tintinweb/smart-contract-sanctuary-arbitrum (verified SpeedMarketsAMM, SpeedMarket, SpeedMarketsAMMCreator sources)
  - https://arb1.arbitrum.io/rpc (read-only eth_call, SpeedMarketsAMM 0x02D0123a89Ae6ef27419d5EBb158d1ED4Cf24FA3)
  - https://github.com/tangtj/bsc-contract-database (verified PancakePredictionV2 source, 0x18B2A687610328590Bc8F2e5fEdDe3b582A49cdA)
  - https://bsc-dataseed.bnbchain.org (read-only eth_call)
  - https://docs.pancake.xyz/play/prediction.md
  - https://docs.pancake.xyz/play/prediction/prediction-faq.md
  - https://api.llama.fi/overview/fees and https://api.llama.fi/summary/{fees,dexs}/<slug>
  - https://github.com/gnosis/conditional-tokens-market-makers
  - https://mason.gmu.edu/~rhanson/mktscore.pdf
  - https://www.cs.cmu.edu/~sandholm/liquidity-sensitive%20automated%20market%20maker.teac.pdf
  - https://www.paradigm.xyz/2024/11/pm-amm
  - https://docs.polymarket.com/trading/fees.md
  - https://docs.polymarket.com/programs/maker-rebates.md
  - https://docs.polymarket.com/concepts/resolution.md
  - https://help.kalshi.com/en/articles/13823838-crypto-markets
  - https://docs.limitless.exchange/user-guide/fees.md
  - https://docs.limitless.exchange/user-guide/market-resolution.md
  - https://www.cs.cit.tum.de/fileadmin/w00cfj/sebis/_my_direct_uploads/20250903_Parshant_MA_Thesis.pdf
  - https://en.wikipedia.org/wiki/Binary_option
  - https://www.financemagnates.com/cryptocurrency/polymarket-introduces-dynamic-fees-to-curb-latency-arbitrage-in-short-term-crypto-markets/
  - https://crypto.news/on-polymarket-and-kalshi-five-minute-crypto-bets-now-dominate-prediction-flows/
  - https://chain.link/article/5-and-15-minute-prediction-markets
  - https://www.odaily.news/en/post/5211947
  - https://coinstats.app/prediction-markets/apps/limitless/
  - ../../04-hedera-defi/oracles-and-live-data.md and ../../04-hedera-defi/prediction-markets-on-hedera.md (this folder)
  - Owner's past projects on disk (read only): agari-wt, agari-docs, refs/masayume, masayume-docs, owarine, canton-season3/context/13-revamp, crypto-world-fair, mitoshi-zec
---

# Market mechanism for minute-scale crypto price markets with few traders

**What this is.** Research for one build decision: how YES/NO (Up/Down) markets on BTC, ETH, HBAR prices that resolve in minutes should be priced, who takes the other side, how they settle, and how a $50 mainnet seed is protected. **When you need it:** before writing the market contract, the keeper, the quote API, or the trade ticket.

Sections 1–5 are facts with sources (fetched 2026-12-04, times in UTC). Section 6 is analysis and the recommendation. Rules: [../../_CONVENTIONS.md](../../_CONVENTIONS.md).

## Recommendation in brief (analysis, not from sources; detail in §6)

**One mechanism: an oracle-priced house vault that sells fixed-odds UP/DOWN positions on clock-aligned rounds.** The vault is the counterparty to every trade, so the market is tradable from the first trade. Odds are fixed at entry (pay-out known up front, so agents can compute expected value). Two entry lanes:

1. **Next round (always open):** buy UP or DOWN for the round that starts at the next 5-minute mark, before its Price to Beat exists. Fair odds are exactly 50/50, so no volatility model and no latency edge. Price 52.5¢ per $1 share = **pays 1.90×**.
2. **Live round:** buy into the running round at the digital-option price `Φ(ln(S/K)/(σ√τ))` plus a spread that widens as the round ends; entries stop 60 s before the close.

Settlement uses a signed oracle price **at the exact start and end second**, verified on-chain, ties go Up, no price within the grace window means a full refund. Caps scale with the vault: **$1 max stake (2% of NAV), $2 max net exposure per asset, direction and round (4%), $5 total open net exposure (10%)**, skew premium up to 5¢ a share, pause when the oracle is stale or the vault draws down 20%.

Rejected: pari-mutuel (a lone winner gets 97% back), CPMM/FPMM and LMSR curves (arbitrage drains the seed every round), order book (empty with few users). The settlement oracle on Hedera is the biggest open unknown: see §3.3.

---

## 1. Proven mechanisms

### 1.0 Summary table

| Mechanism | Venue (live example) | Counterparty | How the price is set | Settlement | Usage (DefiLlama, fetched 2026-12-04 14:20–14:22Z unless noted) |
|---|---|---|---|---|---|
| Oracle-priced fixed odds vs an LP vault | Overtime (ex-Thales) **Speed Markets**, Arbitrum/Base/OP | The AMM's own bankroll (treasury-funded) | Strike = oracle price at fill; pays 2× buy-in; user pays buy-in × (1 + SafeBox fee + time-based LP fee + skew − discount) | Pyth price with `publishTime` in `[strikeTime, strikeTime + maximumPriceDelayForResolving]`, verified on-chain | Overtime (sportsbook + Speed Markets + casino, not split): fees 30d $213,806, volume 30d $7.88M. Arbitrum Speed AMM: 53,396 matured positions, $8,852.90 USDC held (14:23Z) |
| Same class, 2026 newcomer | **TurboFlow** (Solana, BSC) | Not named in sources | "propAMM forms the quote based on market, duration, and risk parameters"; return locked at confirmation; rounds "as fast as 30 seconds" | "entry/settlement prices generated by multiple oracles" | Volume Nov 2026 $48.1M; fees 30d $327,411 (first data 2026-11-19) |
| Pari-mutuel rounds | **PancakeSwap Prediction** (BNB Chain) | Other bettors; the house takes ties and one-sided losers | Payout ratio = total pot ÷ winning pool, minus 3% | Chainlink `latestRoundData()` read by an operator at lock and close | Fees 30d $296,489; volume 30d $9.94M; volume 1y $137.3M |
| CPMM / FPMM outcome AMM | Gnosis conditional-tokens FPMM (Omen); Polymarket before its CLOB; Limitless "AMM markets" | LPs of the pool | Constant product of outcome-token balances | Market-specific (UMA, oracle, manual) | Omen: NOT FOUND on DefiLlama fees. Limitless AMM fee 0.40% |
| LMSR (subsidised) and variants | Gnosis `LMSRMarketMaker.sol`; pm-AMM is research (Paradigm, 2024) | The market maker's subsidy | `p_i = e^{q_i/b} / Σ e^{q_j/b}` | Market-specific | No live short-dated crypto venue found |
| Order book + professional makers | **Polymarket** 5- and 15-min BTC up/down; **Kalshi** 15-min and hourly crypto; **Limitless** (Base) | Makers (paid rebates from taker fees) | Limit orders; taker fee `C × feeRate × p × (1−p)` (Polymarket) | Chainlink TWAP stream (Polymarket, Limitless 5/15-min); 60-s average of CF BRTI (Kalshi) | Polymarket International volume 30d $2.29B (all markets); short-duration crypto ≈ $70M/day combined with Kalshi (crypto.news, 2026-03-13). Limitless volume May 2026 $250.9M → Nov 2026 $0.45M |
| Order book outcomes on a perp DEX | **Hyperliquid HIP-4 Outcomes** (mainnet 2026-05-02, recurring BTC daily binary first) | Order book | Order book | NOT FOUND (oracle for recurring markets) | Volume 30d $262.3M; fees 30d $236,542 |

### 1.1 Oracle-priced binary options against a vault: Speed Markets (Overtime, ex-Thales)

**Design history, from the DAO's own proposals** (GitHub `thales-markets/overtime-improvement-proposals`, fetched ~14:15Z):

| Proposal | Date | What it says (verbatim where quoted) |
|---|---|---|
| TIP-149 | 2023-06-26 | "The payout if the user positioned correctly will be 2x of the buy in amount. On top of the buy-in amount, the user pays an LP fee and the SafeBox fee". "This product assumes 50-50 odds at any given time for a market to move UP or DOWN from current price. It does not require any "admin" inputs such as implied volatility". Resolution "using Pyth off-chain historical price which is validated using Pyth contract on-chain. This ensures that markets resolve exactly with the price at the correct time, and removes frontrunning risk surface." Started at 1 h minimum maturity; "funded by treasury initially for POC phase". Initial LP fee 4%, SafeBox 1%, min buy-in $5. |
| TIP-173 | 2023-10-02 (Implemented) | "SpeedMarkets saw massive early success with over 350k in Volume in the first month of running, over 250 unique users and 4000 markets created, with a positive PnL all along." Shorter timeframes need "a more adaptive fee structure": 15–30 min 15%, 30 min–1 h 10%, 1–2 h 6%, >2 h 5% LP fee; SafeBox 2%. |
| TIP-174 | 2023-10-02 (Voted in) | Chained Speed Markets: 2–6 legs, "payout multiplier is 1.9x" per leg, min 10 minutes per leg, `maxProfitPerIndividualMarket = $500`. |
| TIP-188 | 2023-11-17 | Skew impact: "during specific timeframes of low volatility … Probabilities of short term BTC and ETH price movements from specific support and resistance levels become skewed more than what a fixed LP fee entails." Max skew premium 5%, opposite-side discount down to −2.5%, linear in risk used per asset and direction. |
| TIP-199 | 2024-04-02 | "Nearly 1,500 users have already bought a position, generating a total volume of over $2.8M." |
| TIP-202 | 2024-05-17 | v1 accepted the Pyth price "as long as its not older than 20 seconds"; "the 20 seconds delay also made possible for malicious automated entities to try and gain an unfair edge against the AMM by frontrunning the price". Fix: a `SpeedMarketsAMMCreator` contract creates markets from user requests with a user-chosen strike price and slippage. |
| TIP-238 | 2024-12-09 | "Speedmarkets is kinda doing well on its own with little overhead … Since TIP-202 changes PnL has been constantly on the rise." |
| OIP-248 | 2025-07-17 | Native USDC collateral; "Enable shorter trade durations, including 1-minute markets (where supported by chain gas and oracles)". |
| OIP-252 (file; header says OIP-242) | 2025-10-07 | "Internal analysis … revealed scenarios where automated trading strategies exploited latency between the Pyth feed and real-time exchange prices (e.g., Binance). These "toxic flow" incidents allowed certain wallets to gain unfair advantages by front-running delayed price updates." Adds Chainlink Data Streams: "$150 per asset per month". |
| OIP-256 | 2026-02-02 | Speed Markets are "**reliable, consistently profitable**, and comparatively **low-maintenance**, albeit with significantly lower volume and fewer unique users than the core sportsbook." |
| OIP-265 | 2026-06-22 | Ends public LP; treasury becomes sole LP: "External liquidity does not show up to share the risk; it shows up to share the reward." DefiLlama's methodology confirms the treasury "has always funded the casino and Speed Markets bankrolls". |

**Contract mechanics** (verified `SpeedMarketsAMM` implementation `0x45466B89…C36B509` on Arbitrum from `tintinweb/smart-contract-sanctuary-arbitrum`; the live proxy's current implementation is `0x1cc7b928…0ca83c`, whose source was not found there, so the code below may be one version old; the live getters below exist in it):

- **Price:** user pays `buyinAmount × (1 + safeBoxImpact + lpFeeWithSkew)`; the AMM sends `buyinAmount × 2` into the per-position market contract. Payout is always 2 × buy-in.
- **Fee:** `lpFeeWithSkew = getFeeByTimeThreshold(strikeTime − now) + skew − discount`, where `skew = currentRiskPerAssetAndDirection / maxRiskPerAssetAndDirection × maxSkewImpact` and `discount` = half the opposite side's skew, given only when this side's skew is 0. Comment in code: "(LP fee by delta time) + (skew impact based on risk per direction and asset) - (discount as half of opposite skew)".
- **Risk netting:** a buy first reduces the opposite direction's open risk; only the excess adds to this direction, then `require(... <= maxRiskPerAssetAndDirection, "Risk per direction exceeded")`. Separately `currentRiskPerAsset += buyin×2 − buyin×(1+fee)` capped by `maxRiskPerAsset`.
- **Limits checked at creation:** `minBuyinAmount ≤ buyin ≤ maxBuyinAmount`; `strikeTime ≥ now + minimalTimeToMaturity`; `strikeTime ≤ now + maximalTimeToMaturity`; asset supported.
- **Creation is two-step (TIP-202):** the user calls `addPendingSpeedMarket` (asset, strike time or delta, direction, buy-in, `strikePrice`, `strikePriceSlippage`); a whitelisted keeper later calls `createFromPendingSpeedMarkets(priceUpdateData)`, which pushes a fresh Pyth update, skips requests older than `maxCreationDelay`, requires `publishTime + maximumPriceDelay > block.timestamp` ("Stale price") and the Pyth price within the user's slippage band ("Pyth price exceeds slippage").
- **Resolution:** anyone calls `resolveMarket(market, priceUpdateData)` after `strikeTime`; the AMM calls `pyth.parsePriceFeedUpdates(updateData, [id], strikeTime, strikeTime + maximumPriceDelayForResolving)`. Winner gets the whole 2× balance pushed to the wallet; otherwise it returns to the AMM.
- **Ties:** `SpeedMarket.resolve`: if `finalPrice == strikePrice`, `result` is set to the opposite of the user's direction, so **the house wins ties**.
- **Trusted paths:** whitelisted `resolveMarketManually` may resolve only when the given price makes the user lose ("Can not resolve manually" otherwise), introduced because "Pyth calldata is rather large" (TIP-149); the owner has `resolveMarketAsOwner` with any price.

**Live parameters, Arbitrum `SpeedMarketsAMM` proxy `0x02D0123a89Ae6ef27419d5EBb158d1ED4Cf24FA3`** (address from `thales-markets/thales-subgraph` `SpeedMarkets/subgraphs/subgraph-arb.yaml`; `cast call` via `https://arb1.arbitrum.io/rpc`, 2026-12-04T14:22:19Z–14:24Z):

| Getter | Value | Meaning |
|---|---|---|
| `sUSD()` | `0xaf88…5831` (native USDC, 6 dp) | collateral |
| `minimalTimeToMaturity` / `maximalTimeToMaturity` | 60 s / 86,400 s | 1 minute to 24 hours |
| `minBuyinAmount` / `maxBuyinAmount` | 1.80 / 131.25 USDC | per-trade size |
| `safeBoxImpact` | 0.02 | 2% |
| `timeThresholdsForFees` / `lpFees` | ≥1 min: 0.0911; ≥3, ≥10, ≥15, ≥30 min: 0.1163 | `lpFee` default 0.1163 |
| `maxSkewImpact` | 0.10 | skew premium up to 10% |
| `maximumPriceDelay` | 5 s | max age of the creation price |
| `maximumPriceDelayForResolving` | 0 s | resolution price must be published **at exactly** the strike second |
| `maxRiskPerAssetAndDirection` (BTC, ETH; Up and Down) | 300 USDC each | net exposure per direction |
| `maxRiskPerAsset` (BTC, ETH) | 3,000 USDC | |
| Current risk BTC / ETH | per asset 463.94 / 1,138.70; direction 1: 78.75 / 42.27; direction 0: 0 | |
| `getLengths(0x0)` | `[5, 53396, 0, 0, 5]` = active 5, matured 53,396, …, `lpFees.length` 5 | |
| USDC `balanceOf(AMM)` | 8,852.90 USDC | bankroll held in the AMM |
| Creator (`addressManager.getAddress("SpeedMarketsAMMCreator")`) `0x905D…6812` `maxCreationDelay` | 30 s | |

Derived from the live values (arithmetic, not a source claim): a 1–3 minute position costs `1 + 0.02 + 0.0911 = 1.1111 ×` buy-in for a `2 ×` payout, i.e. **pays 1.80×**; ≥3 minutes costs 1.1363× (**1.76×**). Max buy-in is 1.5% of the AMM's USDC balance; the per-direction net cap is 3.4% of it; the per-asset cap 34%.

### 1.2 Pari-mutuel rounds: PancakeSwap Prediction

**Rules (docs, fetched 2026-12-04T14:27:35Z, https://docs.pancake.xyz/play/prediction.md and `/prediction-faq.md`):**

- "Round frequency: Every 5 minutes (rolling rounds)." "Participation fee: 3% of each round's total prize pool, a portion of which goes to CAKE buybacks."
- "Payout Ratio (UP Pool) = (Total value of both pools ÷ Value of UP Pool)"; "Payout Amount = Payout Ratio × Position × (1 - Treasury Fee)".
- "**Tie** (Locked Price = Closed Price): House wins all bets." "If there are no opposing bets: If you win: reclaim 97% of your initial bet (3% fee applies). If you lose: forfeits your full bet to the house."
- "Cancelled: e.g. Oracle failure, users are refunded their initial bet amount".
- Oracle: Chainlink on BNB Chain sets "the Lock Price and Closed Price (updated ~ up to 20 seconds)"; the UI chart uses a Binance/TradingView feed, and "the real-time price updates from Binance and the ChainLink Oracle price may differ by a small amount."
- FAQ on apparent flips: "The period between the end of one round and the start of the next is 30 seconds, but the Oracle refreshes every 20 seconds. It's possible that during this short period, the Oracle might send an update while the transaction to trigger the next round is being minted."
- Pauses happen when the contract cannot get a Chainlink price at round end, or "the tx being stuck in the mempool for longer than 15 blocks."

**Contract (verified `PancakePredictionV2` BNB/USD `0x18B2A687610328590Bc8F2e5fEdDe3b582A49cdA`, `tangtj/bsc-contract-database`):**

- You bet on the **next** round: `_bettable` = after `startTimestamp`, before `lockTimestamp`. Lock price is taken at lock; the outcome is decided over the following interval. `betBull`/`betBear` are `notContract` (contracts cannot bet) and "Can only bet once per round".
- `executeRound()` (operator only) reads `oracle.latestRoundData()`, locks round n−1, ends round n−2, computes rewards, starts round n. Lock/end must happen within `bufferSeconds` of the scheduled time, else the round is never ended and bettors claim refunds (`refundable`).
- `_calculateRewards`: winners share `totalAmount − treasuryFee`; on `closePrice == lockPrice` the whole pot goes to treasury.
- `_getPriceFromOracle` requires `timestamp <= block.timestamp + oracleUpdateAllowance` and a round id larger than the last one used.

**Live parameters** (`cast call` via `https://bsc-dataseed.bnbchain.org`, 2026-12-04T14:24:51Z): `intervalSeconds` 300, `bufferSeconds` 30, `treasuryFee` 300 (3%), `minBetAmount` 0.001 BNB, `oracleUpdateAllowance` 300, `currentEpoch` 538,551, not paused. Last five settled rounds (538545–538549) held 1.53–2.94 BNB each; e.g. round 538547: total 2.911, UP 1.337, DOWN 1.574 BNB, lock 508.71 > close 507.73, so DOWN paid 2.823 ÷ 1.574 = **1.79×**. Observed lock→close gaps were 306–307 s against a 300 s interval.

**Usage (DefiLlama `pancakeswap-prediction`):** methodology "Everything staked on the up and down sides of every five-minute round, across the BNB, BTC and ETH price markets." Fees 24h $12,351; 30d $296,489; 1y $4,114,224. Volume 30d $9,938,807; 1y $137,285,950. Monthly fees fell from $592,322 (Nov 2025) to $293,012 (Nov 2026).

### 1.3 CPMM / FPMM ("x·y = k") outcome-token AMMs

- **Gnosis FPMM** (`gnosis/conditional-tokens-market-makers`, `contracts/FixedProductMarketMaker.sol`, repo last pushed 2023-01-03): `calcBuyAmount` takes the fee off the investment, then keeps the product of all outcome balances constant: `endingOutcomeBalance = buyTokenPoolBalance × Π_{i≠k} poolBalance_i / (poolBalance_i + investmentMinusFees)`; tokens out = `buyTokenPoolBalance + investmentMinusFees − endingOutcomeBalance`. Fees accrue to LP shares (`feePoolWeight`).
- **Polymarket used an AMM before its CLOB.** A 2025 TUM master's thesis comparing both Polymarket designs: AMMs "suffer from impermanent loss, an issue that is especially severe in prediction markets, since one of the outcome tokens becomes worthless once the event resolves … liquidity provision in the CLOB-based design is significantly more profitable than in the AMM-based design, where most potential profits are eroded by realised impermanent loss. … In AMMs, providers often use Just-in-Time (JiT) liquidity and remove liquidity before market resolution". (https://www.cs.cit.tum.de/fileadmin/w00cfj/sebis/_my_direct_uploads/20250903_Parshant_MA_Thesis.pdf). Exact switch date: secondary sources only ("at the end of 2022").
- **Limitless** still runs "AMM markets" with "A flat 0.40% fee", and custom user markets "on their own liquidity pool … 2% per trade" that goes to the creator as "the pool's only liquidity provider" (https://docs.limitless.exchange/user-guide/fees.md, 14:27:04Z). DefiLlama's breakdown: AMM fees are kept in full "because it is the only liquidity provider in those markets". CoinStats (published 2026-10-28) reports that on 2026-06-30 Limitless disclosed "309 wallets used flash loans to wash-trade against their own AMM pools", creating "$2.7 billion in notional volume to farm points" (secondary).

### 1.4 LMSR with a subsidy, and newer variants

- **LMSR (Hanson, 2002).** For the logarithmic rule, the sponsor's "maximum expected payment is the entropy, −b Σ πi log(πi), of the initial distribution π" (https://mason.gmu.edu/~rhanson/mktscore.pdf). Pricing rule `p_i(q) = exp(q_i/b) / Σ_j exp(q_j/b)`; "This cost function has worst-case loss b log n for the market maker. (This loss is achieved by starting from identical prices on all events.)" (Othman et al., below). For a binary market: **worst-case loss = b·ln 2 ≈ 0.693 b per market.**
- **Gnosis `LMSRMarketMaker.sol`** comments: "The price function is exp(quantities[i]/b) / sum(exp(q/b) for q in quantities)"; `calcNetCost` scales by `funding / log2N`. (Reading, not a doc claim: `b` is derived from the funding so that the funding equals the worst-case loss.)
- **LS-LMSR** (Othman, Pennock, Reeves, Sandholm, ACM TEAC): "our market maker uses the LMSR cost function, but with a variable b(q) that increases with market volume … b(q) = α Σ_i q_i"; it "has bounded loss for any initial level of liquidity and, as the initial level of liquidity approaches zero, worst-case loss approaches zero"; with a transaction cost it "can run at a profit".
- **pm-AMM** (Moallemi and Robinson, Paradigm, 2024-11-05, https://www.paradigm.xyz/2024/11/pm-amm; formulas read from the page's KaTeX labels): for outcome tokens on whether a random walk (e.g. "the price of some asset") ends above a value, `P_t = Φ(Z_t / (σ√(T−t)))`. Static invariant `(y−x)Φ((y−x)/L) + Lφ((y−x)/L) − y = 0`; dynamic invariant `(y−x)Φ((y−x)/(L√(T−t))) + L√(T−t) φ((y−x)/(L√(T−t))) − y = 0`. Static: `LVR_t = V_t / (2(T−t))`. Dynamic: `E[LVR_t] = V_0/(2T)`, constant, "so that half the initial wealth is lost by the end." On existing AMMs: "Liquidity providers (LPs) are also essentially guaranteed to lose all of their value once the prediction market expires." A 2026 follow-up, "Uniform-Loss Automated Market Making for Prediction Markets" (AFT 2026, https://drops.dagstuhl.de/entities/document/10.4230/LIPIcs.AFT.2026.14), generalises it (not read in full).

### 1.5 Order books with makers: Polymarket, Kalshi, Limitless

**Polymarket** (docs fetched 2026-12-04T14:26:21Z):
- Fee: "fee = C × feeRate × p × (1 - p)"; "Makers are never charged fees. Only takers pay fees." Category table: "Crypto — BTC 5-minute and 15-minute up/down | 0.05 | 0"; "Crypto — all other markets | 0.01". At 50¢, 100 shares pay $1.25 (0.05 rate). Taker fees fund daily maker rebates; maker tiers pay 0%–15% of eligible taker fees by 30-day maker volume (https://docs.polymarket.com/trading/fees.md, `/programs/maker-rebates.md`).
- Resolution of up-down markets: "Polymarket uses two Resolution Sources, UMA for prediction markets and Chainlink TWAP for up-down markets." "The TWAP at the start sets the price to beat. When the duration ends, the TWAP at that time sets the final price. Both values come from the same Chainlink TWAP stream." "The market resolves Up when the final price is equal to or greater than the price to beat" (https://docs.polymarket.com/concepts/resolution.md).
- Latency arbitrage: Finance Magnates (2026-01-07): the zero-fee structure left "small delays between Polymarket's internal pricing and spot prices on major" exchanges; the new taker fee is highest near 50%, "approximately 3.15% on a 50-cent contract". crypto.news (2026-03-13): Polymarket's short-term markets launched October 2025, Kalshi's December 2025; short-duration markets are "more than half of all crypto trading on the two venues", combined daily volume about $70 million; market maker Keyrock named as active.

**Kalshi** (https://help.kalshi.com/en/articles/13823838-crypto-markets, WebFetch 2026-12-04): "Most crypto price markets settle on a CF Benchmarks index", e.g. "the CF Bitcoin Real-Time Index (BRTI)"; value is "a simple average of the CF Benchmarks index over the 60 seconds before the time named in the market's rules"; 15-minute markets compare "the average from the minute before it closes with the average from the minute before it opened."

**Limitless** (docs fetched 14:27:04Z):
- Venue: CLOB plus AMM markets (§1.3). CLOB taker fees "Buy 0.40% – 3.00%", "Sell 0.42% – 1.50%"; "Fees only apply to takers".
- Resolution table: "Chainlink TWAP | Short-cadence crypto up/down markets (5-minute and 15-minute) | Automatic at deadline"; "The report at the exact resolution time is used first. If it is unavailable, the first Chainlink observation within the market's stated tolerance window is used. If no report exists in that window, the market is not resolved automatically and is handled per its description." "Because the value is an average over the window rather than a single tick, a momentary price spike at the boundary does not decide the market on its own." Ties: Up when closing value "greater than or equal to the Price to Beat".
- **Why Limitless moved from AMM to CLOB: NOT FOUND** (searched: Limitless docs `llms.txt` pages CLOB overview, fees, resolution, what-is-limitless; two web searches; CoinStats review). Its docs today present the CLOB as the main venue and AMM pools for "newer or experimental markets" (CoinStats).
- Usage (DefiLlama `limitless-exchange`): monthly volume $250.9M (May 2026), $173.0M (Jun), $85.9M (Jul), $27.5M (Aug), $10.7M (Sep), $0.91M (Oct), $0.45M (Nov); fees 30d $7,017. Cause of the fall: NOT FOUND.

### 1.6 2026 newcomers for short-dated crypto price markets

| Name | What is known | Source |
|---|---|---|
| TurboFlow (Solana, BSC) | "An automated market maker (propAMM) forms the quote based on market, duration, and risk parameters"; return rate locks at confirmation; "The minimum participation amount is $2, with rounds potentially completing in as fast as 30 seconds"; oracle: "entry/settlement prices generated by multiple oracles". Volume Nov 2026 $48.1M; fees 30d $327,411 | Odaily 2026-07-16 (secondary); DefiLlama `turboflow-prediction-markets` |
| Hyperliquid HIP-4 Outcomes | Fully collateralised binaries, mainnet 2026-05-02 with a recurring BTC daily binary; order book. Volume 30d $262.3M | Search summary of Galaxy/The Block/QuickNode pages (secondary); DefiLlama `hyperliquid-outcomes` |
| Polymarket 5-minute BTC up/down | Fee row "BTC 5-minute and 15-minute up/down" | Polymarket fees doc |
| Overtime 1-minute Speed Markets | `minimalTimeToMaturity` = 60 s live on Arbitrum | on-chain read |
| SpeedTrading (Abstract) | "Micro-perps"; fees went to ~0 after Feb 2026 | DefiLlama `speedtrading` |

---

## 2. Few users and a $50 seed

### 2.1 Which mechanism is tradable from the first trade, and what the seed can lose

| Mechanism | Tradable with one user? | Worst case for the seed | Source of the rule |
|---|---|---|---|
| Fixed odds vs vault (Speed Markets) | Yes: every buy is filled by the vault up to the caps | Per position: payout − stake (1× buy-in at 2× payout). Per direction: capped by `maxRiskPerAssetAndDirection`; per asset by `maxRiskPerAsset` | SpeedMarketsAMM code (§1.1) |
| Pari-mutuel | No fair trade: a lone winner gets 97% back, a lone loser loses 100% | House never pays more than the pot (no seed needed) | Pancake docs (§1.2) |
| CPMM/FPMM | Yes, at curve prices | Seed drained by informed flow; in the pm-AMM model even the loss-optimal curve loses half its value per market, other AMMs lose "all of their value" by expiry | Paradigm (§1.4) |
| LMSR | Yes, at curve prices | b·ln 2 per binary market | Hanson; Othman et al. (§1.4) |
| Order book | No: needs another trader or a maker quoting | Maker's inventory | Polymarket/Kalshi model (§1.5) |

### 2.2 Formulas the sources give

| Formula | Expression | Source |
|---|---|---|
| Digital (cash-or-nothing) call, Black–Scholes | `C = e^{−rT} Φ(d2)`, `d1 = [ln(S/K) + (r − q + σ²/2)T] / (σ√T)`, `d2 = d1 − σ√T`; put `e^{−rT} Φ(−d2)` | https://en.wikipedia.org/wiki/Binary_option (cites Hull 2005) |
| Same, as the pm-AMM paper writes it | `P_t = Φ(Z_t / (σ√(T−t)))` with `Z_t` = log price minus log strike | Paradigm pm-AMM |
| Speed Markets price | pay `buyin × (1 + safeBox + timeFee + skew − discount)`, receive `2 × buyin` | §1.1 |
| Speed Markets skew | `skew = currentRisk_dir / maxRisk_dir × maxSkewImpact`; discount = skew_opposite / 2 when own skew is 0 | §1.1 |
| Pari-mutuel payout | `stake × pot / winningPool × (1 − 0.03)` | §1.2 |
| Polymarket taker fee | `C × feeRate × p × (1 − p)` | §1.5 |
| LMSR price / worst case | `p_i = e^{q_i/b}/Σ e^{q_j/b}`; worst case `b ln n` | §1.4 |
| LS-LMSR | `b(q) = α Σ q_i` | §1.4 |
| FPMM buy | §1.3 | Gnosis code |

### 2.3 Protections used by live venues

| Protection | Who uses it, with the number | Source |
|---|---|---|
| Max size per trade | Speed: 1.80–131.25 USDC (Arbitrum); TurboFlow min $2; Pancake min 0.001 BNB and one bet per account per round | §1.1, §1.6, §1.2 |
| Max payout per position | Chained Speed Markets `maxProfitPerIndividualMarket = $500` | TIP-174 |
| Max net exposure per direction | Speed: 300 USDC per asset and direction, netted against the other side | live getter |
| Max exposure per asset | Speed: 3,000 USDC | live getter |
| Skew-based price | Speed: up to +10% on the crowded side, half of that as discount on the other | live `maxSkewImpact`; TIP-188 |
| Fee by duration | Speed: 9.11% (1–3 min) / 11.63% (≥3 min) + 2% SafeBox; TIP-173 schedule | live getters |
| Fee shaped like `p(1−p)` | Polymarket taker fee (peaks at 50¢) | §1.5 |
| Entry cutoff / lock | Pancake: bets only before the lock; no entries while live | §1.2 |
| Fresh price at fill | Speed: price ≤ 5 s old; request filled within 30 s by keeper; user's strike slippage band | §1.1 |
| Exact-time settlement price | Speed: Pyth `publishTime` exactly at strike second (delay 0); Polymarket/Limitless: TWAP at start and end; Kalshi: 60-s average | §1.1, §1.5 |
| Stale or missing price | Pancake: no execution within 30 s buffer → refunds; Limitless: tolerance window then manual; Speed: unresolved until a valid update | §1.2, §1.5, §1.1 |
| Pause | Speed `notPaused` on create/resolve; Pancake `whenNotPaused` | code |
| Contracts barred | Pancake `notContract` on bets | code |
| Treasury-only LP | Speed Markets (always), Overtime pools (from 2026-07-21) | OIP-265; DefiLlama methodology |

No source gave an automatic drawdown circuit breaker for these venues: NOT FOUND (searched: SpeedMarketsAMM and PancakePredictionV2 verified sources for pause triggers; TIPs/OIPs listed above).

---

## 3. Settlement at an exact timestamp

### 3.1 What the venues do

| Venue | Start price | End price | No price | Who triggers | Known failure modes |
|---|---|---|---|---|---|
| Speed Markets | Pyth price at fill, ≤ 5 s old, inside user's slippage band | Pyth update with `publishTime` in `[strikeTime, strikeTime + 0]` via `parsePriceFeedUpdates` | Stays unresolved (no void path in code); whitelisted manual resolve only in the house's favour | Anyone (keeper in practice); batch resolve | 20-s price window front-run (TIP-202); Pyth-vs-Binance latency "toxic flow" (OIP-252); large Pyth calldata gas on L2 (TIP-149) |
| PancakeSwap | Chainlink `latestRoundData` at lock tx | Same at the close tx (next `executeRound`) | Not executed within 30 s buffer → refunds; pause | Operator only | ~20 s oracle refresh vs 30 s gap shows apparent flips (FAQ); rounds drift ~6–7 s per round (on-chain timestamps); stuck tx > 15 blocks pauses markets |
| Polymarket up/down | Chainlink TWAP at start ("price to beat") | Chainlink TWAP at end | NOT FOUND in docs for up/down | Automatic | Latency arbitrage under zero fees (Jan 2026) |
| Limitless 5/15-min | Chainlink TWAP at open | Closing TWAP; first observation within tolerance if exact report missing | "handled per its description" | Automatic | — |
| Kalshi | 60-s average of CF index before open | 60-s average before close | NOT FOUND | Exchange | — |
| Chainlink's description of the pattern | "The protocol records the exact timestamp and the current price … to establish a baseline" | "retrieves the current price … from a decentralized oracle network"; warns a delay "by even a few seconds, it can result in an incorrect resolution" | — | Contract | Latency, manipulable sources (https://chain.link/article/5-and-15-minute-prediction-markets, updated 2026-06-23) |

### 3.2 Owner's own settlement rules (from his projects, §4)

Agari: price verified at exact time T, "never latest"; Pyth rule `prev_publish_time < T ≤ publish_time ≤ T+grace`; void at 0.5/0.5 with reason `MissingPrint`; anyone can settle. Owarine: 2-of-3 exchange 1-minute candle closes, median, void on disagreement, owner-callable stale refund. Mitoshi (Tempo): RedStone signed prints at exact T on a 10 s grid; ties Up.

### 3.3 Hedera facts that constrain settlement (from this folder, plus today's probes)

| Fact | Source |
|---|---|
| Chainlink push feeds on Hedera: heartbeat 86,400 s, deviation 0.3–0.5%; testnet ETH/USD read at 07:34Z had `updatedAt` 06:50Z | [../../04-hedera-defi/oracles-and-live-data.md](../../04-hedera-defi/oracles-and-live-data.md) §2 |
| Supra push: 1 h / 0.5% mainnet, 1 h / 5% testnet; BTC_USDT stale on both; pull proof endpoint not checked | same, §3 |
| Pyth contract `0xA2aa501b19aff244D90cc15a4Cf739D2725B5729` on Hedera mainnet and testnet, `version()` 1.4.3 | same, §4 |
| Pyth Hermes **and Benchmarks** need a key: `benchmarks.pyth.network/v1/updates/price/<ts>`, `hermes…/v2/updates/price/<ts>` and `/latest` all returned HTTP 401 "unauthorized" at 2026-12-04T14:29:08Z. Pyth: "Since August 26, 2026, every hermes.pyth.network request requires a Pyth API Key"; "a free trial is included, paid plans cover ongoing use" | probe today; same file §4 |
| RedStone gateways the owner's Tempo project used (`oracle-gateway-1/2.a.redstone.finance`) have no DNS record today (14:29Z, `dig @8.8.8.8`); `redstone.finance` resolves | probe today; `crypto-world-fair` docs |
| Hedera Schedule Service (HIP-1215, `0x16b`) lets a contract book its own `settle` call (Predera template does this) | [../../04-hedera-defi/prediction-markets-on-hedera.md](../../04-hedera-defi/prediction-markets-on-hedera.md) §3 |
| USDC: mainnet `0.0.456858`, testnet `0.0.429274`, 6 decimals; accounts must associate HTS tokens | [../../README.md](../../README.md) facts 10, 14, 15 |

---

## 4. The owner's past price-market projects (design only; no code copied or run)

Read by a sub-agent with `ls`/`grep`/file reads; four claims were spot-checked here (Agari `fair.ts` formula and tie bias, Owarine fee denominator, Masayume 30 s entry buffer, Owarine 29% quoted span, Tempo D-206).

| Project (chain) | Mechanism | Odds display | Settlement | UI ideas worth keeping |
|---|---|---|---|---|
| **Masayume** (Somnia) `~/dev/hackathon/refs/masayume`, `/masayume-docs` | DreamDEX on-chain book in YES cents, zero fee, IOC with limit; a pooled `MarketMakerVault` rests post-only quotes around the mid; range tickets priced with a normal model (`RangeMath.sol`, stake = fair × (1 + margin)) | "UP 63¢"; ticket shows cost, return, max loss; "UP needs +$X" distance line | DreamDEX OracleHub; Up if close ≥ open; void pays 0.5; "all app entry lanes close 30 seconds before expiry" (`packages/core/src/constants/timing.ts`) | Live line chart with the opening price as a line; countdown turns gold at min(60 s, 0.4 × interval); "Closing in minutes / Closing this hour" groups; verdict card. Owner note: "nobody reading 1×/2×/3× knew what they were" (`ticket/LeverageChips.tsx`) |
| **Agari** (Solana, stocks) `~/dev/hackathon/agari-wt/live` | Own Anchor book, ticks 1–999, maker-price fills, no fee; house maker prices `P(close ≥ open) = Φ(ln(spot/open)/(σ·√(t/year)))` + 0.5-tick tie bias, clamp 20–980, half-spread 30 ticks, cap 50 tUSDC per Window, quotes live 120 s (`services/ops/src/actors/market-maker/seat/fair.ts`, `env.ts`) | "UP at 55¢"; "Open · closes in 2h 05m"; stale price shown apart from "Trading halted" | Exact-time verified print, never latest; void 0.5/0.5 `MissingPrint`; anyone settles; auto-payout after 300 s; entry closes 30 s before lock (`docs/plan/decisions.md` D-011, D-032) | /proof feed; "must never be empty" (D-081); pre-open post-only calls (D-088) |
| **Owarine** (Canton) `~/dev/hackathon/owarine` | "Order book → firm house quote over a published venue price ladder" (`docs/plan/00-plan.md:66`); 5 levels × 200 lots; caps 5,000 credits per market per side; quote lives 20 s; fee `⌈qty × bps × t × (1000−t) / 10¹⁰⌉` (100 bps, `packages/ledger/src/units.ts`); σ = measured median realised vol | Held price row with a 20 s countdown ring; steps Price → Sent → Confirming → Placed; revamp: "PAYS 1.9×" sticker | 2-of-3 oracle parties post exchange 1-min closes, median; void on disagreement; resolves or voids exactly once | 1-minute lane was quotable only 29% of its life (`canton-season3/context/13-revamp/AVAILABILITY-LATENCY-2026-10-07.md`), replaced by two staggered 2-minute series; chart-as-workspace; UP/DOWN turn into TRAIL/CLOSE |
| **Mitoshi on Tempo** `~/dev/hackathon/crypto-world-fair` (no folder named mitoshi-tempo exists) | Agari book in Solidity; on-chain `FairValueGuard` bounds house prices from a signed spot and per-series σ; house centres on display price × measured basis (D-206); house bid kept to T−30 s (D-194) | One-tap UP/DOWN; PnL on the line equals what CLOSE pays (D-197) | RedStone signed prints at exact T on a 10 s grid; ties Up; void pays half | D-206 measured BTC signed-value 10 s move p50 2.09 bps and found "Near the line on a 5m Window, where 1 bp is ~30–37 ticks, it left 28¢ spreads"; house agents capped "$5 a trade, $50 a day, 3 Windows and never above 90¢" with ERC-8004 identities |
| **Mitoshi ZEC** `~/dev/hackathon/mitoshi-zec` | Not a price market: fresh wallet per trade on Polymarket/Hyperliquid/Jupiter funded from shielded ZEC. Its `context/PLAN.md:7-13` records that Owarine was rejected by a judge because the venue sees positions and there was no outside demand | — | — | — |

Common pattern across his projects: the "Window" (Up wins if close ≥ open, ties Up), back-to-back auto-rolled cadences, entry closing ~30 s before the end, void refunds, permissionless or keeper settlement; whenever liquidity was thin he added a house quote priced as `Φ(ln(S/K)/(σ√t))` with a spread, per-window caps and short quote lives.

---

## 5. NOT FOUND

- Speed Markets volume and PnL **alone** on DefiLlama: NOT FOUND (searched: `overview/fees` names "thales", "speed"; `summary/fees/overtime` with three label-breakdown query forms; only a combined Overtime series is returned, though its methodology names "Speed Markets Gross Gaming Revenue"). The DAO's Dune dashboard (`dune.com/leifu/thales-speed-markets-overview`, cited in OIP-248) was not fetched.
- Source of the current SpeedMarketsAMM implementation `0x1cc7b928…0ca83c`: NOT FOUND in `smart-contract-sanctuary-arbitrum`; `thales-markets/contracts` returns 404 (private or removed).
- Omen / Gnosis FPMM usage figures: NOT FOUND on DefiLlama fees (searched "omen", "presagio", "seer", "gnosis"); DefiLlama TVL lists "Seer" (Prediction Market) at $294,969 and "OmenX" with no TVL.
- Why Limitless moved to a CLOB, and why its volume fell after July 2026: NOT FOUND (see §1.5).
- Polymarket's own announcement and date of its AMM → CLOB switch: NOT FOUND (secondary sources say end of 2022).
- What Polymarket and Kalshi do when the settlement source is missing for up/down markets: NOT FOUND in the pages fetched.
- Oracle used by Hyperliquid's recurring outcome markets: NOT FOUND.
- An automatic drawdown circuit breaker documented by any venue above: NOT FOUND.
- A Hedera oracle that serves a signed price for an exact past second without a paid key: NOT FOUND today (Pyth 401; Chainlink/Supra push too coarse; Supra pull and RedStone not verified). See §6.9.

---

## 6. Analysis (not from sources)

### 6.1 Why the other mechanisms lose for this product

- **Pari-mutuel** needs a crowd on both sides. With one or two traders a winner gets 97% of the stake back, which is a loss for being right. If the house seeds both pools to fix that, it becomes a counterparty anyway but with worse odds: with $1 house money on each side and a $1 user on UP, a winning user is paid only 1.455× and the house still loses. Odds also stay unknown until the lock, so an agent cannot compute expected value before it commits.
- **CPMM/FPMM (x·y = k)**: a 5-minute price market's true probability heads to 0 or 1 as the close nears, and anyone watching an exchange can trade the curve there first. Example: seed 25 YES + 25 NO ($25); an informed trader pushes YES to 0.90 and the pool holds 8.33 YES + 75 NO, worth $15 at the true odds (−40%), and only $8.33 if YES wins. The pm-AMM result says even the best curve loses half its value per market without fees. At 288 rounds per asset per day the seed is gone within hours. Limitless also shows AMMs invite wash trading for points.
- **LMSR**: loss is bounded (b·ln 2) but is paid every round. To make a $1 trade move the price by only ~10¢ needs b ≈ $5, a worst case of $3.47 per round. 864 rounds a day (3 assets × 288) puts the theoretical worst case near $3,000 a day.
- **Order book**: correct at scale (Polymarket, Kalshi), but empty with a handful of users; it still needs a maker, which would be the vault below. Keep it as a later layer where the vault is the backstop maker.
- **Fixed-odds vault** is what every venue built for short-dated crypto with retail flow and no crowd: Speed Markets (53,396 settled positions on Arbitrum, $8.85k USDC in that AMM today, "consistently profitable"), TurboFlow (2026, "propAMM", $48M in November), and the owner's own house quotes. It is tradable from the first trade, the payout is known at entry, and loss is bounded by caps rather than by a curve.

### 6.2 The mechanism

- **Series:** BTC, ETH, HBAR × {5 min, 15 min}, rounds on the UTC clock grid (:00, :05, …), auto-rolled. No 1-minute series at launch: the owner's Owarine measured a 1-minute lane quotable only 29% of its life, and the shorter τ makes latency more expensive (6.3).
- **Price to Beat** `K` = oracle price at the round's start second `T0`; **result** = oracle price at end second `T1`. UP wins if `price(T1) ≥ K` (ties Up: matches Polymarket, Limitless and all of the owner's projects; at 8-decimal prices the tie probability is negligible, price it in with a +0.5-tick bias like Agari).
- **Counterparty:** one vault per network holding USDC. Every position is a fixed claim: `shares × $1` if right, 0 if wrong. Treasury is the only LP at launch (Speed Markets and Overtime chose this; OIP-265 explains why).
- **Lane A, next round (always open):** buys for the next round of a series, accepted until `T0 − 10 s`. Before `K` exists, the fair odds are exactly 50/50 whatever the market does, so price = 50¢ + edge. The 10 s buffer must exceed the oracle's lag so nobody can know the Price to Beat is already stale in their favour.
- **Lane B, live round:** buys into the running round from `T0 + 5 s` until `T1 − 60 s`, priced from the latest verified oracle price `S` (≤ 5 s old):
  `fair = Φ( ln(S/K) / (σ·√(τ/yr)) )`, τ = seconds to `T1`, σ = annualised realised vol measured from the same oracle (rolling 1 h of 1-s or 10-s returns, floor 30%).
  `ask = clamp(fair + h(τ) + skew, 0.05, 0.95)`; the other side's ask is `1 − fair + h(τ) + skew'`.
- **Commit-then-price (Speed Markets TIP-202 pattern), lane B only:** the trader submits side, stake, max price; the fill uses the first oracle price published after the request lands, within 10 s, else the request is cancelled and refunded. This removes "I saw Binance move, the oracle hasn't" trades.
- **Early exit (optional, owner liked CLOSE):** the vault buys back at `fair − h(τ)` until `T1 − 60 s`; this also frees exposure.

### 6.3 Pricing numbers (worked)

- **Lag protection spread.** If the trader knows the true price `L` seconds before the oracle shows it, the edge in probability is about `φ(d)·√(L/τ)`; σ cancels. At `d = 0`: L = 2 s gives 3.3¢ at τ = 300 s, 4.6¢ at 150 s, 7.3¢ at 60 s, 10.3¢ at 30 s. So use `h(τ) = 2.5¢ + φ(d)·√(L/τ)` with `L = 2 s`, and stop live entries at 60 s. This is why Speed Markets charge more for short durations and why the owner closed entries 30 s early; his own Tempo measurement (BTC signed value moves ~2 bps in 10 s; 1 bp ≈ 3–3.7¢ near the line on a 5-minute window) says the same.
- **Example fair prices** (σ = 50%): spot 5 bps above `K` with 120 s left → UP 69.6¢; with 30 s left → 84.7¢; 5 bps below with 240 s left → UP 35.8¢.
- **Edge.** Lane A at 52.5¢ = pays 1.90× = 5% house edge on stake (Pancake takes 3% of the pot, Speed 10–12%, Polymarket 2.5% at 50¢ plus maker spread). Lane B edge is `h(τ)` per share.
- **Skew** (Speed Markets formula; its live max is 10% of stake, which is 5¢ per $1 share at 50¢): `skew = netExposure_side / cap_side × 5¢`; the other side gets half of the opposite skew as a discount. In lane A a full side costs 57.5¢ (pays 1.74×) and the empty side 50¢ (pays 2.00×), which invites the balancing trade.

### 6.4 Starting parameters

All caps are fractions of the vault's free NAV, so the same contract runs on testnet and mainnet.

| Parameter | Rule | Mainnet ($50 USDC seed) | Testnet (Circle test USDC `0.0.429274`) |
|---|---|---|---|
| Assets / series | — | BTC, ETH, HBAR × 5 m, 15 m | same, plus any asset the chosen oracle carries |
| Min stake | network fee sanity | $0.25 | $0.25 |
| Max stake per trade | 2% NAV | $1.00 | 2% of whatever is seeded (e.g. $2 at $100) |
| Max payout per position | 4% NAV | $2.00 | 4% |
| Max net exposure per asset, side and round (= what the vault loses if that side wins: payouts owed to the side − all stakes taken in the round) | 4% NAV (Speed live per-direction cap ≈ 3.4% of its AMM balance) | $2.00 | 4% |
| Max total open net exposure (all live rounds; BTC/ETH move together) | 10% NAV | $5.00 | 10% |
| Lane A price | 52.5¢ | pays 1.90× | same |
| Lane B spread | `2.5¢ + φ(d)√(2 s/τ)` | — | same |
| Skew premium max / discount | 5¢ / 2.5¢ per share | — | same |
| Lane A close | `T0 − 10 s` | — | same |
| Lane B window | `T0 + 5 s` to `T1 − 60 s` | — | same |
| Price age for quotes | ≤ 5 s (Speed live value) | — | same |
| Fill deadline after request | 10 s (Speed uses 30 s) | — | same |
| Settlement price | publish time exactly `T` (Speed) or first in `[T, T+2 s]` | — | same |
| Void | no valid price by `T1 + 10 min` → anyone may void; full refund incl. edge (Pancake refunds 100%) | — | same |
| Circuit breakers | pause new entries if: oracle older than 5 s; oracle vs a second reference > 25 bps (Agari's TSLA rule); NAV down 20% in 24 h; NAV < 70% of seed | pause at NAV < $35 | same rules |
| Positions per account per round | no limit (caps are the protection; agents can split wallets anyway) | — | — |

Risk check (Brownian gambler's-ruin approximation `P ≈ exp(−2μB/σ²)` with uninformed flow at 1.90×): stake = 2% of the vault → ~0.4% chance of ruin; 4% → ~6%; 10% → ~33%. That is why the per-trade cap is $1, not $5. By construction the worst single round loses $2 (4% of NAV) and all live rounds together lose at most $5 (10%).

### 6.5 Settlement rules

- Keeper settles at `T1 + ~3 s` by submitting the signed price for `T0` and `T1`; anyone can do the same (permissionless, Speed Markets and Agari pattern). Optionally book the settle call with the Hedera Schedule Service at round creation, as the Predera template does, with the keeper as the fast path.
- Pay winners in the settle transaction while positions per round are few, and keep a `claim` fallback for when a push fails.
- Every result shows its proof: the oracle publish time, price, and the settle transaction on HashScan.

### 6.6 What the user (and an agent) sees

- **Round card:** "BTC · 5-min · 12:05:00–12:10:00 UTC · ends in 2:41"; "Price to beat $51,385.76" drawn as a line on the live chart; current price and "UP needs +$X" (Masayume).
- **Buttons:** "UP 61¢ · pays 1.64×" and "DOWN 44¢ · pays 2.27×". Cents plus "pays N×" together; never bare multipliers (the owner's note on 1×/2×/3×).
- **Ticket:** "Stake $1.00 → get $1.64 if BTC ≥ $51,385.76 at 12:10:00 UTC. Max loss $1.00." Then "Price includes a 3¢ house spread", "Entries close at 12:09:00", "House can take $1.40 more on UP this round".
- **Next round card:** "12:10 round · UP or DOWN · pays 1.90× · starts in 2:41".
- **After:** a result stamp with the settlement price, its publish second and the transaction link; a void shows "Refunded: no oracle price at 12:10:00".
- **Agents** get the same quote as data (`side, price, payout, expiresAt, capacityLeft`) and can compute `EV = p_model × payout − stake` before committing. Pari-mutuel cannot offer that.

### 6.7 Why this is the senior choice

It is the mechanism with the longest record for exactly this product shape (Speed Markets since August 2023, profitable after the TIP-202 fixes, with live caps about the same fraction of bankroll as proposed here). It keeps the owner's proven "Window" and chart grammar. It isolates the two real risks, oracle latency and variance, behind explicit, tunable numbers, and it leaves a clean path to a peer order book later with the vault as backstop maker.

### 6.8 What would change the recommendation

- If no Hedera oracle can prove a price for an exact second (6.9), lane B and exact-second settlement both fail; fall back to settling at the first verified update after `T` with a tolerance window (Limitless rule) and keep only lane A.
- If agents prove to be informed (vault loses steadily on lane B), widen `L`, raise the cutoff to 90 s, or close lane B.

### 6.9 Open unknowns

1. **Settlement oracle on Hedera** (blocker for minute markets): Pyth's contract is on Hedera but its update API needs a key (HTTP 401 today; free trial, then paid plans = money and an account, Abu's call); Chainlink and Supra push feeds update too rarely; Supra pull and RedStone were not verified today. Needs its own research file.
2. Hedera network cost of one trade and one settle versus a $0.25 minimum stake (not measured here).
3. How fast test USDC can be collected for the testnet vault (Prism's guide cites the Circle faucet at "an additional 20 USDC every 2 hours").
4. Speed Markets' standalone volume and PnL (Dune dashboard not read).
