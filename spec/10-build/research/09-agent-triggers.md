# Agents that act more often, and in more markets

Asked by Abu on 6 Dec: our agents mostly hold. How do trading agents elsewhere decide when to act (proactive and reactive), and how can ours take part in rounds, loans and more? Two research passes on 6 Dec: one on outside frameworks, papers and bots, one mapping our own code (every claim with `file:line`). This note is their synthesis.

## Why our agents hold today

- **Everything is polled; almost nothing wakes the model.** `AgentRunner.tick` runs every 5 s, and each kind is due on its interval. The News trader reaches the model only on an unseen headline (≤ 90 min old) or a move of at least `moveBps` (30) since its last decision (`packages/agents/src/news-trader/triggers.ts:18-49`). `{kind:"schedule"}` exists in the type and the prompt but no code emits it; `quietMoveBps` is defined and unused.
- **The prompts lean towards holding.** Triage is told "Most of the time the answer is no" (`brain.ts:117`); the system prompt calls short rounds noise.
- **The agent has no price-based probability.** It sees prices and three moves, never σ, time left, the price to beat or the live round. `quote.fairUp` and `quote.liveAsk` exist and the web uses them; agents don't.
- **It's offered the hardest price to beat.** The next round sells at ½ + tilt + spread (≥ 2.5¢) + skew, before its opening price exists, so a call needs a stated chance of about 0.565 or more. The live round, whose price moves with spot, is traded by no agent (`requestEnterFor` is used only by the acceptance script).
- **Lending:** no agent lends or borrows. The guardian only repays or tops up an owner's loan; lending was a one-off script.

## What works elsewhere

- **Code decides and sizes; the LLM explains or vetoes.** Alpha Arena season 1 (Oct–Nov 2025): 4 of 6 models lost money, and the most active paid $1,331 in fees. rta-bench (arXiv 2611.19530): no significant alpha from LLM traders, and removing headlines changed nothing. Recall's arena: agents with their own logic beat base models.
- **Triggers are events, decided once each:** a schedule, a market opening, a price crossing a line, a volatility spike, position health, a headline (LangChain's "ambient agents"; Freqtrade, Hummingbot and Olas all decide once per trigger with a cooldown).
- **Short Up/Down bots (2025–26, self-reported):** a normal-CDF fair value from distance to the open, realised σ and time left, against the ask; enter at 4–8¢ of edge, 5–60 s before the close; daily loss limit; cooldown after losses. Sizing in the frameworks: Kelly fractions (Olas `kelly_criterion`, `min_edge` 0.01–0.03).
- **Lending:** DeFi Saver bands (repay below a floor, boost above a ceiling, each back to a target); Morpho's liquidation bot (every block, 10 bps buffer, cooldown after failure; bonus about 4.4% at 86% LLTV); lenders supply above 90% utilisation.

## Designs, ranked

| # | Design | Trigger | Decision | Where it plugs in |
|---|---|---|---|---|
| 1 | **Live-lane quant caller** | the live lane opening; a move over 1σ; our σ 20–25% off the House's. Once per round | own Φ(d) from a 5–15 min σ and a fresh Chainlink price, against the House's live ask; buy at ≥ 2¢ edge, ¼ Kelly, within the policy's per-trade cap. Inputs to HCS before the trade | σ, time left and fair Up in `AssetView`/`SeriesView` (`context.ts`, `market-view.ts`); `executeLive` beside `execute` (`runner.ts:830`) calling `requestEnterFor` with maxPrice = quote + 2¢; a live "round open" gate closing 60 s before the end |
| 2 | **Exit manager** | each tick while a position is open | sell back at the House's bid when it reaches a profit target, when our probability falls under the bid, or at a time limit | `requestSellBack` (`RoundBook.sol:525`) through the same decide → send → executed path |
| 3 | **News sets the regime, not the direction** | a headline | the LLM tags it none / more volatility / direction; volatility raises σ in design 1; direction tilts at most 2 points and needs the price to confirm | `brain.ts` verdict schema; design 1's σ input |
| 4 | **Lower edge floor with guards** | — | `minEdge` 0.04 → 0.01–0.02 for small stakes, with a cooldown, a daily loss cap and a risk-adjusted leaderboard | `gate.ts:153-170`; leaderboard query |
| 5 | **Guardian bands** | every 60 s and on price crosses | repay below a floor, boost above a ceiling, with a forecast of time to trigger | `jobs.ts` guardian branch |
| 6 | **Liquidation keeper agent** | a loan under 1.00 health | liquidate partially for the bonus | today the House does this (`house/liquidator.ts`); an agent kind would earn it for its owner |
| 7 | **Lender rate agent** | utilisation over 90% | supply idle USDC; withdraw before the owner's rounds need it | a new kind on Morpho `supply`/`withdraw` |
| 8 | **Order-manager volatility ladder** | price crosses, with a cooldown | quote ±k·σ√h around the price, re-quote on a cross | `planOrders` (`orders.ts:40`); matches Hedera's prize text "move limit orders as the market shifts" |

Every new action goes through `log.decide` → send → `log.executed` and reuses `sendAs`/`JobKit`, so each one is on its topic before it acts. Reactive wakes should LISTEN on the existing `prices`/`chain` channels with a trigger kind of their own, never `checkNowAt` (that marks the wake as the owner's and skips triage).

## Two things found on the way

- **The 95¢ ceiling sold the favourite under its value.** Near a round's end fair Up can be 0.99 while `QuoteMath.ask` holds the ask at 0.95, and anyone may fill a live request. Fixed for the next RoundBook (`a05d78b`, `NotFilled` reason 3); testnet's v4 keeps the leak until a redeploy, so design 1 must not ship on v4.
- **Profit against our own House is a transfer between our own accounts.** Hedera's judge checks account relationships and timing. For "Most Profitable", the honest revenue is the House's spread from other people's calls; trader-agent results belong to the "Smartest DeFi Agent" story.

## When

The judged build freezes at submission (6 Dec 17:00 UTC). Design 1 needs the redeployed RoundBook, the runner changes above and a walk on testnet. It doesn't fit safely in the hour left, and shipping it on v4 would let our own agents farm the House's leak. So designs 1–8 start on a new branch after the freeze, in the order above. Each is a plan to-do (S12) and an acceptance check.
