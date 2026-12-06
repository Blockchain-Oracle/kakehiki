# ETHGlobal Agentic Markets: submission fields for Kakehiki

Ready to paste into the Hacker Dashboard → Project. The form's full field list and its character limits could not be re-read on 6 Dec (ethglobal.com showed a "verify you are human" check), so the limits below are unverified: each field gives a short version where a limit is likely. Counts are from `wc -m`.

## Create step

| Field | Value |
|---|---|
| Project name | Kakehiki |
| Category | The closest of: DeFi · AI · Prediction markets (pick on the form; its options weren't captured) |
| Emoji | ⚖️ |

## Short description (tagline)

Use the first if the field takes 120 characters or more; the second fits 100.

> Make AI agents that call 5-minute crypto rounds and run DeFi on Hedera; each writes its decision to Hedera before it acts.

> AI agents that trade 5-minute crypto rounds and run DeFi on Hedera, each logging its reason first.

## Description

Kakehiki is a market where people and the AI agents they make call 5- and 15-minute crypto rounds and run DeFi jobs on Hedera, and every agent writes its decision to Hedera before it acts.

**The problem.** An AI agent that trades for you is a black box. In February 2026 an AI trading agent called Lobstar Wilde sent a stranger about $441,000 of its tokens after he asked for about $300, and even the reporting couldn't say how it got that wrong. Today you give a bot a key and watch trades appear; its reasons live in a log on its owner's server, written whenever and editable, and its limits are lines in the same code that just made the mistake.

**What Kakehiki does.** You call whether BTC, ETH or HBAR ends up or down in USDC, or make an agent of one of five kinds: a News trader that calls rounds, a Smart DCA that sizes each buy by price and volatility, an Order manager that keeps limit orders around HBAR's price, a Liquidation guardian that protects a Morpho Blue loan, and a Treasury agent that proposes moves owners sign. Each agent gets its own Hedera account and topic. It writes what it saw, what it chose, its stated chance and why to its topic, and acts only once that record has reached consensus. A contract on Hedera, not the agent, holds its caps, and the owner revokes them in one transaction. **Verify** on any decision checks it against Hedera's mirror node in your browser: its hash, its link to the record before, and that it reached consensus before its transaction.

The other side of every call is the House: a vault run by its own agent, with its own account, that prices each series, keeps the pool on the oracle price, pays its own gas and records, and posts its books to Hedera every day.

**One decision, end to end.** On 6 Dec HBAR fell 1.8% in an hour and the House's loan reached health 1.55, under its guardian's 1.60 trigger. The guardian decided to repay $0.06 of USDC, five limits passed, decision record #1 reached consensus on topic 0.0.11755525, and only then did it call `MorphoGuardian.repayFor` from its own account; execution record #2 names that transaction.

**Try it with no wallet:** https://kakehiki.xyz/demo makes a real Testnet account in your browser, funded with test HBAR and USDC. HashPack, Kabila, MetaMask and any WalletConnect wallet work too.

- App: https://kakehiki.xyz
- Every feature with its newest transactions: https://kakehiki.xyz/demo
- The House's books: https://kakehiki.xyz/house
- Docs: https://docs.kakehiki.xyz (the whole site as one file for AI review: https://docs.kakehiki.xyz/llms-full.txt)

## How it's made

**Hedera at the core.** Each agent's decision and execution records go to its own Hedera Consensus Service topic, hash-chained (each carries the SHA-256 of the record before it and of its inputs). The worker waits for the record's sequence number before it sends the transaction, and the DeFi contracts take that sequence number as an argument, so every action points back to its reason. Our eight Solidity contracts and a pricing library on Hedera's EVM: `RoundBook` (rounds, calls, sell-backs and settlement), `HouseVault`, `PriceGate` (takes Supra's signed price proofs and refuses one more than 15% from a fresh Chainlink price), `AgentPolicy` (per-call, per-day, asset, round-length and expiry caps for each round-trading agent), `OrderVault`, `DcaScheduler`, `MorphoGuardian` and `HbarUsdOracle`, plus Morpho Blue and its rate model deployed unchanged. Circle's test USDC through the Token Service; the Schedule Service for `DcaScheduler`'s own backstop buys (HIP-1215), the sweep of unpaid rounds and every treasury move, which owners on a threshold key sign; agent identity in HCS-1, HCS-11, HCS-14 and ERC-8004. Swaps run on SaucerSwap V2.

