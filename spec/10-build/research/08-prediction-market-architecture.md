---
title: Prediction-market architecture — how Polymarket, Somnia Markets (DreamDEX), Thales Speed Markets, PancakeSwap Prediction, Limitless, Kalshi, HIP-4 and Azuro are built, and how each piece maps to Hedera for minute-scale crypto up/down rounds
last_verified: 2026-12-04
sources:
  - https://github.com/gnosis/conditional-tokens-contracts (clone eeefca6, refs/pm/gnosis_conditional-tokens-contracts)
  - https://github.com/Polymarket/ctf-exchange (clone ed5c770, archived)
  - https://github.com/Polymarket/ctf-exchange-v2 (clone ccc0596, 2026-04-13)
  - https://github.com/Polymarket/polymarket-v2-external (clone 741f8bb, 2026-09-24)
  - https://github.com/Polymarket/neg-risk-ctf-adapter (clone f78b35b)
  - https://github.com/Polymarket/uma-ctf-adapter (clone 8b76cc9)
  - https://docs.polymarket.com/llms.txt and the concepts/trading pages saved in .firecrawl/pm-arch/poly_*.md
  - https://docs.somnia.network (markets pages saved in .firecrawl/pm-arch/somnia_markets_*.md)
  - ~/dev/hackathon/refs/masayume (README, contracts/src/range/RangeReserve.sol)
  - https://docs.masayume.app/builders/dreamdex-sdk (.firecrawl/pm-arch/masayume_dreamdex.md)
  - Arbiscan-verified SpeedMarketsAMM 0x4291BFf469052A3111ee735a6eB62FaAb0978395 and SpeedMarketsAMMCreator 0xF9E7f2d5957dB3Fdf6E36C61a8A2c4068e9d2EEb (via github.com/tintinweb/smart-contract-sanctuary-arbitrum; refs/pm/thales-verified)
  - https://docs.overtime.io/introduction-to-speed-markets.md ; https://docs.thales.io/resources/smart-contract-audits.md
  - BscScan-verified PancakePredictionV2 0x18B2A687610328590Bc8F2e5fEdDe3b582A49cdA (via github.com/tangtj/bsc-contract-database; refs/pm/pancake-verified)
  - https://docs.pancake.xyz/products/prediction ; https://docs.pancake.xyz/welcome-to-pancake/audits.md
  - https://blog.pancake.xyz/articles/pancake-swap-is-integrating-chainlink-data-streams-and-automation-to-power-prediction-markets
  - https://docs.limitless.exchange (user-guide/security, smart-contracts, market-resolution; developers/amm-trading; llms.txt)
  - https://docs.kalshi.com/getting_started/market_lifecycle.md
  - https://hyperliquid.gitbook.io/hyperliquid-docs/hyperliquid-improvement-proposals-hips/hip-4-outcome-markets.md
  - https://github.com/Azuro-protocol/LiquidityTree (README via gh api)
  - https://raw.githubusercontent.com/hiero-ledger/hiero-improvement-proposals/main/HIP/hip-1215.md
  - hiero-consensus-node SchedulingConfig.java v0.79.4 (.firecrawl/pm-arch/SchedulingConfig_v0.79.4.java)
  - https://github.com/superhbar/prediction-market (refs/superhbar_prediction-market, docs/hedera-notes.md)
  - https://testnet.mirrornode.hedera.com and https://mainnet.mirrornode.hedera.com (read-only calls, 2026-12-04)
  - https://mainnet.hashio.io/api (read-only eth_call / eth_estimateGas, 2026-12-04)
  - https://rpc-mainnet-dora-2.supra.com/get_proof (keyless POST, 2026-12-04T14:34:46Z)
  - https://api.llama.fi/protocols and https://api.llama.fi/summary/fees/<slug> (2026-12-04T14:23:59Z)
  - https://www.theblock.co/post/348171 (Polymarket UMA governance attack, 2025-03-26)
---

# Prediction-market architecture, and the Hedera mapping

**What this is.** How the big prediction-market systems are built at the contract and system level
(positions, matching, settlement, keepers, oracles, admin powers), followed by the Hedera-specific facts
that decide how a minute-scale YES/NO crypto-price market should be built on Hedera EVM plus native
services. Pricing and risk maths (LMSR vs CPMM vs pari-mutuel vs oracle-priced vault) is covered by a
separate file; this one covers architecture only.

**When you need it.** Before writing the contracts, the keeper, or the round lifecycle for the product.

**Read with:** [02-prices-news-live-data.md](02-prices-news-live-data.md) (price sources on Hedera, live
checks — this file relies on its finding that Pyth is unsupported on Hedera),
[../../01-hedera-platform/hts-token-service.md](../../01-hedera-platform/hts-token-service.md),
[../../01-hedera-platform/scheduled-transactions-and-multisig.md](../../01-hedera-platform/scheduled-transactions-and-multisig.md),
[../../01-hedera-platform/fees-and-costs.md](../../01-hedera-platform/fees-and-costs.md),
[../../04-hedera-defi/prediction-markets-on-hedera.md](../../04-hedera-defi/prediction-markets-on-hedera.md),
[../../04-hedera-defi/oracles-and-live-data.md](../../04-hedera-defi/oracles-and-live-data.md).

Paths like `refs/pm/...` are relative to ``; `.firecrawl/pm-arch/...`
holds the raw doc snapshots fetched on 2026-12-04. Line numbers are in those snapshots or clones.

---

## 0. At a glance (facts only)

| System | Chain | Venue | Position representation | Who triggers settlement | Price / truth source | Admin override of outcome | Usage (source, date) |
|---|---|---|---|---|---|---|---|
| Polymarket (V1 CTF + V2) | Polygon | Hybrid CLOB: off-chain matching, on-chain settlement by operator | ERC-1155 (Gnosis CTF; V2 `PositionManager`) | UMA adapter: anyone calls `resolve` after liveness; up/down: Chainlink reporter module | UMA Optimistic Oracle; Chainlink Data Streams TWAP for up/down | V2: admin `resolveResult()` at any non-Resolved stage | TVL $298.06M; fees 24h $996,057, 30d $35.06M (DefiLlama, 2026-12-04T14:23:59Z) |
| Somnia Markets (DreamDEX) | Somnia | Fully on-chain CLOB per market (`BinaryPool`) | ERC-6909 singleton `OutcomeToken6909` | `MarketCreator` on one Somnia reactivity `Schedule` subscription; oracle answer drives resolution | OracleCore / OracleHub | NOT FOUND in docs read | NOT FOUND on DefiLlama (searched protocols dump for "somnia", "dream" 2026-12-04) |
| Thales / Overtime Speed Markets | Arbitrum, Optimism, Base, Polygon | AMM vs LP vault, one clone contract per trade | Per-trade `SpeedMarket` clone holding 2× buy-in | Whitelisted keeper or anyone with a Pyth update (`resolveMarket`) | Pyth (`parsePriceFeedUpdates` in a time window) | Whitelisted manual resolve only when user is **not** the winner; owner can resolve anything | Overtime TVL $868k; 30d fees $213,806 (DefiLlama, 2026-12-04) |
| PancakeSwap Prediction V2 | BNB Chain (Arbitrum, zkSync paused) | Pari-mutuel rounds | Per-round `ledger[epoch][user]` mapping inside one contract | Operator-only `executeRound` | Chainlink push feed `latestRoundData` | Admin can pause; no outcome override | 30d fees $296,489, all-time $17.4M (DefiLlama, 2026-12-04) |
| Limitless | Base | Forked Polymarket CTF Exchange, 3 concurrent CLOB venue versions; FPMM AMM markets still exist | ERC-1155 (Gnosis CTF) | Automatic at deadline (Pyth / Chainlink TWAP); creator wallet for custom markets; team for manual | Pyth (majority); Chainlink TWAP for 5m/15m up/down | Manual resolution for admin-created markets | TVL $318k; 30d fees $7,017, all-time $14.14M (DefiLlama, 2026-12-04) |
| Kalshi | Off-chain (regulated exchange) | Central limit order book + RFQ | Exchange ledger | Exchange (statuses determined → finalized) | Exchange | Yes (disputed/amended states) | DefiLlama TVL 0 (off-chain) |
| Hyperliquid HIP-4 | HyperCore | Merged Yes/No order book | Two side tokens per outcome | Protocol at a fixed time | HyperCore mark price | NOT FOUND | DefiLlama "Hyperliquid Outcomes" TVL 0 (2026-12-04) |
| Azuro | Polygon, Arbitrum, Linea, Gnosis | LP pool + `LiquidityTree` | NOT researched in depth | — | — | — | TVL $50k, 30d fees 0; site banner "Azuro is currently in an operational pause" (gem.azuro.org, 2026-12-04) |

