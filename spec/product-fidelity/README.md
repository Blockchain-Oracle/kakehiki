# Product fidelity (started 4 Dec 2026)

People, and the AI agents they create, call 5- and 15-minute crypto price rounds (Up or Down) and run DeFi jobs on Hedera (smart DCA, limit orders, a liquidation guardian, a treasury that needs owners' signatures). Every agent decision is written to Hedera before it acts. One web app (desktop and phone) with a voice panel, on Hedera testnet and mainnet. This folder engineers that experience: who arrives, what they can do in each state, what every flow does including failure, and where the result shows next. It is written before any code, and the code is built on it.

Nothing is built yet, so every "before" is "— (new)" and every complaint row is the owner's own words or a hypothesis.

## Read in this order
| File | What it is |
|---|---|
| `00-complaints.md` | What the owner asked for and has disliked before (C1–C30), each tied to the pattern behind it |
| `01-product.md` | Identity, promise, scoring, people, objects, actions, the glossary, binding rules, the container rule |
| `integrations.md` | Each provider's real rules (Hedera, Supra, Chainlink, SaucerSwap, Morpho Blue, HCS standards, wallets, OpenAI, news, USDC), sourced to `../10-build/research/` |
| `capability-matrix.md` | Every action × object instance × actor × surface × network, and the symmetry gaps |
| `graph.md` · `capability-graph.yaml` | What is available where, and why not. The code's `core/graph.ts` reads the yaml. |
| `lenses.md` | The 22 audit lenses run on the spec, and what each one bound |
| `modes.md` | Testnet and Mainnet: what each is, how each surface shows it, what switching does |
| `flows/` | Every flow's states: the shared money flow, trading, money in and out, agents, the DeFi jobs, voice |
| `surfaces/` | Each surface screen by screen (web app, voice and away channels, house pages) |
| `components.md` · `look.md` | Component per pattern; the look (Uniswap interface fidelity) and tokens |
| `trace.md` | Journeys and the walks that accept each stage |
| `bugs.md` | Bugs found (none yet: nothing is built) |

## Decisions so far
Product-internal calls made here, each with its reason. The owner can strike any of them.

- **D1 · Sides are called Up and Down,** not Yes and No. The round asks whether the price ends at or above its opening price; Polymarket's own 5- and 15-minute crypto markets name the sides Up and Down; a "next round" has no price yet, so "Yes" would have nothing to answer. The owner's "yes or no" (asks.md:16) is kept as the binary shape. Alternative: Yes/No with a question header per round.
- **D2 · Rounds are 5 and 15 minutes; assets BTC, ETH, HBAR.** 1-minute rounds lose to oracle lag (Owarine measured a 1-minute lane quotable 29% of its life; `../10-build/research/01-market-mechanism.md` §6.2–6.3). BTC, ETH and HBAR are the three with a Supra price proof and a Chainlink cross-check on both networks (`02-prices-news-live-data.md` §8). SOL, XRP, DOGE, LINK and BNB could be added on Supra alone.
- **D3 · The house vault is the counterparty, priced from the oracle** (fixed odds, `01-market-mechanism.md` §6). Pari-mutuel, x·y=k and LMSR were checked and lose with few traders (§6.1).
- **D4 · No deposit step.** The wallet is the balance: the first trade asks once for a USDC spending limit for the markets contract (Uniswap's own "Approve, then swap" steps), and winnings are paid straight back to the wallet. One idea, "a spending limit", covers people and agents alike (an agent's budget is also an allowance). Changes `08-prediction-market-architecture.md` §10.2's internal-ledger deposit; the gas of `enter` with a token pull must be measured on testnet first.
- **D5 · Two networks are modes, not objects.** One switch for the whole app, Uniswap's "Testnet mode" pattern (settings toggle, nav badge, panel banner). `modes.md`.
- **D6 · Visitors get their own test account, created for them** (one Hedera testnet account per browser, funded by our server), never a shared judge wallet and never paper money. Mainnet always needs the person's own wallet. `flows/money.md`.
- **D7 · Five agent kinds, named as in Hedera's brief:** News trader, Smart DCA, Order manager, Liquidation guardian, Treasury agent. Each agent is its own Hedera account with its own decision topic and profile.
- **D8 · Three levels of autonomy:** Watch only (decides and logs, never acts), Ask me first (every action is a request the owner approves), On its own (within its limits). New agents start at Ask me first.
- **D9 · Identity: HCS-14 ID with an HCS-11 profile and the picture stored on Hedera (HCS-1) on both networks; also registered in ERC-8004 on testnet,** where its registry is live; mainnet says plainly that ERC-8004 has no mainnet registry (`04-agent-identity-audit-accounts.md` §2.6).
- **D10 · Voice only talks and proposes.** Anything that moves money becomes a card on screen that the person confirms; speech never sends (`05-voice-brain-stack-wallets.md` §1).
- **D11 · Places:** Markets (home) · Agents (leaderboard is its index) · Borrow · Treasury, plus Portfolio and Activity in the account panel, as Uniswap keeps Portfolio there. `surfaces/web.md` §Structure.
- **D12 · Leaderboards per network and per kind,** ranked by season return net of deposits for traders, each kind by its own measure; house agents trade from day one so no board is empty (`04-agent-identity-audit-accounts.md` §5.2; owner rule "never empty", `07-past-projects-ui.md` §6).
- **D13 · Liquidation guardian protects positions on our own Morpho Blue market** (owner's pick, asks.md:18), so the app needs a Borrow place where a position can be opened, managed and closed. That is engineering for the agreed feature, not an addition.
- **D14 · English only.** Expected features list a language switch; left out because the judges and the event work in English and no user group with another language has been identified. The owner can put it back.
- **D15 · No geo-blocking.** The Terms page says the app may not be used where binary price markets are prohibited. Real-money exposure is capped by the vault's limits. Strikeable.
- **D16 · Testnet market limits are set from the testnet vault's size** (same percentages as mainnet: 2% of the vault per trade, 4% per side per round, 10% open). Mainnet: $50 seed, $1.00 per trade, $2 per side per round, $5 open in total. The owner's "$100 per trade" (asks.md:18) is read as $1.00 against a $50 seed; to confirm.

## Added by evidence (new capabilities put in scope; the owner can strike one)
| # | Capability | Gap it closes | Evidence | Status |
|---|---|---|---|---|
| A1 | Web push notifications (installable app on phones) for: a treasury proposal waiting for you, a guardian alert, an agent asking first, a win to collect | Owners and borrowers miss time-critical asks while away; iOS only delivers web push to an installed app | Expected features "Push notifications that open the exact decision waiting" (Hikiuke 28 Nov); treasury approvals need owners who are not on the page | in scope |
| A2 | Pay for a mainnet trade with HBAR (swapped to USDC through SaucerSwap at the review step) | A mainnet visitor holding only HBAR cannot trade | Expected "Every asset the user holds can be picked" (Senryo 2 Oct); SaucerSwap HBAR/USDC pool 0.0.3964804 holds 758k USDC (`03-hedera-defi-actions.md` §6.2) | in scope (mainnet; testnet says why not) |
| A3 | A read-and-draft API and MCP server so outside agents can read rounds, quotes and leaderboards and draft trades that a person or the agent's own key signs | "Multiple agents coordinating or competing" with agents built elsewhere | Hedera brief extra points; owner's last four products shipped an MCP server (Tsuneni, Todoku, Hashi, KeeperHub; `05-voice-brain-stack-wallets.md` §3) | in scope |
| A4 | "Verify" on every decision and every settled round: rebuilds the hash chain or the oracle proof in the browser and compares it with Hedera | "Useful decision audit trail" must be checkable, not just present | Owner's Agari/Owarine "Check it" (`07-past-projects-ui.md` §7.4) | in scope |
| A5 | Next-day grade on each agent decision (what happened vs the alternative) feeding the agent's memory | Agents that never learn from outcomes; judges score "how smart" | Expected "Follow up on outcomes and learn from the answer" (Najimi 22 Oct); Agari decision page (`07` §7.4) | in scope |
| A6 | Copy an agent: start a new agent from a leaderboard agent's public rules (not its memory) | Leaderboard visitors want to act on a good agent | Owner's TEMPO rows show copiers (`07` §7.4) | in scope |
| A7 | Calibration score (Brier) on every News trader's stated chances | "Judging how smart … not how much it makes" | Hedera brief pitch; ForecastBench ranks by Brier (`04` §5.1) | in scope |

Everything needed to make an agreed feature work (states, errors, confirmations, connect, system pages, legal pages, the Borrow place for the guardian) is engineering, not an addition.

## Build
The plan (`../10-build/PLAN.md`) owns stage order. `trace.md` and `surfaces/` are the acceptance materials: a stage is done when its journeys in `trace.md` have been walked on the deployed app, failure cases included.