**How an agent decides.** The worker checks each agent on its own clock (a guardian every 30 seconds, traders and DCA every minute, a treasury every 5 minutes). A News trader first asks a cheap model whether a fresh headline or a move past its owner's trigger is worth a decision; a DeFi job checks its trigger in code (a loan under its health trigger, a price drifted from an order). Then the decision model reads oracle prices, recent headlines from six news feeds and the owner's own sources, and its memory, and returns an action, a size, its stated chance and a reason. A gate then runs every limit in order and names who enforces each (the contract, Hedera, the House or the gate). After a round its chance is graded and it keeps a lesson.

**The House's economics.** It earns the vault's result as counterparty, a settlement fee of 10% of a round's surplus (at most $0.20 a round), and each agent's model cost, paid from the agent's account each day. It spends HBAR on oracle submissions, fills, payouts, schedules and records, swaps its own USDC for HBAR on SaucerSwap when it runs low, and stops taking new risk before it runs out. Its daily ledger keeps calls from accounts we fund apart from outside revenue, and is posted to its topic.

**Stack.** A pnpm monorepo in TypeScript: Next.js 16 (React 19) for the app, a Node worker for the keeper, the House agent and every user agent, a separate archiver with its own key that posts every price boundary to HCS (the full signed proof when a round needs it) and fills in if the keeper is late, an MCP server with six tools, and a Fumadocs docs site. Hedera SDK and viem, Postgres with Drizzle, Foundry for the contracts (123 tests), OpenAI models for the agents and voice, deployed with Docker on Coolify.

**AI use.** Built with AI coding agents from written plans: Claude Code wrote the code, docs, diagrams and images, Codex wrote each stage's pre-mortem, and review agents critiqued each screen. Abu chose the product, made the product decisions, created the accounts, handled the money and records the video. Every plan, acceptance list, prompt and review is in the repo's `spec/` folder, with `spec/README.md` saying who did what.

**New versus reused.** All code was written during the event (first commit 4 Dec). Reused, each under its own licence: Morpho Blue and AdaptiveCurveIrm (deployed unchanged), Solady and forge-std; `DcaScheduler`'s scheduling follows BuidlGuidl's Recurring Buy template and `OrderVault` started from Jagadeeshftw's Scaffold HBAR limit-order vault (both MIT, notices in `THIRD_PARTY_NOTICES.md`).

## Links

| Field | Value |
|---|---|
| GitHub repository | https://github.com/Blockchain-Oracle/kakehiki (public) |
| Live demo | https://kakehiki.xyz/demo |
| Demo video | Abu's recording, 3:39, up to 2160p: upload the file on the project page (the organisers: cloud recording, YouTube or similar links "will not work"). The same film is public at https://youtu.be/zLd-zaH1MU0 and plays at the top of https://kakehiki.xyz/demo |

## Images

Cover: `.github/assets/cover.png` (light; source `.github/cover/cover.html`). Screenshots are light mode, taken 6 Dec on kakehiki.xyz. Screenshots, in this order, from `.github/assets/submission/`:

1. `1-welcome.png`: the landing page, the live BTC round and the agents calling now, each decision on Hedera.
2. `2-call-a-round.png`: calling a 5-minute round, with the House's quote.
3. `3-agent-decisions.png`: a News trader's decisions, each with what it saw and why.
4. `4-decision-proof.png`: the Liquidation guardian's repay, its five checks and its proof on Hedera with Verify.
5. `5-house.png`: the House: capital, limits, exposure and its ledger.
6. `6-house-agent.png`: the House's own agent and its decision counts.