---

## 1. Polymarket

### 1.1 Summary

Polymarket is a hybrid exchange. Users sign EIP-712 orders off-chain; Polymarket's matching engine
pairs them and an **operator** account submits `matchOrders` to the on-chain exchange, which moves
ERC-1155 outcome tokens and collateral atomically. Outcome tokens come from the Gnosis Conditional
Tokens Framework (CTF) in V1, and from Polymarket's own `PositionManager` (ERC-1155, UUPS, modular) in
V2. A matched BUY-YES against BUY-NO **mints** a full set from collateral; SELL-YES against SELL-NO
**merges** a set back to collateral; otherwise tokens just change hands. Event markets resolve through
the UMA Optimistic Oracle (propose, 2-hour challenge, DVM vote if disputed twice); crypto up/down markets
resolve from a Chainlink Data Streams TWAP at start and end, with no dispute game.

### 1.2 Diagram in words

```
user wallet ──signs EIP-712 order──▶ CLOB API / matching engine (off-chain)
                                          │ operator tx: matchOrders(taker, makers[])
                                          ▼
                    CTFExchange (V1) / Exchange (V2, UUPS)  ── fee to feeReceiver
                        │ COMPLEMENTARY: transfer tokens ↔ collateral
                        │ MINT: splitPosition (collateral → YES+NO)
                        │ MERGE: mergePositions (YES+NO → collateral)
                        ▼
        ConditionalTokens (ERC-1155)  /  PositionManager (ERC-1155) + BinaryModule / NegRiskModule
                        ▲ reportPayouts / reportResult
   UMA CTF Adapter ◀── UMA Optimistic Oracle (event markets)
   OracleAggregator ◀── ChainlinkReporterModule ◀── DataStore ◀── trusted priceSource writer (up/down)
                        ▼
              redeemPositions / AutoRedeemer → collateral to winners
```

### 1.3 Contracts and repo paths

| Contract | Role | Address (Polygon) | Path / line |
|---|---|---|---|
| `ConditionalTokens` (Gnosis) | ERC-1155 position ledger: `prepareCondition` L65, `reportPayouts` L78, `splitPosition` L105, `mergePositions` L165, `redeemPositions` L218, `getConditionId` L268, `getCollectionId` L276, `getPositionId` L283 | — | `refs/pm/gnosis_conditional-tokens-contracts/contracts/ConditionalTokens.sol` |
| `CTFExchange` (V1) | Operator-matched exchange; archived repo points to v2 | `0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E` | `refs/pm/Polymarket_ctf-exchange` (README) |
| `CTFExchange` (V2) | `matchOrders` L48 gated `onlyOperator notPaused` L56; `preapproveOrder` L70; `pauseTrading` L87 (`onlyAdmin`); `setFeeReceiver` L104; `setMaxFeeRate` L110 | `0xE111180000d2663C0091e4f400237545B87B996B` | `refs/pm/Polymarket_ctf-exchange-v2/src/exchange/CTFExchange.sol` |
| `NegRiskCtfExchangeV2` | Exchange for multi-outcome markets | `0xe2222d279d744050d28e00520010520000310F59` | ctf-exchange-v2 README |
| `Auth` | `onlyOperator` L23, `addAdmin` L49, `addOperator` L59 | — | `refs/pm/Polymarket_ctf-exchange-v2/src/exchange/mixins/Auth.sol` |
| Order struct | `salt, maker, signer, tokenId, makerAmount, takerAmount, side, signatureType, timestamp, metadata, builder, signature` | — | `refs/pm/Polymarket_ctf-exchange-v2/src/exchange/libraries/Structs.sol` |
| `PositionManager` (V2 external) | ERC-1155 ledger, UUPS, delegates to modules (1 = Binary, 2 = NegRisk, 3 = Combinatorial) | proxy `0x006F54F7f9A22e0000CC2AB60031000000ae9fEF` | `refs/pm/Polymarket_polymarket-v2-external/docs/architecture.md` L5–L73 |
| `Exchange` (V2 external) | EIP-712, UUPS | proxy `0xe3333700cA9d93003F00f0F71f8515005F6c00Aa` | same, L51 |
| `BinaryModule` | Binary conditions | proxy `0x1000008dD9001B968442c1000017eaE6E0dA00Ba` | same, L18 |
| `CollateralToken` | ERC-20 "PMCT", UUPS; wrap/unwrap need a `WITNESS_ROLE` co-signature | proxy `0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB` | `docs/architecture.md` L25; `docs/collateral.md` L85–L113 |
| `OracleAggregator` | Singleton: reporter, disputer, arbitrator modules; liveness 0–7 days | `0x0A0a0A0A8B00C51b7D810501b03F230028C04a87` | `docs/oracle.md` L19, L132 |
| `ChainlinkReporterModule` | Candle-based up/down: reads start and end price from a `DataStore`; `payout = endPrice >= startPrice ? 1 : 0` | proxy `0xc12EC12E0000326890Ca5560dEf5EB5C22b16814` | `src/oracle/modules/reporters/ChainlinkReporterModule.sol` L205–L233 (BUSL-1.1) |
| `AutoRedeemer` | Redeems for users | proxy `0xa1200000d0002264C9a1698e001292D00E1b00af` | V2 external README |
| `NegRiskAdapter`, `NegRiskOperator`, `Vault`, `WrappedCollateral`, `NegRiskFeeModule` | Multi-outcome: converts a set of NO tokens into YES tokens plus collateral | — | `refs/pm/Polymarket_neg-risk-ctf-adapter/src/` |
| `UmaCtfAdapter` | `initialize` stores params, prepares the CTF condition and requests the OO; anyone calls `resolve` | — | `refs/pm/Polymarket_uma-ctf-adapter/README.md` |

### 1.4 Positions

- V1: ERC-1155 on Gnosis CTF. `conditionId = keccak(oracle, questionId, outcomeSlotCount)`, then
  `collectionId`, then `positionId = getPositionId(collateralToken, collectionId)` (ConditionalTokens.sol
  L268–L283; `.firecrawl/pm-arch/poly_resources_onchain-position-data.md` L33).
- V2: ERC-1155 on `PositionManager`; the ID encodes `moduleId = positionId >> 248`, `outcomeIndex =
  positionId & 0xff`, `arity = (positionId >> 104) & 0xffff` (poly_resources_onchain-position-data.md
  L163–L168). "ERC-1155 transfer events remain the canonical input for balances" (same file L71).

### 1.5 Settlement

| Market type | Trigger | Rule | Source |
|---|---|---|---|
| Event markets (UMA) | Anyone proposes with a bond (typically $750 pUSD); 2-hour challenge period; anyone calls `resolve` on the adapter | No dispute: ~2 hours. First dispute resets the request; second goes to UMA DVM vote | poly_concepts_resolution.md L37, L56, L64, L106; uma-ctf-adapter README |
| Up/down (5m, 15m, 1h…) | Chainlink TWAP stream | "The TWAP at the start sets the **price to beat**… the TWAP at that time sets the **final price**"; Up when final ≥ price to beat | poly_concepts_resolution.md L116–L124 |
| V2 on-chain path for up/down | `report(requestId)` on `ChainlinkReporterModule`, `whenUnpaused` | Reads `startPrice`/`endPrice` from the `DataStore`; "We do not check timestamp here" | ChainlinkReporterModule.sol L205–L225 |

V2 trust model, verbatim from `refs/pm/Polymarket_polymarket-v2-external/docs/oracle.md`:
- L220 "`priceSource` writer is fully trusted"; L234 "The module does not verify Chainlink Data Streams
  report signatures, Merkle proofs, or committee attestations onchain."
- L256 "**Recommended threshold:** set `reporterThreshold >= 2` whenever `ChainlinkReporterModule` is one
  of the reporters for a production event."
- L69 "An admin can call `resolveResult()` at any non-Resolved stage to force-finalize a condition."

### 1.6 What runs off-chain

- Order book, matching, the operator that submits `matchOrders` (CTFExchange.sol L48–L56).
- Taker delay: "used on selected crypto and finance up/down markets. The order is held for 250 ms, then
  validation runs again" (poly_concepts_order-lifecycle.md L62; flag `itode: true`).
- After a matching-engine restart, "it enters post-only mode for two minutes" (poly_trading_matching-engine.md L31).
- Order heartbeat: "Keep sending accepted heartbeats every 5 seconds" or open orders are cancelled
  (poly_api_predictions.txt L77).
- The Data Streams → `DataStore` writer pipeline (oracle.md L218–L236).

### 1.7 Fees, upgradeability and admin powers

- Taker fee `fee = C × feeRate × p × (1 - p)` (poly_trading_fees.md L22); BTC 5-minute and 15-minute
  up/down use feeRate 0.05, makers 0 (L37, L60).
- V2 exchange: admin can `pauseTrading`, set fee receiver, set `maxFeeRate` (CTFExchange.sol L87–L110).
- V2 external: `PositionManager`, `CollateralToken`, modules, `OracleAggregator`, `Exchange`, routers,
  `AutoRedeemer` are all UUPS proxies (docs/architecture.md L89–L91).
- Operators or admins can edit a request's config and pause markets for any non-Resolved request
  (docs/oracle.md L258–L262).

### 1.8 Audits and incidents

- V1 exchange: ChainSecurity (`refs/pm/Polymarket_ctf-exchange/audit/ChainSecurity_Polymarket_Exchange_audit.pdf`).
- V2 exchange: Quantstamp and Cantina, March 2026 (`refs/pm/Polymarket_ctf-exchange-v2/README.md` L41–L42).
- V2 external: 18 reports from Cantina, Certora, Pashov, Quantstamp, SigmaPrime and Zellic, April–August
  2026, including "Oracle Subsystem - Cantina - July 2026.pdf" and "Oracle Subsystem - Certora - July
  2026.pdf" (file names in `refs/pm/Polymarket_polymarket-v2-external/audit/`).