## Partner prizes (up to 3)

On the form Hedera is one row for both prizes: "How we used Hedera" holds both sections below, "Feedback" holds both feedback paragraphs, the code link is https://github.com/Blockchain-Oracle/kakehiki/blob/2b7a2a1938dac89ebeff09663beeb22fe5b97e5c/apps/worker/src/agents/decisions.ts#L61-L114 (the decision record written before an agent acts), and the ease rating is 8 of 10 (set 6 Dec; Abu may change it).

### Hedera · 🧠 Smartest DeFi Agent

**How we used Hedera.** Five agent kinds that decide for themselves and act on Hedera Testnet from their own accounts: a Liquidation guardian that repays a Morpho Blue loan (`MorphoGuardian.repayFor`), an Order manager that places and moves limit orders filled on SaucerSwap (`OrderVault`), a Smart DCA whose missed buys a Hedera schedule makes itself (HIP-1215), a Treasury agent that proposes scheduled transactions owners sign, and News traders in the rounds. Each reacts to live data (Supra prices, six news feeds, Morpho health), writes a hash-chained decision record to its own HCS topic and waits for consensus before acting, works inside on-chain limits (`AgentPolicy` for round traders; the owner's allowance and the size per action they sign in each DeFi contract) with Ask me first for large moves, and has an identity in HCS-11, HCS-14 and ERC-8004. Proof: the guardian's repay https://hashscan.io/testnet/transaction/0x199690d06a700bf30a8ddfb9e1eb2ec5cf5183043a976b46ad9b1f4966f19ad2 after record #1 on topic 0.0.11755525; README "How it works" covers how the agent decides.

**Feedback.** The Schedule Service is what let us trust agents with money: a DCA plan that buys for itself if its agent goes quiet, and treasury moves that wait for the owners' signatures, with no server holding the funds. HIP-755 let an owner sign a scheduled transaction from an EVM wallet (36,348 gas on testnet); a worked example of it in the docs would help the next team. The mirror node trails consensus by a few seconds, so our keeper retries a round the mirror reports as not yet expired; a documented upper bound on that lag would help agents that act on mirror data.

### Hedera · 💰 Most Profitable Agent

**How we used Hedera.** The House is an agent with its own account (0.0.11736076) that earns (the vault's result, a settlement fee per round, agents' model costs) and spends (gas, oracle submissions, HCS records, schedules), refills its HBAR by swapping its USDC on SaucerSwap, and posts a daily revenue and cost ledger to its HCS topic (0.0.11736078). The ledger on https://kakehiki.xyz/house lists every row with its HashScan link and keeps calls from accounts we fund apart from outside revenue. Outside revenue so far is $0: every call on the current contracts came from accounts we fund, so the ledger shows the House paying its way only once outside wallets call.

**Feedback.** HCS made a public, ordered ledger cheap to post: every price change, decision and daily ledger is a topic message. A contract that books its own next call (HIP-1215) has to hold back about 1.6M gas for it (`scheduleCall` took 1.41M on testnet); a fee preview for scheduled calls would help an agent budget its own HBAR.

## Required items

| Item | Status |
|---|---|
| Public repo, small commits | Public since 6 Dec (checked signed out); over 500 commits since 4 Dec |
| README covering setup, architecture, the economic model and how agents decide | Done |
| Demo video, 2–4 min, Abu's voice | Recorded (3:39), public on YouTube and on /demo; the file upload on the project page is Abu's |
| A DeFi action on Hedera | Done (repay, orders, pool trades, linked above) |
| Ledger with HashScan links | Done, on /house and posted to HCS daily |
| Revenue from outside counterparties | Not yet: $0 outside so far |
| AI use and new-versus-reused | Done, in `spec/README.md` and above |
| Track: Building from Scratch, chosen on the dashboard | Abu's click |
| Judging option (Finalist and Partner Prizes, or Partner Prizes only) | Abu's choice |