- UMA adapter: OpenZeppelin (uma-ctf-adapter README).
- Incident: March 2025, a large UMA holder's vote decided a ~$7M market's resolution; Polymarket called
  it "unprecedented" (https://www.theblock.co/post/348171, 2025-03-26).

### 1.9 Gas (Polygon, `refs/pm/Polymarket_ctf-exchange-v2/README.md` L144–L152, V2 column)

| Match type | Gas |
|---|---|
| Complementary, 1 maker | 134,594 |
| Mint | 278,853 |
| Merge | 248,241 |

---

## 2. Somnia Markets (DreamDEX) and Masayume's vault pattern

### 2.1 Summary

Somnia Markets is a fully on-chain order-book venue on Somnia. Each binary market trades on one
`BinaryPool` whose single book takes four order kinds (`BUY_YES`, `SELL_YES`, `BUY_NO`, `SELL_NO`); NO
orders are price-inverted onto the YES book. A match fills by one of four paths: direct YES swap, direct
NO swap, **mint a pair** (a YES buyer and a NO buyer both pay collateral), or **burn a pair** (a YES
seller and a NO seller are paid out). Positions are ERC-6909 ids on one `OutcomeToken6909` singleton.
Rolling crypto series (1m/5m/15m/1h/4h/24h) are rolled by a `MarketCreator` contract driven by **one**
Somnia reactivity `Schedule` subscription; each new market's strike is the previous market's close.
Masayume (Abu's earlier entry) built house-vault products on top.

### 2.2 Diagram in words

```
Somnia Schedule precompile (0x0100) ── one live subscription ──▶ MarketCreator.callback()
     gas-bounded loop over due series ─ spill to next block if gas runs low ─ re-arm Schedule
        │ for each due series: lock old market, reuse a released BinaryPool (pool nonce → new yes/no ids)
        │ or deploy one, set strike = previous close, schedule the oracle question
        ▼
BinaryPool (CLOB) ── fills: DIRECT_YES | DIRECT_NO | MINT_A_PAIR | BURN_A_PAIR ── OutcomeToken6909
        ▲ orders escrow worst-case collateral or outcome tokens; refunds to vault balance
OracleCore emits AnswerPosted ──▶ OracleHub (reactive subscription) ──▶ binary settlement module
        └─ voidExpired() (anyone) if no answer in time → Voided, refund per void policy
redeem at Resolved / Voided; settlement fee skimmed once on the first winning redeem
```

### 2.3 Contracts and facts

| Item | Fact | Source |
|---|---|---|
| Package | `@somnia-chain/markets-sdk` 0.28.1 used by Masayume; npm latest 0.34.0 (modified 2026-11-30) | `~/dev/hackathon/refs/masayume/README.md`; npm registry |
| Upstream contracts (Shannon testnet 50312) | `BinaryMarketsModule 0x3ecC694Cef705358864a646142ac17A90E29e388`, `binaryPoolImpl 0x82A1FcdaA2daC2fC7D5f9909D43E68021eE966FD`, `binarySettlement 0xbF4a49e0Dfd092e5FBE8E5761064C49533e6Ed23`, `clobFactory 0xb2BE8EE02F96379DB75f01802384593EBa9bfF04`, `MarketsCore 0x2802504314685D89bF6C992CA5a8e7cC78bc0294`, `OracleHub 0xe40db387cC98601Dd11bd634fF2f3AD5686dE32b`, `marketCreator 0x138CfA6b80475b8c03d7E468b2442278E51e645a` | Masayume README |
| `OutcomeToken6909` | `0xB52c5934113Af5c0Bb20eb3C72290C8215f755b9`; `yesId`/`noId` are ERC-6909 ids on it | somnia_markets_somnia-markets_contracts.md L63, L306 |
| Lifecycle | "`Listed → Trading → Locked → (Settling) → Resolved | Voided`"; cancel stays open through `Locked`; `redeem` opens at Resolved/Voided; `Finalized` once the settlement snapshot is taken | contracts.md L323–L327; typescript_binary.md L29 |
| Order kinds | `enum OrderKind { BUY_YES, SELL_YES, BUY_NO, SELL_NO }` | contracts.md L336, L774 |
| Escrow | "Placement escrows worst-case value up front"; BUY locks collateral, SELL locks outcome tokens; refunds land in the vault balance | contracts.md L355–L374 |
| Fill paths | `BUY_YES × SELL_YES` DIRECT_YES; `BUY_YES × BUY_NO` MINT_A_PAIR; `SELL_YES × SELL_NO` BURN_A_PAIR | contracts.md L412–L415 |
| Settlement fee | Skimmed by the pool "On a **resolved** market (never a voided one)" | contracts.md L396 |
| Rolling series | `MarketCreator` "runs the whole protocol off **one** Somnia reactivity `Schedule` subscription"; "a **gas-bounded loop**"; arms "a sub for the **next block** to finish the spill"; "Exactly one subscription is ever live" | typescript_binary.md L52–L58 |
| Strike | "each market's `strike` is the previous market's closing price" | typescript_binary.md L39–L40 |
| Resolution | OracleCore emits `AnswerPosted(...)`; `OracleHub` subscribes; "`voidExpired()` can also emit `Voided` without an oracle answer" | typescript_binary.md L99–L104 |
| Pool recycling | A released pool hosts the next market; a pool nonce gives new yes/no ids | `.firecrawl/pm-arch/somnia_markets_somnia-markets_typescript_explanation_binary-pool-recycling.md` |
| Upgradeability, audits, incidents | NOT FOUND (searched the six Somnia markets pages and Masayume README for "audit", "upgrade", "incident") | — |
| Usage | NOT FOUND on DefiLlama (searched protocols dump 2026-12-04T14:23:59Z) | — |
| Source repo | `somnia-chain/somnia-markets` not resolvable on GitHub (gh api, 2026-12-04) | — |

### 2.4 Masayume `RangeReserve` (house-vault pattern on top of an oracle)

`~/dev/hackathon/refs/masayume/contracts/src/range/RangeReserve.sol` (274 lines):

| Function | Line | What it does |
|---|---|---|
| `supply` / `withdraw` | L47 / L61 | LP shares in the house reserve |
| `openRange` | L79 | User stakes; the reserve locks `maxPayout − stake` from house liquidity |
| `checkCapacity` / `_requireCapacity` | L131 / L245 | Order: free liquidity, then global exposure cap, then per-expiry sub-cap |
| `settle` | L140 | Permissionless and idempotent; reads `hub.pullNumericAnswer` (`_answer` L236) |
| `voidStale` | L165 | Void when no answer arrives in time |
| `claim` | L178 | Winner pull-payment |

---

## 3. Thales / Overtime Speed Markets

### 3.1 Summary

Speed Markets are fixed-odds up/down bets against an LP vault (the AMM). The strike is the Pyth price at
the moment of purchase, so every position is a 50:50 bet paying 2× minus fees. Each trade deploys a
minimal-proxy `SpeedMarket` clone that holds 2× the buy-in (the user's stake plus the AMM's matching
amount). Risk is bounded by per-asset and per-asset-per-direction caps. Resolution needs a Pyth price
update whose publish time falls in `[strikeTime, strikeTime + maximumPriceDelayForResolving]`. To stop
front-running of the strike, the newer flow is two-step: the user records a pending order, then a
whitelisted keeper creates the markets with a fresh Pyth update and drops stale pending orders.

### 3.2 Diagram in words

```
user ── addPendingSpeedMarket(params) ──▶ SpeedMarketsAMMCreator (pending queue)
keeper (whitelisted) ── createFromPendingSpeedMarkets(pythUpdate) ──▶ drop entries older than maxCreationDelay,
                                                                      check strike slippage
        ▼
SpeedMarketsAMM._createNewMarket: checks asset, buy-in bounds, time to maturity; risk caps + fee;
  Pyth.updatePriceFeeds + getPriceUnsafe → strike; Clones.clone(SpeedMarket); transfer 2× buy-in to clone
        ▼
anyone/keeper ── resolveMarket(market, pythUpdate) ── parsePriceFeedUpdates(window strikeTime..+delay)
        ▼ SpeedMarket.resolve (onlyAMM) → pays user 2× or returns to AMM/LP
```

### 3.3 Contracts and code

Arbiscan-verified copies in `refs/pm/thales-verified/` (the public `thales-markets/contracts` repo returned
404 on 2026-12-04):

| Item | Line | Fact |
|---|---|---|
| `contract SpeedMarketsAMM is Initializable, ProxyOwned, ProxyPausable, ProxyReentrancyGuard` | L34 | Upgradeable proxy, owner, pausable |
| Risk state | L61, L79 | `maxRiskPerAsset`, `maxRiskPerAssetAndDirection` |
| `_handleRiskAndGetFee` | L234–L278 | `currentRiskPerAsset[asset] += buyinAmount * 2 - …; require(… <= maxRiskPerAsset[asset], "Risk per asset exceeded")` (L265–L266) |
| `_createNewMarket` | L308–L382 | Requires supported asset, `minBuyinAmount ≤ buyin ≤ maxBuyinAmount`, `minimalTimeToMaturity`, `maximalTimeToMaturity` (L319–L322); `updatePriceFeeds` then `getPriceUnsafe` (L327–L330); clones and funds `buyinAmount*2` |
| `_resolveMarket` | L435–L454 | `parsePriceFeedUpdates(priceUpdateData, priceIds, strikeTime, strikeTime + maximumPriceDelayForResolving)` |
| `resolveMarketsBatch` | L420 | Batch resolve |
| `_resolveMarketManually` | L478–L485 | `require(canResolveMarket(_market) && !isUserWinner, "Can not resolve manually")` |
| `resolveMarketAsOwner` | L473 | Owner resolves with any price |
| `transferAmount` | L520 | `onlyOwner` moves funds |
| `SpeedMarket.resolve` | L2157 | `onlyAMM` |
| Creator `addPendingSpeedMarket` | L95 | (`..._SpeedMarketsAMMCreator.sol`) |
| Creator `createFromPendingSpeedMarkets` | L118–L139 | Whitelisted caller (L123); drops entries older than `maxCreationDelay` (L139) |

### 3.4 Parameters (docs)

From `.firecrawl/pm-arch/overtime_introduction-to-speed-markets.md`: "a winning trader will see a 2x
payout (minus the quoted LP fee and a fixed 2% Safebox fee)" (L21); "minimum epoch of 1 minute" (L33);
max 24 hours (L34); "minimum buy-in will be 3 USD, with a maximum of 200 USD" (L47); "AMM Risk Cap per
Asset per Day will begin at 5000 USD" (L48); prices from Pyth Benchmarks, "updated every second" (L27).

### 3.5 Audits, incidents, usage

- Audit: Decurity "thales-market-speedmarkets-audit-report-1.1.pdf" listed on
  https://docs.thales.io/resources/smart-contract-audits.md (fetched 2026-12-04T14:34Z, L8).
- Incidents: NOT FOUND (searched Overtime/Thales docs snapshots for "exploit", "incident", "hack").
- Usage: Overtime (all products, not Speed alone) TVL $868k, 30d fees $213,806 (DefiLlama 2026-12-04).

---

## 4. PancakeSwap Prediction V2

### 4.1 Summary

A pari-mutuel game in one contract: every 5 minutes an operator calls `executeRound`, which locks the
current round at the Chainlink price, closes the previous round at the same price, and opens the next.
Bets are a `ledger[epoch][user]` entry inside the contract (no position token). Winners split the pot
minus a treasury fee; on a tie the house takes everything. If the operator does not end a round within
`bufferSeconds`, the round becomes refundable. Contracts cannot bet (`notContract`).

### 4.2 Diagram in words

```
operator (keeper) ──every interval──▶ executeRound():
     price = oracle.latestRoundData()  (roundId must increase; age ≤ oracleUpdateAllowance)
     _safeLockRound(current, price) ; _safeEndRound(previous, price) ; _calculateRewards(previous)
     _startRound(next)
users (EOA only) ── betBull / betBear(epoch) during the open window ──▶ ledger[epoch][user]
users ── claim(epochs[]) ──▶ claimable() or refundable() (not ended within bufferSeconds)
admin ── pause / unpause (needs genesisStartRound + genesisLockRound again), claimTreasury, setters
```

### 4.3 Contract (BSC `0x18B2A687610328590Bc8F2e5fEdDe3b582A49cdA`)

`refs/pm/pancake-verified/PancakePredictionV2_0x18B2A687.sol`:

| Item | Line |
|---|---|
| `MAX_TREASURY_FEE = 1000` (10%) | L708 |
| Modifiers incl. `onlyOperator`, `onlyAdmin`, `notContract` | L769–L786 |
| `betBear` / `betBull` | L827 / L852 |
| `claim` | L877 |
| `executeRound` | L913–L931 |
| `genesisLockRound` / `genesisStartRound` | L937 / L956 |
| `pause` / `unpause` / `claimTreasury` | L968 / L990 / L978 |
| `claimable` / `refundable` | L1144 / L1163 |
| `_calculateRewards` (tie: house wins) | L1177 |
| `_getPriceFromOracle` (roundId must increase, `oracleUpdateAllowance`) | L1319–L1331 |

### 4.4 Docs facts

`.firecrawl/pm-arch/pancake_prediction.md` and `pancake_prediction_faq.md`: rounds every 5 minutes (L29);
fee 3% of each pot (L30); "**Tie** (Locked Price = Closed Price): House wins all bets" (L44);
"Cancelled: e.g. Oracle failure, users are refunded" (L48); Chainlink price "updates in intervals of up to
20 seconds" (L59); 30 seconds between rounds and the "flip" effect when the oracle updates while the
next-round tx is mined (FAQ L58); pauses when the oracle has not posted or a tx is "stuck in the mempool for
longer than 15 blocks" (FAQ L107–L108). Arbitrum and zkSync markets paused (L18). On Arbitrum PancakeSwap
used Chainlink Data Streams + Automation to "access fresh price data on-demand at the start and end of each
prediction round" (blog, 2023-12-19).

### 4.5 Audits, incidents, usage

- Audit: PeckShield Prediction V2 report, Aug 2021 (https://docs.pancake.xyz/welcome-to-pancake/audits.md L67).
- Incidents: NOT FOUND (web search for PancakeSwap Prediction exploit, 2026-12-04; docs FAQ only explains the "flip" timing effect).
- Usage: 30d fees $296,489, all-time $17.4M (DefiLlama fees summary, 2026-12-04).

---

## 5. Limitless

### 5.1 Summary

Limitless (Base) started with FPMM AMM markets and now runs mostly a central limit order book that is a
fork of Polymarket's CTF Exchange on top of Gnosis CTF, plus NegRisk for multi-outcome markets. Three venue
versions (v1, v2, v3) run at the same time. Short-cadence crypto up/down markets resolve from a Chainlink
TWAP; most other markets from Pyth; user-created markets are resolved by the creator's wallet.

### 5.2 Facts

| Item | Fact | Source |
|---|---|---|
| CLOB | "Orders are signed off-chain with EIP-712 and matched on-chain against the CTF… deployed in three concurrent versions (v1, v2, v3)" | limitless_user-guide_security.md L25 |
| NegRisk | Adapter, exchange, fee module, vault, operator; three versions | security.md L29; smart-contracts.md L54–L87 |
| Fork | `limitless-labs-group/limitless-ctf-exchange`; adds `LIMITLESS_SAFE` signature type; "These changes are not covered by the upstream ChainSecurity audit." | security.md L44–L50 |
| AMM still live | "Use AMM endpoints when the market is an FPMM AMM market" | limitless_developers_amm-trading.md L21 |
| Resolution | Pyth "majority"; "Chainlink TWAP: Short-cadence crypto up/down markets (5-minute and 15-minute)"; creator wallet for custom markets ("Limitless syncs it every 15 minutes"); manual 24–72 h | limitless_user-guide_market-resolution.md L54–L63 |
| TWAP tolerance rule | "The report at the exact resolution time is used first. If it is unavailable, the first Chainlink observation within the market's stated tolerance window is used. If no report exists in that window, the market is not resolved automatically" | market-resolution.md L74 |
| Maker heartbeat | "If updates stop and the deadline passes, Limitless starts canceling your open orders across all markets" | limitless_llms.txt L130 |
| Why it moved from AMM to CLOB | NOT FOUND (searched Limitless docs snapshots and two web searches, 2026-12-04; only third-party commentary) | — |
| Usage | TVL $318k; 30d fees $7,017; all-time $14.14M (DefiLlama, 2026-12-04) | — |

---

## 6. Short notes: Kalshi, Hyperliquid HIP-4, Azuro, Myriad

| System | Architecture facts | Source |
|---|---|---|
| Kalshi | Centralized, regulated exchange; markets grouped by series templates. Statuses `initialized → active → inactive/closed → determined → (disputed → amended) → finalized`; after `determined` "A settlement timer then runs for `settlement_timer_seconds`… the result may be disputed" | `.firecrawl/pm-arch/kalshi_lifecycle.md` L17–L24, L67–L71 |
| Hyperliquid HIP-4 | "Outcomes are fully collateralized contracts that settle within a fixed range"; two side tokens; "The order books of Yes and No tokens for the same outcome are merged"; "The first market is a recurring binary outcome that settles daily at 06:00 UTC to the BTC mark price" | hl_hip4.md L7, L11, L17, L19 |
| Azuro | LP pool accounting with a `LiquidityTree` segment tree; site shows "Azuro is currently in an operational pause" | `gh api repos/Azuro-protocol/LiquidityTree/readme`; gem.azuro.org (2026-12-04) |
| Myriad | DefiLlama lists chains Abstract, Binance, Linea; TVL $168,741; 30d fees $154.7. Contract architecture NOT FOUND (not researched beyond DefiLlama) | api.llama.fi, 2026-12-04T14:23:59Z |

---

## 7. The same jobs, side by side (facts from sections 1–5)

| Job | Polymarket | Somnia Markets | Thales Speed | PancakeSwap V2 | Limitless |
|---|---|---|---|---|---|
| Who creates a round | Polymarket (operator / API) | `MarketCreator` on one `Schedule` subscription, gas-bounded loop | Each trade (clone per trade) | Operator `executeRound` opens the next | Limitless / creators |
| Strike or "price to beat" | TWAP at start | Previous market's close | Pyth price at purchase (keeper-created, with slippage check) | Chainlink price at lock | TWAP at open (`metadata.openPrice` for Pyth markets) |
| Settlement price rule | TWAP at end ≥ start → Up | Oracle answer via OracleHub | Pyth update with publish time in `[strikeTime, strikeTime + maximumPriceDelayForResolving]` | `latestRoundData`, roundId must increase, age ≤ `oracleUpdateAllowance` | Exact-time report, else first observation inside a stated tolerance |
| No price in time | NOT FOUND for up/down | `voidExpired()` by anyone | Owner / whitelisted manual resolve | `refundable` after `bufferSeconds` | "not resolved automatically" |
| Latency / front-run guard | 250 ms taker delay on up/down | NOT FOUND | Two-step pending order + whitelisted keeper + `maxCreationDelay` + strike slippage | Bets close before the round locks | Maker heartbeat cancel |
| Manual outcome power | Admin `resolveResult()` any time before Resolved | NOT FOUND | Manual only when the user is **not** the winner; owner unrestricted | None (pause only) | Team for manual markets |
| Smart-contract traders | Yes (`POLY_1271` signature type) | NOT FOUND | NOT FOUND | No (`notContract`) | Yes (`LIMITLESS_SAFE`, EIP-1271) |

---

## 8. Hedera mapping (facts)

### 8.1 Position representation

| Option | Cost per round | Cost per user | Wallet display | Fit for thousands of 1-minute rounds | Sources |
|---|---|---|---|---|---|
| HTS fungible token per outcome per round (Predera's pattern: `stake` mints and transfers an HTS outcome token) | `TokenCreate` $1.00, +20% through an EVM system contract (`EvmDispatchSurcharge`); about 190k gas plus about $1 from a contract; 2 tokens per round | Association per token: `TokenAssociate` $0.05, or auto-association ≈ 750k gas on first receipt (≈ 0.65 HBAR first stake vs ≈ 0.04 HBAR later) | HTS tokens are native to Hedera wallets | 3 assets × 1,440 rounds/day × 2 tokens × ≥ $1.20 ≈ **$10,368 per day** (derived) | fees-and-costs.md L73, L139; Predera `docs/hedera-notes.md` L21–L23, L64–L65 |
| One HTS NFT collection, one serial per position | `TokenMint` non-fungible $0.02 per position | One association to the collection | NOT FOUND (no HashPack statement found for HTS NFTs in docs read) | Cost scales with trades, not rounds | fees-and-costs.md L77 |
| ERC-1155 / ERC-6909 contract token (Polymarket, Somnia) | Storage writes only (gas) | None: "Contract tokens do not need this" (association) | HashPack shows ERC-20 contract tokens only after a manual add ("requires you to add them to be displayed manually"); ERC-1155/6909 display NOT FOUND | Scales with trades | hts-token-service.md L49, L75–L76; tokens-and-test-assets.md L120 |
| Internal ledger in the market contract (PancakeSwap `ledger[epoch][user]`) | None | None | Not in wallets; app and mirror-node events only | Scales with trades | PancakePredictionV2 L827–L877 |

Other facts that bear on positions:
- "no limit on the number of token IDs that can be associated" to one account (HIP-367) — hts-token-service.md L85.
- HTS system-contract calls "return a response code and often do not revert. `22` is success" — gotchas.md #19.
- Mint ≈ 44k gas, transfer ≈ 43k gas (Predera hedera-notes L22). HIP-719 `associate()` from an account
  with no free slots used 726,488 gas (same file L79).

### 8.2 Collateral

| Asset | Mainnet | Testnet | Facts | Source |
|---|---|---|---|---|
| Circle USDC (HTS) | `0.0.456858` = `0x000000000000000000000000000000000006f89a`, 6 decimals, treasury `0.0.439909`, admin/freeze/supply keys | `0.0.429274` = `0x0000000000000000000000000000000000068cda`, 6 decimals | Receiving account needs an association or a free auto-association slot; issuer holds a freeze key | hts-token-service.md L171–L185 |
| SaucerSwap test USDC | — | `0.0.5449` = `0x0000000000000000000000000000000000001549` | "**not Circle's**"; the USDC in SaucerSwap testnet pools and Bonzo testnet reserves | tokens-and-test-assets.md L68 |
| HBAR | native | native | No association. `msg.value` arrives in tinybar (8 decimals) inside the EVM; JSON-RPC sends weibar (1 HBAR = 1e18) | Predera hedera-notes L13 |

- How a contract pulls HTS USDC: "account key signatures cannot provide authorization for contract
  actions." A contract can move a user's HTS tokens "only if the user approved an allowance for it"
  (hts-token-service.md L139–L142). The ERC-20 facade at the token's long-zero address exposes
  `allowance`, `approve`, `transferFrom` (HIP-376; hts-token-service.md L144–L154). Native
  `CryptoApproveAllowance` costs $0.05 (fees-and-costs.md L63).
- The market contract itself must be associated to hold USDC; HIP-719 facade `associate()` /
  `isAssociated()` (hts-token-service.md L83–L84).
- Testnet funding: Circle faucet "20 testnet USDC… an additional 20 USDC every 2 hours" (as described by
  Prism's guide) after associating `0.0.429274`; SaucerSwap testnet swap for `0.0.5449`
  (tokens-and-test-assets.md L89–L90).

### 8.3 Price source for minute-boundary settlement on Hedera

Most of this table comes from the live checks in [02-prices-news-live-data.md](02-prices-news-live-data.md);
rows marked "this file" were measured here.

| Source | Type | Fresh enough for a 1-minute boundary? | Proof for an exact time? | Key / account | Gas to verify | Source |
|---|---|---|---|---|---|---|
| Chainlink Data Feeds | Push | No: heartbeat 86,400 s, deviation 0.5%; observed gaps between updates 120–2,250 s | No | None | read only | 02 L38–L63 |
| Supra push (`getSvalue`) | Push | No: "Frequency: 1 hr, Deviation Threshold: 0.5%" mainnet; BTC/ETH stale on both networks | No | None | read only | 02 L94–L114 |
| **Supra DORA v2 pull** | Pull: keyless proof from `POST /get_proof`, verified by `verifyOracleProofV2(bytes)` on the pull contract | Yes: new signed price about every 1 s; returns a per-pair **millisecond timestamp** | Server serves **latest only** ("no 'proof for time T' call"); old proofs still verify | None | 389,982 (1 pair), 442,066 (3 pairs) (02 L134); **739,320 for pairs 432, 18, 19** (this file, `eth_estimateGas` mainnet 2026-12-04T14:34:51Z) | 02 L116–L137 |
| Pyth | Pull | Pyth lists Hedera mainnet and testnet under "Chains No Longer Supported"; stored prices frozen | `parsePriceFeedUpdates` unusable here | Hermes and Benchmarks need a key; Benchmarks `/v1/updates/price/{ts}` returned **401 "unauthorized"** (this file, 2026-12-04T14:30:34Z) | — | 02 L143–L156 |
| Chainlink Data Streams | Pull | Sub-second; verifier proxies deployed on Hedera (mainnet `0x38818Ba0e01E7743F5c001e8Aae095dE56a137db`, testnet `0x57A97148C1fa50f35F0639f380077017D8893b6b`) | Yes (reports are timestamped) | "All Data Streams subscriptions are paid. There is no free account tier." | NOT FOUND (no Hedera measurement) | 02 L83–L90 |
| Exchange-rate system contract `0x168` | Network rate | — | — | — | — | Docs: "should _not_ be treated as a live price oracle" (fees-and-costs.md L184–L185) |

Live Supra checks made for this file (Hashio mainnet, `cast call` of `verifyOracleProofV2(bytes)` on
`0x41AB2059bAA4b73E9A3f55D30Dff27179e0eA181`):

| UTC | What | Result |
|---|---|---|
| 2026-12-04T14:34:46Z | `POST https://rpc-mainnet-dora-2.supra.com/get_proof` `{"pair_indexes":[18,19,432],"chain_type":"evm"}` | 4,845-byte JSON; proof saved in the session scratchpad (not in `context/`) |
| 2026-12-04T14:34:51Z | Verify the fresh proof | Returned pairs `[432, 18, 19]` (order differs from the request), prices HBAR_USD 0.0481 (18 decimals), BTC_USD 51,789.43, ETH_USD 1,586.655 (8 decimals), timestamps 1796394887167 / 1796394886184 / 1796394886184 ms (= 14:34:47.167Z / 14:34:46.184Z) |
| 2026-12-04T14:38:22Z | Verify the same proof again (≈ 3.5 min old) | Same values returned; not rejected |
| 2026-12-04T14:41:34Z | Verify the same proof again (≈ 6.8 min old) | Same values returned; not rejected |

Security history: Bonzo's 11 July 2026 report attributes an ≈ $9.05M loss to the Supra verifier accepting a
forged update for pair 425 (SAUCE/wHBAR) on the same mainnet pull contract (02 L136;
oracles-and-live-data.md L105). Pair quality tiers: BTC_USD 18, ETH_USD 19, HBAR_USD 432 are "Standard"
(min 6 sources); BTC_USDT 0, ETH_USDT 1, HBAR_USDT 75 are "Premium" (min 8 sources) (02 L137).

### 8.4 Who starts and settles rounds: off-chain keeper vs Hedera Schedule Service (HSS)

| Fact | Source |
|---|---|
| HSS system contract `0x16b`: `scheduleCall(address to, uint256 expirySecond, uint256 gasLimit, uint64 value, bytes callData)` (`0x6f5bfde8`), `scheduleCallWithPayer` (`0xe6599c18`), `executeCallOnPayerSignature` (`0x105772b2`), `hasScheduleCapacity(uint256 expirySecond, uint256 gasLimit)` view (`0xdfb4a999`) | `.firecrawl/pm-arch/hip-1215.md` L77–L81 |
| HIP-1215 status Final, release v0.68; mainnet runs v0.79 | scheduled-transactions-and-multisig.md L183 |
| `scheduleCall` "do not revert"; failure returns a code and the zero address; a busy second returns `SCHEDULE_EXPIRY_IS_BUSY` | hip-1215.md L89; gotchas.md #37 |
| `hasScheduleCapacity` true ⇒ a following valid `scheduleCall` for that second "will _also_ succeed" | hip-1215.md L104–L109 |
| `findAvailableSecond()` pattern: probe later seconds with PREVRANDAO jitter | hip-1215.md L123–L142 |
| Code defaults at v0.79.4: `schedulableCapacityFraction` 1:10, `maxExecutionsPerUserTxn` 100, `maxTxnPerSec` 100, `maxNumber` 10,000,000, `maxExpirationFutureSeconds` 5,356,800 (62 days), `whitelist` (network-overridable) | SchedulingConfig_v0.79.4.java L14–L28 |
| `ScheduleCreate` $0.01, plus $0.09 `ScheduleCreateContractCallBase` for a contract call; +20% when made through an EVM system contract | fees-and-costs.md L114–L115, L139 |
| Measured (Predera, testnet, Oct 2026): `scheduleCall` ≈ 1.46M gas in a normal tx (a 600k limit fails); horizon true at +62 days, false at +63; the call runs at its booked second as `CONTRACTCALL` with `scheduled=true`; inside it `msg.sender == address(this)`; it can book the next call only with a 2.5M gas limit; a scheduled `settle` used 127,252 gas billed 0.104 HBAR; booking a retry from inside a scheduled call cost 1.17–1.22 HBAR; a scheduled call that reverts "Is still billed to the contract"; Hashio gas estimation for HTS/HSS calls "Unreliable" | Predera `docs/hedera-notes.md` L30–L35, L46, L55 |
| The scheduled call's `callData` is fixed when it is booked (signature above), and Supra's proof server serves only the latest price (02 L124). So a scheduled call booked earlier cannot carry a pull-oracle proof for its own expiry second; it can only read prices already on-chain (push feeds or proofs someone else stored) | derived from hip-1215.md L77 and 02 L124 |
| Precedents: PancakeSwap uses an operator keeper (`executeRound`); Thales a whitelisted keeper plus permissionless resolve; Somnia one reactivity subscription that batches every due series per boundary | sections 2–4 |

### 8.5 Gas and fee reference (Hedera)

Gas price: docs $0.0000000852 per gas; live 173 tinybar/gas on mainnet and testnet (fees-and-costs.md
L106, L192); only used gas is charged since HIP-1249 (smart-contracts-and-evm.md L66); relay
`MAX_TRANSACTION_GAS_LIMIT` 15,000,000 (smart-contracts-and-evm.md L111).

| Action | Gas or fee | ≈ USD at $0.0000000852/gas | Source |
|---|---|---|---|
| Predera `createMarket` (2 HTS tokens + schedule) | 1,945,021 gas, value 35 HBAR | gas ≈ $0.166 + token fees | testnet mirror, contract `0.0.10842764`, selector `0x5957d98e`, tx `0x129670f8…7f7a` (read 2026-12-04T14:28:09Z) |
| Predera `stake` (HTS mint + transfer) | 819,553 first; ≈ 802k later | ≈ $0.068 | same, selector `0xabe50f19`, tx `0x32ace57e…e471` |
| Predera `redeem` | 71,918 | ≈ $0.006 | same, selector `0xe43f80a5` |
| Predera `withdrawReserve` | 51,036 | ≈ $0.004 | same, selector `0x3e696f38` |
| Predera deploy | 5,529,580 | ≈ $0.47 | same |
| HSS `scheduleCall` (normal tx) | ≈ 1.46M gas | ≈ $0.124 | Predera hedera-notes L30 |
| Scheduled `settle` execution | 127,252 gas, billed 0.104 HBAR | — | Predera hedera-notes L35 |
| Supra `verifyOracleProofV2`, 3 pairs | 442,066 – 739,320 gas | ≈ $0.038 – $0.063 | 02 L134; this file 14:34:51Z |
| Supra `verifyOracleProofV2`, 1 pair | 389,982 gas | ≈ $0.033 | 02 L134 |
| Polygon reference: Polymarket V2 complementary match | 134,594 gas | (Polygon) | ctf-exchange-v2 README L144 |
| `TokenAssociate` | $0.05 | — | fees-and-costs.md L75 |
| `TokenCreate` | $1.00 (+20% via system contract) | — | fees-and-costs.md L73, L139 |
| `TokenMint` fungible / NFT | $0.001 / $0.02 | — | fees-and-costs.md L76–L77 |
| `CryptoApproveAllowance` | $0.05 | — | fees-and-costs.md L63 |
| `ConsensusSubmitMessage` (HCS log line) | $0.0008 | — | fees-and-costs.md L90 |
| `EthereumTransaction` | $0.00 when successful, plus gas | — | fees-and-costs.md L102 |

### 8.6 Derived cost math (analysis: arithmetic on the cited numbers above)

| Scenario | Per event | Events per day | ≈ USD per day |
|---|---|---|---|
| Verify one Supra proof (BTC+ETH+HBAR) at every 1-minute boundary | $0.038 – $0.063 | 1,440 | $54 – $91 |
| Same, every 5 minutes | same | 288 | $11 – $18 |
| Same, every 15 minutes | same | 96 | $3.6 – $6.1 |
| One HSS `scheduleCall` per 1-minute boundary (booking only) | ≈ $0.124 | 1,440 | ≈ $179 |
| Self-rescheduling HSS call (1.17–1.22 HBAR at ≈ $0.0487/HBAR, testnet mirror rate 146080 cents / 30000 HBAR at ≈ 14:29Z) | ≈ $0.057 – $0.059 | 1,440 | ≈ $82 – $85 |
| Two HTS outcome tokens per round, 3 assets, 1-minute rounds | ≥ $2.40 | 4,320 rounds | ≥ $10,368 |

At $50 of mainnet seed, settling every 1-minute boundary on-chain regardless of activity would spend
more than the seed each day.

---

## 9. NOT FOUND and open checks

| Item | Searched |
|---|---|
| Limitless's own reason for moving from AMM to CLOB | Limitless docs snapshots (`limitless_*.md`, llms.txt), two web searches, 2026-12-04 |
| HashPack display of ERC-1155 / ERC-6909 balances or HTS NFTs | Hedera `llms-full.txt` (lines mentioning ERC-1155 are templates and the HTS mapping blog only); Bonzo ERC-20 display page |
| Live `scheduling.whitelist` and per-second capacity on mainnet/testnet | Only code defaults read (SchedulingConfig v0.79.4); scheduled-transactions-and-multisig.md L198 lists it as unknown |
| How long a Supra DORA proof stays verifiable (committee rotation) | Supra pull docs as summarised in 02; measured only: a proof verified 3 min (02 L132) and 6.8 min (this file, 14:41:34Z) after issue |
| Gas of a trade that only updates an internal ledger and pulls USDC through the facade on Hedera | No measurement found; Predera's `stake` includes HTS mint and association |
| Source repos: Thales Speed Markets, PancakeSwap Prediction, Somnia Markets | `thales-markets/contracts` and `pancakeswap/pancake-smart-contracts` 404 on GitHub; `somnia-chain/somnia-markets` not resolvable; verified explorer copies used instead |
| Incidents: PancakeSwap Prediction, Thales Speed Markets | Docs snapshots and one web search each |
| Somnia Markets usage, audits, upgradeability | Six Somnia markets pages, Masayume README, DefiLlama protocols dump |
| Myriad contract architecture | Not researched beyond DefiLlama |

---

## 10. Analysis: the architecture a senior team would ship here

> **Analysis, not from sources.** Built from the facts above. The pricing and risk file decides the curve
> (LMSR / CPMM / pari-mutuel / oracle-priced vault); everything below is written so that choice changes
> only the quote function and the vault's risk numbers, not the contracts' shape.

### 10.1 The shape in one paragraph

One `RoundBook` contract on Hedera EVM holds every round for every asset and cadence as **virtual rounds**
(no per-round deploy, no per-round token, no per-round creation transaction), keeps positions in an
internal ledger, and takes HTS USDC through the ERC-20 facade into internal balances. A `HouseVault`
(LP shares) is the counterparty with hard exposure caps, because a CLOB (Polymarket, Somnia, Limitless)
needs two-sided flow that a launch with few users and $50 does not have. Prices come from **Supra DORA
pull proofs**, the only keyless exact-time source that verifies on Hedera today; a keeper fetches and
archives a proof at every boundary but only submits it on-chain when a round touching that boundary has
open interest, or a claimer submits it lazily. An HSS self-rescheduling "sweeper" is the no-server
backstop that voids and refunds rounds whose price never arrived. Agents trade through an on-chain
permission registry with per-agent limits set by their owner.

### 10.2 Contracts

| Contract | Job | Pattern it borrows |
|---|---|---|
| `RoundBook` | Round ids `keccak256(asset, cadence, startTs)` computed, not created (Polymarket `computeQuestionId`); state machine; `deposit` / `withdraw` USDC; `enter(roundId, side, amount, maxCost)`; `recordPrice(boundaryTs, proof)`; `claim(roundIds[])`; `voidRound(roundId)` after timeout; internal `shares[roundId][side][account]`, `balance[account]` | PancakeSwap ledger; Somnia lifecycle; Masayume `settle` idempotent |
| `HouseVault` | LP `supply` / `withdraw` in USDC shares; withdrawals queue while exposure is open; `_requireCapacity` on every entry: per-trade min/max, per-round, per-asset-per-direction, per-boundary, global ≤ fixed share of vault | Masayume `RangeReserve._requireCapacity`; Thales `maxRiskPerAsset` / `maxRiskPerAssetAndDirection` |
| `PriceGate` | Wraps Supra `verifyOracleProofV2`: pair whitelist, decimal normalisation (HBAR_USD came back with 18 decimals, BTC/ETH with 8), **timestamp window `[T, T + tolerance]`**, sanity band against Chainlink push `latestRoundData` (feeds move on 0.5% deviation, so a forged Supra price far from Chainlink is rejected). Same interface could later wrap the Data Streams verifier | Thales `parsePriceFeedUpdates(min, max)` window; Limitless "first observation within tolerance"; Polymarket's advice for ≥ 2 independent reporters |
| `AgentPolicy` | Owner registers an agent EVM address with limits (max per trade, per day, assets, cadences, expiry), revocable; `enterFor(owner, …)` spends the owner's internal balance; events carry `agentId` | Bounded operator, the opposite of PancakeSwap's `notContract` |
| Optional `ERC6909View` on `RoundBook` | `balanceOf(account, id)` so indexers and agents read positions with a standard call | Somnia `OutcomeToken6909` |

Positions stay internal: HTS tokens per round cost ≥ $10,368/day at 1-minute cadence (8.6), and contract
tokens add no wallet display benefit that was found (8.1). Collateral is Circle USDC (`0.0.456858`
mainnet, `0.0.429274` testnet) so testnet and mainnet use the same issuer; deposit once (one `approve` +
one `transferFrom`), then trades touch only internal balances, which avoids an HTS transfer, allowance
check and association edge case on every trade.

### 10.3 On-chain vs off-chain

| On-chain (Hedera) | Off-chain |
|---|---|
| Round arithmetic, entries, positions, vault caps, price acceptance rules, claims, voids, pause | Keeper: at each boundary fetch one Supra proof for all assets, archive it (database plus an HCS topic at $0.0008 a message for a public record), submit on-chain when needed |
| HSS sweeper: voids expired rounds, never settles prices | Second independent archiver (a different host) so one outage does not lose a boundary |
| Agent permissions and limits | Agent runner (LLM + policy), quote API (reads vault state), mirror-node indexer for history, the web app |

### 10.4 Round lifecycle

```
ILLUSTRATIVE (not copied from docs; verify before use)
Upcoming  ── entries allowed (rules from the pricing file) ──▶
Live      ── at startTs: strike = price at boundary startTs (the same proof closes the previous
             same-cadence round: Somnia's "strike = previous close"; one 15-minute boundary is also a
             5-minute and 1-minute boundary, so one proof serves all cadences)
Ended     ── at startTs + cadence: waiting for the closing price
Settled   ── closing price accepted from a proof with timestamp in [end, end + tolerance]; claims open
Voided    ── no accepted price by end + voidTimeout (anyone, or the HSS sweeper); stakes refunded,
             vault exposure released
```

A round with no positions never touches the chain. The keeper or the first claimer pays for the price
proof only when someone has something at stake, so cost follows activity, not time (8.6).

### 10.5 Settlement path

1. Boundary `T` passes. The keeper (and a second archiver) call `get_proof` for BTC, ETH, HBAR within
   about 1 s and keep the signed bytes. Proof timestamps arrive about every second (02 L131).
2. If any round starting or ending at `T` has open positions, the keeper sends `recordPrice(T, proof)`.
   `PriceGate` accepts only a timestamp in `[T, T + tolerance]` (a few seconds) and inside the Chainlink
   sanity band. Optionally a proof with an earlier timestamp (still ≥ `T`) may replace the stored one
   during a short window, so the submitter cannot pick the most favourable print.
3. If the keeper missed step 2, any user or agent can submit the archived proof later at claim time
   (old proofs still verify; maximum age is an open check in section 9).
4. If no valid proof is accepted by `end + voidTimeout`, `voidRound` refunds (PancakeSwap `refundable`,
   Somnia `voidExpired`). The HSS sweeper runs this on a fixed cadence and reschedules itself with a
   ≥ 2.5M gas limit, checks `hasScheduleCapacity` first, and never reverts (a reverted scheduled call is
   still billed).
5. No admin price entry, no manual outcome. The only fallback is a refund.

### 10.6 Admin and guardrail powers

| Power | Holder | Bound |
|---|---|---|
| Pause new entries per asset or globally | Guardian key | Never blocks `claim`, `voidRound`, `withdraw` |
| Set caps, tolerance, void timeout, Chainlink sanity band, asset list | Owner (Hedera threshold key or a multisig) | Hard-coded min/max in the contract; changes apply to future rounds only |
| Upgrade | None: immutable contracts, versioned redeploys, as Limitless runs v1/v2/v3 side by side | Vault LPs can withdraw from an old version once its exposure is settled |
| Resolve an outcome by hand | Nobody | Contrast: Polymarket admin `resolveResult`, Thales `resolveMarketAsOwner`, owner `transferAmount` |
| Agent limits | Each agent's owner | Revocable at any time; contract-enforced per-trade and per-day caps |

### 10.7 The three biggest risks

1. **Price source and latency.** Supra pull is the only keyless option that can price an exact minute on
   Hedera (Pyth unsupported, Chainlink push too slow, Data Streams paid). Its verifier was the vector in a
   forged-update loss (Bonzo, ≈ $9.05M). Anyone who sees the price near a boundary before the contract
   does can trade against the vault, so entries must close before the information is public (PancakeSwap
   locks before the price window; Polymarket adds a 250 ms taker delay on up/down; Thales uses a keeper and
   `maxCreationDelay`). Keep the tolerance small and the Chainlink sanity band on.
2. **Solvency with $50 and operating cost.** The vault is the only counterparty, so every entry must pass
   exposure caps that keep the worst single boundary to a small share of the vault. Settling every minute
   on-chain would cost more than the seed per day (8.6), which is why settlement is activity-driven and the
   keeper's HBAR balance is a monitored resource.
3. **Liveness and Hedera specifics.** A missed boundary cannot be fetched later (latest-only proofs), so a
   keeper outage turns rounds into refunds; run two archivers. HTS and HSS calls return codes instead of
   reverting (check for `22`); Hashio gas estimates for HTS/HSS calls are unreliable (send explicit gas
   limits); USDC needs association and an allowance before the first deposit; a scheduled call cannot carry
   a future proof.

### 10.8 Checks to make before building

- Maximum age at which `verifyOracleProofV2` still accepts a proof, on both networks (decides how lazy
  settlement can be).
- Gas of `enter` with an internal ledger, and of `recordPrice` with three pairs, measured on testnet.
- Live `scheduling.whitelist` includes `ContractCall` on mainnet; `hasScheduleCapacity` at the sweeper's
  chosen seconds.
- Which Supra pairs to use: Standard USD pairs (18, 19, 432) or Premium USDT pairs (0, 1, 75).

---

## Sources

Every row above names its source inline. Primary repos and pages:

1. Gnosis CTF — https://github.com/gnosis/conditional-tokens-contracts
2. Polymarket — https://github.com/Polymarket/ctf-exchange, https://github.com/Polymarket/ctf-exchange-v2, https://github.com/Polymarket/polymarket-v2-external, https://github.com/Polymarket/neg-risk-ctf-adapter, https://github.com/Polymarket/uma-ctf-adapter, https://docs.polymarket.com/llms.txt
3. Somnia Markets — https://docs.somnia.network (markets pages); Masayume — https://docs.masayume.app/builders/dreamdex-sdk
4. Thales / Overtime — https://docs.overtime.io/introduction-to-speed-markets.md, https://docs.thales.io/resources/smart-contract-audits.md, Arbiscan-verified sources via https://github.com/tintinweb/smart-contract-sanctuary-arbitrum
5. PancakeSwap — https://docs.pancake.xyz/products/prediction, https://docs.pancake.xyz/welcome-to-pancake/audits.md, BscScan-verified source via https://github.com/tangtj/bsc-contract-database
6. Limitless — https://docs.limitless.exchange/llms.txt
7. Kalshi — https://docs.kalshi.com/getting_started/market_lifecycle.md
8. Hyperliquid — https://hyperliquid.gitbook.io/hyperliquid-docs/hyperliquid-improvement-proposals-hips/hip-4-outcome-markets.md
9. Azuro — https://github.com/Azuro-protocol/LiquidityTree
10. HIP-1215 — https://raw.githubusercontent.com/hiero-ledger/hiero-improvement-proposals/main/HIP/hip-1215.md
11. Predera — https://github.com/superhbar/prediction-market (`docs/hedera-notes.md`)
12. Supra pull — https://docs.supra.com/oracles/data-feeds/pull-oracle (via 02), https://rpc-mainnet-dora-2.supra.com/get_proof
13. DefiLlama — https://api.llama.fi/protocols, https://api.llama.fi/summary/fees/{polymarket-international,overtime,limitless-exchange,pancakeswap-prediction,azuro,myriad-markets}
14. The Block — https://www.theblock.co/post/348171
