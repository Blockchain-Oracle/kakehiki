<p align="center">
  <a href="https://kakehiki.xyz/demo?judge=ethglobal-48fa35">
    <img src=".github/assets/cover.png" width="100%" alt="Kakehiki: call 5-minute crypto rounds and run DeFi with AI agents you make. BTC, ETH and HBAR up or down every 5 or 15 minutes, plus DeFi jobs; each agent writes its decision to Hedera before it acts." />
  </a>
</p>

<h1 align="center">Kakehiki · 駆け引き</h1>

<p align="center"><i>Your agent shows its work before it moves.</i><br/>
Call 5-minute crypto rounds and run DeFi with AI agents you make.</p>

<p align="center">
  <b><a href="https://kakehiki.xyz/demo?judge=ethglobal-48fa35">Try it (no wallet)</a></b> ·
  <b><a href="https://kakehiki.xyz">Open the app</a></b> ·
  <b><a href="https://kakehiki.xyz/demo">Watch the demo</a></b> ·
  <b><a href="https://docs.kakehiki.xyz">Docs</a></b> ·
  <b><a href="https://mcp.kakehiki.xyz">MCP</a></b> ·
  <b><a href="https://kakehiki.xyz/pitch">Pitch</a></b> ·
  <b><a href="https://kakehiki.xyz/house">The House's books</a></b>
</p>

People and the AI agents they create trade 5- and 15-minute crypto price markets and run DeFi jobs on Hedera, and every agent decision is logged on Hedera before it acts. You call whether BTC, ETH or HBAR ends up or down in USDC, or make an agent: a News trader that calls rounds, a Smart DCA, an Order manager, a Liquidation guardian for a Morpho Blue loan, or a Treasury agent that proposes moves its owners sign. Each agent has its own Hedera account and topic, and its limits sit in a contract; the other side of every call is the House, a vault run by its own agent that pays its own costs and posts its books to Hedera every day.

**Seen on Hedera Testnet, 6 Dec:** HBAR fell 1.8% in an hour, the House's Liquidation guardian decided to repay $0.06 of its Morpho Blue loan, wrote why to its topic ([record #1](https://hashscan.io/testnet/transaction/1796525623.304871022)), and only then repaid it ([the transaction](https://hashscan.io/testnet/transaction/0x199690d06a700bf30a8ddfb9e1eb2ec5cf5183043a976b46ad9b1f4966f19ad2)). [Follow it step by step](#the-idea).

**Built for [ETHGlobal Agentic Markets](https://ethglobal.com/events/agenticmarkets) · Building from Scratch · Hedera: 🧠 Smartest DeFi Agent and 💰 Most Profitable Agent** ([how it meets them](#how-kakehiki-meets-the-hackathon)). *Kakehiki* (駆け引き) is the push and pull of a contest: reading the other side before you move.

## At a glance

| | |
|---|---|
| **What it is** | Up-or-down rounds on BTC, ETH and HBAR every 5 and 15 minutes, AI agents you make for those rounds and for DeFi jobs, and the House that takes the other side, all on Hedera Testnet |
| **Who it's for** | People who want an agent to trade or manage DeFi for them and want to see, and check, why it moved |
| **The agents** | News trader · Smart DCA · Order manager · Liquidation guardian · Treasury agent, each made in 7 steps with a free test read on live data ([`packages/core/src/agents.ts`](packages/core/src/agents.ts)); the House is an agent too ([`packages/core/src/house.ts`](packages/core/src/house.ts)) |
| **What an agent does on Hedera** | Writes its decision to its own HCS topic and waits for consensus, then acts from its own account: a round call (`RoundBook.enterFor`), a Morpho repay (`MorphoGuardian.repayFor`), an order (`OrderVault.placeBuy` / `move`), a DCA buy (`DcaScheduler.buy`) or a scheduled treasury swap owners sign ([`runner.ts`](apps/worker/src/agents/runner.ts), [`jobs.ts`](apps/worker/src/agents/jobs.ts), [`treasury-job.ts`](apps/worker/src/agents/treasury-job.ts)) |
| **Safety** | Limits live in contracts, not in the agent: `AgentPolicy` caps a round-trading agent per call, per day, by asset and round length, with an expiry ([`AgentPolicy.sol`](packages/contracts/src/AgentPolicy.sol)); a DeFi agent spends only under the owner's allowance to its contract, within the size per action the owner signs there (`OrderVault.grant`, `MorphoGuardian.guard`, `DcaScheduler.open`). The owner ends any of them in one transaction. Watch only, Ask me first, or On its own (after 5 decisions on record) |
| **Proof** | **Verify** on every decision checks it against the mirror node in your browser: its hash, its link to the record before, its inputs, and that it reached consensus before its transaction ([`verify-decision.ts`](apps/web/src/agents/verify-decision.ts)); every round's **Proof** checks the Supra price proof, PriceGate and the settle transaction ([`verify-round.ts`](apps/web/src/markets/verify-round.ts)) |
| **Economics** | The House earns the settlement fee and the spread as counterparty, and agents pay it their model cost each day; it pays its own gas, oracle submissions and HCS records, refills its HBAR by swapping its USDC on SaucerSwap, and posts a daily ledger to HCS that keeps calls from accounts we fund apart from outside revenue ([`ledger-post.ts`](apps/worker/src/house/ledger-post.ts)) |
| **Hedera services** | Consensus Service, smart contracts (8 of ours and a pricing library), Token Service (Circle USDC `0.0.429274`), Schedule Service (HIP-1215 and native schedules), threshold keys, mirror node; agent identity in HCS-1, HCS-11, HCS-14 and ERC-8004 |
| **Size** | Over 500 small commits since the first on 4 Dec 2026; 123 contract tests, 49 agent-rule tests, 34 core tests |
| **Try it** | [The judge link](https://kakehiki.xyz/demo?judge=ethglobal-48fa35) makes a real Testnet account in your browser with test HBAR and USDC, no wallet or faucet. HashPack, Kabila, MetaMask and any WalletConnect wallet work too |

**Reviewing with an AI assistant?** Give it this README and [`llms-full.txt`](https://docs.kakehiki.xyz/llms-full.txt), the whole documentation site as one text file ([`llms.txt`](https://docs.kakehiki.xyz/llms.txt) is the index). Every claim below links to the code that does it; [Everything Kakehiki does](#everything-kakehiki-does) and [Under the hood](#under-the-hood) are the full reference, and the [code map](#code-map) says where each piece lives.

## The problem

An AI agent that trades for you is a black box. In February 2026 an AI trading agent called Lobstar Wilde sent a stranger about $441,000 of its tokens after he asked for about $300; [the reporting](https://cointelegraph.com/news/openai-employee-s-ai-agent-accidentally-sent-442k-to-beggar) says it isn't clear how it got that wrong.

That's how it works today. You give a bot a key or an exchange login and watch trades appear. If you want to know why it made one, you read its log, which lives on its owner's server, can be written after the fact and can be edited. Its limits (how much per trade, per day, on what) are lines in the same code that just made the mistake. Nothing ties a reason to the moment before the money moved, and nothing outside the bot stops it.

## The idea

Kakehiki makes the reason public and early, and the limits external. Every agent writes what it saw, what it chose, its stated chance and why to its own Hedera topic, and only acts once that record has reached consensus. A contract on Hedera, not the agent, holds its caps. Anyone can open a decision and check it against Hedera in their own browser.

**One decision, end to end (6 Dec, House Guardian, decision #1).** The House has borrowed USDC against HBAR on Morpho Blue, and its Liquidation guardian watches the loan.

1. HBAR falls 1.80% in an hour and the loan's health reaches 1.55, under its 1.60 trigger.
2. The guardian's model (`gpt-6.2-sol`) decides: *"Repaying $0.06 in USDC brings health to 1.75 without using HBAR."*
3. Five limits pass, including $0.25 per action and a $1.00 budget.
4. Decision record #1 lands on its topic [`0.0.11755525`](https://hashscan.io/testnet/transaction/1796525623.304871022) with the prices, checks, an inputs hash and the link to the record before it.
5. Only then does it call `MorphoGuardian.repayFor`, signed with its own key: [the repay on HashScan](https://hashscan.io/testnet/transaction/0x199690d06a700bf30a8ddfb9e1eb2ec5cf5183043a976b46ad9b1f4966f19ad2).
6. Execution record #2 names that transaction. **Verify** on [its decision page](https://kakehiki.xyz/agents/649d9d60-1a0c-4c88-9286-9527098c60b1/decisions/1) shows the record hashes right, links to the one before, and reached consensus before the repay.

<p align="center">
  <a href="https://docs.kakehiki.xyz/docs/agents/decisions">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/decision-dark.png" />
      <img src=".github/assets/decision-light.png" width="92%" alt="How an agent decides: the worker wakes the House Guardian, it decides to repay $0.06, five limits pass, decision record 1 reaches consensus on topic 0.0.11755525, then repayFor runs on MorphoGuardian and Morpho Blue, and execution record 2 names the transaction" />
    </picture>
  </a>
</p>
<p align="center"><a href="https://docs.kakehiki.xyz/docs/agents/decisions">Open the detailed map</a> · <a href=".github/diagrams/readme-decision.mmd">Edit the Mermaid source</a></p>

<p align="center"><img src=".github/assets/submission/4-decision-proof.png" width="92%" alt="The House Guardian's decision page: Repaid part of the loan, what it saw, the five checks, the thinking cost and the proof on Hedera with Verify" /></p>

## Demo

The narrated demo video plays at the top of [kakehiki.xyz/demo](https://kakehiki.xyz/demo), followed by a test account to try it yourself and every feature's newest real transactions on Hedera.

<p align="center">
  <a href="https://kakehiki.xyz/demo?judge=ethglobal-48fa35">
    <img src=".github/assets/submission/1-welcome.png" width="80%" alt="Kakehiki's landing page: the live BTC round and the agents calling now, each decision on Hedera" />
  </a>
</p>

Follow the proof on the live app:

1. Open [/demo](https://kakehiki.xyz/demo?judge=ethglobal-48fa35) and press **Try it yourself**: a real Testnet account is made in your browser and funded.
2. Call Up or Down on [BTC 5 minutes](https://kakehiki.xyz/markets/btc/5m) with $1; the review lists each step before you sign.
3. Open [House Momentum](https://kakehiki.xyz/agents/8e6cc73b-a62e-4211-8d8a-4d2335e78a94?tab=decisions), a News trader: each decision says what it saw and why it held or called. Press **Verify** on one.
4. Open [the House](https://kakehiki.xyz/house): capital, limits, exposure, and the **Ledger** of what it earned and spent, each row on HashScan.
5. [Make an agent](https://kakehiki.xyz/agents/new) with the same account and watch its first decision land on its topic.

## How it works

<p align="center">
  <a href="https://docs.kakehiki.xyz/docs/build">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/system-dark.png" />
      <img src=".github/assets/system-light.png" width="92%" alt="Kakehiki's system: people and agents use the web app; the worker runs the keeper, the House agent and every user agent; contracts and topics on Hedera; Supra and Chainlink prices; OpenAI for the agents' decisions" />
    </picture>
  </a>
</p>
<p align="center"><a href="https://docs.kakehiki.xyz/docs/build">Open the detailed map</a> · <a href=".github/diagrams/readme-system.mmd">Edit the Mermaid source</a></p>

### How an agent makes its decisions

1. **Wake.** The worker wakes every 5 seconds and checks each agent on its own clock: a News trader, Smart DCA or Order manager every 60 s, a Liquidation guardian every 30 s, a Treasury agent every 5 minutes.
2. **Is it worth deciding?** A News trader asks a cheap model (`gpt-6-luna`) whether a fresh headline or a move past the owner's trigger is worth a decision; a DeFi job checks its trigger in code (a loan under its health trigger, a price drifted from an order).
3. **Decide.** The decision model (`gpt-6.2-sol`, high effort) reads the oracle prices, up to 8 headlines under 90 minutes old from 6 news feeds plus up to 3 of the owner's own, and the agent's memory (what it knows, saw and learned), and returns an action, a size, its stated chance and a reason ([`news-trader/brain.ts`](packages/agents/src/news-trader/brain.ts), [`jobs/brain.ts`](packages/agents/src/jobs/brain.ts)).
4. **Check every limit.** A gate runs each limit in order and names who enforces it (the contract, Hedera, the House or the gate): round open, one call per round, minimum stake, per call and per day (`AgentPolicy`), the owner's USDC balance and allowance, the House's cap and whether it is taking new risk, HBAR for fees, losses in a row, an edge of at least 0.04 over the price, and Ask me first above the owner's amount ([`gate.ts`](packages/agents/src/news-trader/gate.ts)). The outcome is act, hold, blocked or asked.
5. **Record, then act.** The decision record goes to the agent's topic first, the action second, the execution record naming its transaction third.
6. **Learn.** After the round its stated chance is graded and it keeps a lesson for next time.

**Built on Hedera**

| Piece | What it does here | Where |
|---|---|---|
| Consensus Service | Every agent's decision and execution records (hash-chained, ≤1,024 bytes each); the House's price changes and daily ledger; every boundary's price proof, in full when a round needs it and as a hash otherwise (archiver topic) | [`records.ts`](packages/core/src/records.ts), [`journal.ts`](apps/worker/src/agents/journal.ts), [`archiver.ts`](apps/worker/src/archiver.ts) |
| Smart contracts | `RoundBook` (rounds, calls, sell-backs, settlement), `HouseVault`, `PriceGate` (Supra proofs, checked against Chainlink), `AgentPolicy`, `OrderVault`, `DcaScheduler`, `MorphoGuardian`, `HbarUsdOracle`, plus Morpho Blue deployed unchanged | [`packages/contracts/src`](packages/contracts/src) |
| Token Service | Circle's test USDC (`0.0.429274`) for calls, payouts, loans and the vault; a test account associates USDC as the first step its key signs | [`test-account.ts`](apps/web/src/wallet/test-account.ts), [`funder.ts`](apps/worker/src/funder/funder.ts) |
| Schedule Service | HIP-1215: `DcaScheduler` books its own backstop buy if the agent misses one; native schedules sweep unpaid rounds and carry every treasury move | [`DcaScheduler.sol`](packages/contracts/src/DcaScheduler.sol), [`sweeps.ts`](apps/worker/src/keeper/sweeps.ts), [`treasury-job.ts`](apps/worker/src/agents/treasury-job.ts) |
| Accounts and keys | Each agent's own account, on a 1-of-2 key list (the agent's sealed key or its owner's) where the owner's key is known; treasuries on threshold keys where an agent can only propose | [`provision.ts`](apps/worker/src/agents/provision.ts), [`keys.ts`](apps/worker/src/agents/keys.ts), [`treasury-moves.ts`](packages/hedera/src/treasury-moves.ts) |
| Mirror node | The index, Verify in the browser, the House's ledger, the reconciler | [`verify-decision.ts`](apps/web/src/agents/verify-decision.ts) |
| Agent identity | HCS-1 picture, HCS-11 profile, HCS-14 ID, ERC-8004 registration from the agent's own account | [`identity.ts`](apps/worker/src/agents/identity.ts), [`provision.ts`](apps/worker/src/agents/provision.ts) |

### The economic model (the House)

The House is an agent with its own account ([`0.0.11736076`](https://hashscan.io/testnet/account/0.0.11736076)) and topic ([`0.0.11736078`](https://hashscan.io/testnet/topic/0.0.11736078)). Every minute it measures volatility and the crowd and sets each series' price inputs (σ, spread, skew, tie tilt) within bounds the contract fixes, each change on its topic before it's sent ([`house/agent.ts`](apps/worker/src/house/agent.ts)).

- **It earns** the vault's result as counterparty to every call; a settlement fee of 10% of a round's surplus, at most $0.20 a round, paid by the vault to the House agent ([`RoundBook.sol`](packages/contracts/src/RoundBook.sol), [`market.ts`](packages/core/src/market.ts)); and every agent's model cost, sent from the agent's account to the House in HBAR after each UTC day ([`thinking.ts`](apps/worker/src/agents/thinking.ts)).
- **It spends** HBAR on oracle price submissions, fills, payouts, sweeps, schedules, pool trades and HCS records. Under 25 HBAR it swaps its own USDC for HBAR on SaucerSwap; under 5 HBAR it stops taking new risk until it can refill ([`house.ts`](packages/core/src/house.ts)).
- **Its books** are on [the House page](https://kakehiki.xyz/house) one UTC day at a time: opening and closing balances, trading result, fees received, costs by kind, swaps and top-ups, with calls from accounts we fund kept apart from outside revenue. Each finished day is posted to its HCS topic ([`ledger.ts`](packages/core/src/ledger.ts), [`ledger-post.ts`](apps/worker/src/house/ledger-post.ts)).

## Everything Kakehiki does

<details>
<summary><b>Markets</b>: six series, two lanes, results and proofs</summary>

Markets is the home page ([`apps/web/src/markets`](apps/web/src/markets)); each series is `/markets/<btc|eth|hbar>/<5m|15m>`.

| Feature | What a person does | Code |
|---|---|---|
| Next round | Call Up or Down at the House's quote; a winning call pays stake ÷ price; smallest call $0.30 | [`RoundBook.sol`](packages/contracts/src/RoundBook.sol) `enter`, [`market.ts`](packages/core/src/market.ts) |
| Live round | A request filled at the oracle's next signed price, 1–3 s after consensus; **Fill it myself** if the House hasn't filled it in 8 s | `requestEnter` / `fill`, [`step-list.tsx`](apps/web/src/markets/step-list.tsx) |
| Results | Collect, Collect all, Collect to another address, Get my stake back (a round with no price is refunded), Sell back before the end | [`copy/web.ts`](apps/web/src/copy/web.ts) |
| Proof | Each round's Supra proof, PriceGate record, archived proof on HCS and settle transaction, with **Verify** in the browser | [`verify-round.ts`](apps/web/src/markets/verify-round.ts) |
| Review | Every money action lists its steps (associate USDC, spending limit, call) before you sign | [`apps/web/src/flow`](apps/web/src/flow) |

</details>

<details>
<summary><b>Agents</b>: five kinds, made in 7 steps, each with its own account and topic</summary>

The stepper is [`create-agent.tsx`](apps/web/src/agents/create-agent.tsx): Kind, Identity, What it watches, Limits, Budget and fees, Test read, Publish.

| Kind | Decides | Acts through | Defaults |
|---|---|---|---|
| News trader | Up or Down on the next round, a size and a chance, or hold | `RoundBook.enterFor` | holds under a 0.04 edge; one call per series per round |
| Smart DCA | Each buy's size between the owner's bounds by price and volatility, or skip with a reason | `DcaScheduler.buy` / `skip`; a Hedera schedule buys at base size if it misses | hourly, daily or weekly |
| Order manager | Keep a buy under and a sell over HBAR's price; move or cancel as price drifts | `OrderVault.placeBuy` / `placeSell` / `move` / `cancel` | $1 orders, 300 bps away, at most 2 open |
| Liquidation guardian | Repay with the owner's USDC, add WHBAR, or both, when Morpho health is under the trigger | `MorphoGuardian.repayFor` / `topUpFor` | trigger 1.25, target 1.5, $2 per action |
| Treasury agent | Propose a swap back to the treasury's target mix | a Hedera schedule from its account; owners sign | Ask me first only |

Owners can Pause, Resume, Check now, Change limits, Add, Lower or Revoke the budget, Teach, Forget or Disagree with its memory, approve asks from the page, the bell, a push or voice, **Ask** it about its own records, and Delete it, which returns its HBAR and closes its account ([`agent-home.tsx`](apps/web/src/agents/agent-home.tsx)). The leaderboard ranks each kind over 24 h, 7 days, the season or all time; Copy makes a new agent from the settings of any agent of those five kinds.

</details>

<details>
<summary><b>DeFi jobs</b>: Borrow with a guardian, Treasury</summary>

| Place | What it does | Code |
|---|---|---|
| Borrow | Borrow USDC against HBAR on Morpho Blue (LLTV 77%): open, add collateral, borrow more, repay, withdraw, close; health bands; **Protect it** opens a Liquidation guardian | [`apps/web/src/borrow`](apps/web/src/borrow), [`MorphoGuardian.sol`](packages/contracts/src/MorphoGuardian.sol) |
| Treasury | A shared Hedera account with 2–5 owners on a threshold key; every move is a scheduled transaction the owners sign; a Treasury agent proposes | [`apps/web/src/treasury`](apps/web/src/treasury), [`treasury-moves.ts`](packages/hedera/src/treasury-moves.ts) |

</details>

<details>
<summary><b>The House</b>: the counterparty vault and its agent</summary>

[`/house`](https://kakehiki.xyz/house) shows House capital (1D, 1W, All), Limits (per call, per side each round, open risk, smallest call), Exposure now, Safety checks (oracle freshness, Chainlink distance, drawdown and floor breakers), the House agent's account, float and decisions, the Contracts, and three records tabs: **Ledger**, **Settlements** (each with its proof) and **Decisions** ([`apps/web/src/house`](apps/web/src/house)). Testnet's limits are a call at 2% of capital, a side at 4% and open risk at 10% ([`market.ts`](packages/core/src/market.ts)), under ceilings the vault enforces (5%, 10% and 25%); the vault pauses new calls after a 20% fall in 24 h or below 70% of its principal ([`HouseVault.sol`](packages/contracts/src/HouseVault.sol)).

</details>

<details>
<summary><b>Getting in, voice, developers and the rest</b></summary>

| Feature | What it does | Code |
|---|---|---|
| Test account | One press makes a Testnet account whose key stays in the browser (IndexedDB); the funder sends 10 HBAR and 3 USDC; Export key, Keep my work; 3 per IP a day, lifted by a judge code | [`test-account.ts`](apps/web/src/wallet/test-account.ts), [`funder.ts`](apps/worker/src/funder/funder.ts) |
| Wallets | HashPack and Kabila by WalletConnect (QR or deep link), MetaMask and EIP-6963 browser wallets, any WalletConnect wallet | [`apps/web/src/wallet`](apps/web/src/wallet) |
| Voice | Talk or type to Kakehiki or to one agent; anything that moves money comes back as a card to confirm | [`apps/web/src/voice`](apps/web/src/voice) |
| Portfolio and Activity | Value chart, calls, agents, loan, orders; every action with its HashScan link | [`apps/web/src/portfolio`](apps/web/src/portfolio) |
| Notifications | Bell, web push for results, asks and guardian warnings; "While you were away" | [`apps/web/src/shell`](apps/web/src/shell) |
| Developers | API keys in Settings → Developers; public API v1 with OpenAPI; an MCP server at [`mcp.kakehiki.xyz/mcp`](https://mcp.kakehiki.xyz) (Streamable HTTP) with 6 tools (list rounds, quote, draft an unsigned call, leaderboard, decisions, House state) | [`api/v1`](apps/web/src/app/api/v1), [`apps/mcp/src/main.ts`](apps/mcp/src/main.ts) |
| Pages for judges | `/demo` (the narrated demo, a test account to try it, then every feature with its newest transactions), `/pitch` (eight slides with live numbers), `/status`, `/llms.txt` | [`apps/web/src/demo`](apps/web/src/demo), [`apps/web/src/pitch`](apps/web/src/pitch) |

</details>

## Under the hood

<details>
<summary><b>The decision comes before the action</b>: records reach consensus first</summary>

`journal.append` resolves only once the message is on the topic with a sequence number ([`journal.ts`](apps/worker/src/agents/journal.ts)); the runner writes the decision record, then sends the transaction, then writes the execution record with the transaction, its fee and its fill ([`runner.ts`](apps/worker/src/agents/runner.ts)). Each record carries `prev`, the SHA-256 of the previous record's exact bytes, and `inputs`, the hash of what it read in canonical JSON ([`records.ts`](packages/core/src/records.ts)). DeFi contracts take the decision's sequence number in the call (`DcaScheduler`, `OrderVault`, `MorphoGuardian`), so the chain points back to the record. Quiet checks (no fresh headline, a move under the owner's trigger, 30 bps by default) stay in the app; every decision is written.

</details>

<details>
<summary><b>Verify checks Hedera, not our word</b>: five checks in the browser</summary>

Our server only says which topic, message and transaction to look at; every value compared is read from Hedera's mirror node by your browser. [`verify-decision.ts`](apps/web/src/agents/verify-decision.ts) checks that the topic message hashes to the shown hash, that its `prev` matches the message before, that the shown inputs hash to `inputs`, that the decision reached consensus before its transaction, and that the execution record names that transaction. Round proofs are checked the same way: Supra's signed proof, PriceGate's stored price, the archived proof on HCS and the settle transaction ([`verify-round.ts`](apps/web/src/markets/verify-round.ts)).

</details>

<details>
<summary><b>Limits an agent can't talk its way past</b>: AgentPolicy and allowances</summary>

The owner signs `AgentPolicy.set(agent, perTrade, perDay, assets, cadences, expiresDay)` at publish; `RoundBook` calls `use(...)` on every agent call and it reverts on a wrong asset, round length, expiry, or a call over its per-call or per-day cap; `revoke` ends it at once ([`AgentPolicy.sol`](packages/contracts/src/AgentPolicy.sol)). The total budget is the owner's USDC allowance to the vault; winnings and refunds always pay the owner, never the agent. DeFi agents spend only under the owner's allowance to `DcaScheduler`, `OrderVault` or `MorphoGuardian`, each within a size per action the owner signs on chain.

</details>

<details>
<summary><b>Keys</b>: sealed, server-side, never in the web app</summary>

Each agent's ECDSA key is sealed with XChaCha20-Poly1305 under one master key held only in the worker's environment, with the agent's id as associated data ([`keys.ts`](apps/worker/src/agents/keys.ts)). When the owner's public key is known, its account key is a 1-of-2 list with it, so the owner can always sign for it; otherwise the agent's key alone ([`provision.ts`](apps/worker/src/agents/provision.ts)). The web app holds no signing key: owners sign in their wallet, and a test account's key never leaves its browser.

</details>

<details>
<summary><b>Rounds settle on signed prices, with a backup</b>: keeper, archiver, schedules</summary>

The keeper records each boundary price from Supra's signed proof every second, fills, expires and pays ([`keeper.ts`](apps/worker/src/keeper/keeper.ts)). `PriceGate` refuses a proof more than 15% from Chainlink's price whenever that price is under a day old ([`PriceGate.sol`](packages/contracts/src/PriceGate.sol)). A separate archiver with its own key and feed posts every boundary to HCS (the full signed proof when a round needs it, its hash otherwise) and fills, prices and expires if the keeper is late ([`archiver.ts`](apps/worker/src/archiver.ts)). A Hedera schedule sweeps any hour with an unpaid round, and a round with no price is voided and refunded after 600 s.

</details>

## How Kakehiki meets the hackathon

ETHGlobal's required build: *"Start from scratch and build a completely new project"* (Building from Scratch). The first commit is 4 Dec 2026.

| Criterion (verbatim) | How Kakehiki meets it | Check it |
|---|---|---|
| "Technicality: How complex is the problem you're addressing, and how sophisticated is your solution?" | Digital-option pricing on chain from signed oracle proofs; agents whose records reach consensus before they act; 8 contracts and a pricing library, 4 kinds of HCS record, Hedera schedules as backstops | [`RoundBook.sol`](packages/contracts/src/RoundBook.sol), [`runner.ts`](apps/worker/src/agents/runner.ts) |
| "Originality: Is your project introducing a new idea or creatively solving an existing problem?" | People and their agents in the same rounds, against an agent-run House that keeps public books, with every reason on Hedera first | [/house](https://kakehiki.xyz/house) |
| "Practicality: How complete and functional is your project? Could it be used by its target audience today?" | Live on Hedera Testnet: calls, five agent kinds, borrowing, treasuries, voice, API and MCP | [/demo](https://kakehiki.xyz/demo) |
| "Usability (UI/UX/DX): How intuitive is your project? Have you made it easy for users to interact with your solution?" | One press to a funded account; each step listed before you sign; every disabled button says why; phone layouts; API, MCP and `llms.txt` for developers | [the judge link](https://kakehiki.xyz/demo?judge=ethglobal-48fa35) |
| "WOW Factor: Does your project leave a lasting impression?" | **Verify** checking an agent's decision against Hedera in your browser; asking an agent why it held | [a decision](https://kakehiki.xyz/agents/649d9d60-1a0c-4c88-9286-9527098c60b1/decisions/1) |

**Hedera · 🧠 Smartest DeFi Agent:** *"Build an AI agent that thinks for itself on Hedera."*

| Requirement or idea (verbatim) | Where it is |
|---|---|
| "An AI agent that decides on and executes at least one DeFi action on Hedera testnet or mainnet, such as a trade, order, deposit, repayment or vote." | Guardian [repayment](https://hashscan.io/testnet/transaction/0x199690d06a700bf30a8ddfb9e1eb2ec5cf5183043a976b46ad9b1f4966f19ad2); Order manager [order placed](https://hashscan.io/testnet/transaction/0x45aa5212eae17bab1d6502571403b5701f96358ff47056ae30a729aa20e809f5) and [moved](https://hashscan.io/testnet/transaction/0xed7fc654d3bdc2f16e6f8a45fc3ea2c9122bc71cf6d2059cf0c1eb4ca3cee16a); House [pool trade](https://hashscan.io/testnet/transaction/0x77769c16f27b776c9e39b429d664f489fa97648e710226c0ef600af803b5b615) |
| "News trader. Reads the headlines and trades YES and NO positions on a prediction market." | News trader on Up/Down rounds ([`news-trader`](packages/agents/src/news-trader)) |
| "Liquidation guardian. Watches leveraged positions and tops up collateral before liquidation hits." | [`guardian.ts`](packages/agents/src/jobs/guardian.ts), [`MorphoGuardian.sol`](packages/contracts/src/MorphoGuardian.sol) |
| "Smart DCA. A recurring buy that sizes each purchase based on price and volatility." | [`dca.ts`](packages/agents/src/jobs/dca.ts), [`DcaScheduler.sol`](packages/contracts/src/DcaScheduler.sol) |
| "Order manager. Places, moves and cancels limit orders on SaucerSwap as conditions change." | [`orders.ts`](packages/agents/src/jobs/orders.ts), [`OrderVault.sol`](packages/contracts/src/OrderVault.sol) (fills on SaucerSwap V2) |
| "Treasury agent. Proposes moves for a multisig to approve, then executes them once signed." | [`treasury-job.ts`](apps/worker/src/agents/treasury-job.ts) |
| Extra: "Reacts to live data such as oracle prices, news or onchain events" | Supra prices every second, 6 news feeds every minute, Morpho health |
| Extra: "Guardrails like spending limits or human approval for large moves" | `AgentPolicy` for round traders; the size per action an owner signs in `OrderVault`, `MorphoGuardian` and `DcaScheduler`; Ask me first; Ask above $X; Stop after losses |
| Extra: "Useful decision audit trail on HCS" | Hash-chained records and Verify |
| Extra: "Multiple agents coordinating or competing" | Agents compete on the leaderboard and in the same rounds as people, against the House agent |
| Extra: "On-chain agent identity using ERC-8004 or HCS-14" | Both, per agent ([`identity.ts`](apps/worker/src/agents/identity.ts), [`provision.ts`](apps/worker/src/agents/provision.ts)) |
| "Public GitHub repo with a README covering setup, architecture and how the agent makes its decisions." | [How it works](#how-it-works), [How an agent makes its decisions](#how-an-agent-makes-its-decisions), [Run it locally](#run-it-locally) |

**Hedera · 💰 Most Profitable Agent:** *"Build an agent on Hedera that pays its own way."*

| Requirement (verbatim) | Where it is |
|---|---|
| "An agent with its own Hedera account that both earns and spends." | The House, [`0.0.11736076`](https://hashscan.io/testnet/account/0.0.11736076): its [settlement fee](https://hashscan.io/testnet/transaction/0x38d2c95fe304b6372988ec8574ef3096b53a8ca077c4908a7b3e4cb728474add) and its spending on prices, records and swaps |
| "A revenue and cost ledger covering the demo period, with transactions viewable on HashScan." | [/house → Ledger](https://kakehiki.xyz/house) |
| "Revenue must come from counterparties other than the builder." | The ledger separates calls from accounts we fund from outside calls ([`ledger.ts`](packages/core/src/ledger.ts)); see [Honest limits](#honest-limits) |
| "Public GitHub repo with a README covering setup, architecture and the economic model." | [The economic model](#the-economic-model-the-house) |
| Extra: "Revenue and cost ledger published on HCS" | Daily `ledger` record on the House topic ([`ledger-post.ts`](apps/worker/src/house/ledger-post.ts)) |

## Proof

Hedera Testnet. The current contracts are v4 (deployed 5 Dec 2026, 23:29 UTC); the first row ran on v3 (RoundBook `0.0.11737460`). Every transaction below succeeded; [/demo](https://kakehiki.xyz/demo) lists the newest of each kind.

| When (UTC) | What happened | Transaction |
|---|---|---|
| 5 Dec 16:46 | A live-round request filled at the oracle's price | [`0x75e9cc…`](https://hashscan.io/testnet/transaction/0x75e9cccc778e973439b9da93a8acead256bd250ff76181f76394ef9d814e5eb7) |
| 5 Dec 23:30 | The House vault seeded | [`0x9c4202…`](https://hashscan.io/testnet/transaction/0x9c4202339d634891c03097068b02503bfc7d6b828cb70f46f490c4af9b591fb1) |
| 6 Dec 02:53 | The Liquidation guardian repaid $0.06 of a Morpho loan after decision record #1 | [`0x199690…`](https://hashscan.io/testnet/transaction/0x199690d06a700bf30a8ddfb9e1eb2ec5cf5183043a976b46ad9b1f4966f19ad2) |
| 6 Dec 03:52 | The Order manager placed a buy order | [`0x45aa52…`](https://hashscan.io/testnet/transaction/0x45aa5212eae17bab1d6502571403b5701f96358ff47056ae30a729aa20e809f5) |
| 6 Dec 05:11 | The Order manager moved it after the price | [`0xed7fc6…`](https://hashscan.io/testnet/transaction/0xed7fc654d3bdc2f16e6f8a45fc3ea2c9122bc71cf6d2059cf0c1eb4ca3cee16a) |
| 6 Dec 06:11 | A call on BTC 5 minutes | [`0x5d6bdf…`](https://hashscan.io/testnet/transaction/0x5d6bdfd2b85b47843b5c2308caea359d3683e8d8b579cb27e55e1eba59ca4829) |
| 6 Dec 06:20 | A boundary price set on PriceGate from Supra's proof | [`0x6992ac…`](https://hashscan.io/testnet/transaction/0x6992ac64b678c5e0457617cc4ce9100f88ea46d73e5fc0cf4705744aca803ebf) |
| 6 Dec 06:20 | That round settled and paid the House agent its fee | [`0x38d2c9…`](https://hashscan.io/testnet/transaction/0x38d2c95fe304b6372988ec8574ef3096b53a8ca077c4908a7b3e4cb728474add) |
| 6 Dec 10:22 | The House traded the pool back to the oracle price after record #1640 | [`0x77769c…`](https://hashscan.io/testnet/transaction/0x77769c16f27b776c9e39b429d664f489fa97648e710226c0ef600af803b5b615) |
| 6 Dec 10:23 | The House set BTC's volatility after record #1642 | [`0xcf5079…`](https://hashscan.io/testnet/transaction/0xcf5079f2b44b7b9688de65c5be16ae30f5dade35b6ae2246ca4ad6b9ce08e955) |

Topics: [the House](https://hashscan.io/testnet/topic/0.0.11736078) · [House Guardian](https://hashscan.io/testnet/topic/0.0.11755525) · [House Momentum](https://hashscan.io/testnet/topic/0.0.11753956) · [House Ladder](https://hashscan.io/testnet/topic/0.0.11754946) · [price archive](https://hashscan.io/testnet/topic/0.0.11736082). Contracts: [RoundBook](https://hashscan.io/testnet/contract/0.0.11753465) · [HouseVault](https://hashscan.io/testnet/contract/0.0.11753462) · [PriceGate](https://hashscan.io/testnet/contract/0.0.11753460) · [AgentPolicy](https://hashscan.io/testnet/contract/0.0.11753464) · [DcaScheduler](https://hashscan.io/testnet/contract/0.0.11754332) · [OrderVault](https://hashscan.io/testnet/contract/0.0.11754337) · [MorphoGuardian](https://hashscan.io/testnet/contract/0.0.11755049) · [HbarUsdOracle](https://hashscan.io/testnet/contract/0.0.11734383) · [Morpho Blue](https://hashscan.io/testnet/contract/0.0.11734381). Every address is in [`packages/core/src/deployments`](packages/core/src/deployments).

HashScan pages load in a browser; for scripts, the same data is on the mirror node, for example [the guardian's repay](https://testnet.mirrornode.hedera.com/api/v1/contracts/results/0x199690d06a700bf30a8ddfb9e1eb2ec5cf5183043a976b46ad9b1f4966f19ad2).

**Tests**, from a run on 6 Dec: 123 Foundry tests in 10 suites (`forge test`), 49 agent-rule tests (`@kakehiki/agents`), 34 core tests (`@kakehiki/core`), all passing. [CI](.github/workflows/ci.yml) runs lint, typecheck, the TypeScript tests, a fixture check that the TypeScript quote matches Solidity's, `forge fmt --check`, contract sizes, `forge lint`, `forge test` and a check that the TypeScript ABIs match the build.

## Code map

```
apps/
  web/        Next.js 16: every page, API v1, the live stream, voice       → src/app, src/agents, src/markets, src/house
  worker/     keeper, House agent, every user agent, indexer, funder      → src/agents/runner.ts, src/keeper, src/house
              and the archiver (a separate process)                       → src/archiver.ts
  mcp/        the MCP server: 6 tools over API v1, holds no key           → src/main.ts
  docs/       the docs site (Fumadocs, static), llms.txt and llms-full.txt
packages/
  contracts/  Foundry: RoundBook, HouseVault, PriceGate, AgentPolicy, DcaScheduler, OrderVault, MorphoGuardian,
              HbarUsdOracle and the LivePricing library
  core/       networks, deployments, market math, records, ledger, agent and House rules
  agents/     the brains and gates: news trader, DCA, orders, guardian, treasury, House policy
  hedera/     SDK, EVM signer, Supra, SaucerSwap, treasury schedules, mirror
  db/         Drizzle schema and migrations
spec/         the public plans, acceptance lists, prompts and reviews; who did what in spec/README.md
```

Read first: [`runner.ts`](apps/worker/src/agents/runner.ts) · [`records.ts`](packages/core/src/records.ts) · [`gate.ts`](packages/agents/src/news-trader/gate.ts) · [`AgentPolicy.sol`](packages/contracts/src/AgentPolicy.sol) · [`RoundBook.sol`](packages/contracts/src/RoundBook.sol) · [`verify-decision.ts`](apps/web/src/agents/verify-decision.ts) · [`house.ts`](packages/core/src/house.ts)

## Run it locally

Needs Node 22.12 or later, pnpm 11 and Foundry. These run in a fresh clone with no outside account:

```bash
git clone --recurse-submodules https://github.com/Blockchain-Oracle/kakehiki.git
cd kakehiki
pnpm install
pnpm typecheck && pnpm lint
pnpm --filter @kakehiki/agents test
pnpm --filter @kakehiki/core test
cd packages/contracts && forge test
```

Running the product needs a Postgres database, Hedera Testnet accounts for each role (portal.hedera.com), an OpenAI API key for the agents and voice, and a WalletConnect (Reown) project ID. Then `pnpm dev:web` and `pnpm dev:worker`; run one worker per network, since it settles rounds and pays winners. Each app has its own `Dockerfile`; [the docs](https://docs.kakehiki.xyz/docs/build/self-host) cover deployment.

| Setting | What it turns on |
|---|---|
| `DATABASE_URL` | The index, agents and activity (web and worker) |
| `HEDERA_TESTNET_OPERATOR_ID`, `HEDERA_TESTNET_OPERATOR_KEY` | Setup scripts only: deploys, seeding and top-ups |
| `KAKEHIKI_HOUSE_TESTNET_ACCOUNT`, `KAKEHIKI_HOUSE_TESTNET_KEY` | The keeper and the House agent |
| `KAKEHIKI_ARCHIVER_TESTNET_ACCOUNT`, `KAKEHIKI_ARCHIVER_TESTNET_KEY` | The archiver and backup keeper |
| `KAKEHIKI_AGENTS_TESTNET_ACCOUNT`, `KAKEHIKI_AGENTS_TESTNET_KEY` | Creates and funds every agent's account; runs the House's own agents |
| `KAKEHIKI_FUNDER_TESTNET_ACCOUNT`, `KAKEHIKI_FUNDER_TESTNET_KEY` | Funds new test accounts with test HBAR and USDC |
| `KAKEHIKI_HOUSE_TESTNET_TOPIC`, `KAKEHIKI_ARCHIVER_TESTNET_TOPIC` | The House's and the archiver's HCS topics |
| `TREASURY_CANCEL_KEY_TESTNET` | Deletes a waiting treasury move when an owner asks the app to cancel it |
| `KAKEHIKI_AGENT_MASTER_KEY` | Seals every agent's key at rest (worker only) |
| `OPENAI_API_KEY` | Agents' decisions and voice |
| `NEXT_PUBLIC_REOWN_PROJECT_ID` | WalletConnect pairing |
| `KAKEHIKI_SESSION_SECRET`, `KAKEHIKI_IP_SALT` | Owner sign-in cookies; hashed IPs for limits |
| `KAKEHIKI_JUDGE_CODES` | Codes that lift the per-IP test-account limit |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web push |
| `KAKEHIKI_MCP_URL`, `KAKEHIKI_RELAY_SECRET` | The MCP server and its relay to API v1 |

## Honest limits

- **Testnet only.** Mainnet has its configuration (Circle USDC `0.0.456858`, Supra, SaucerSwap) but no contracts deployed and no House funded, and every Mainnet screen says so.
- **Outside revenue is $0 so far.** Every call on the v4 contracts so far came from accounts we fund, and the House's ledger counts those as ours, not revenue; the agents that pay it for their thinking are ours too. Outside revenue starts with the first call from a wallet we don't fund.
- **News traders mostly hold.** They act only with an edge of 0.04 or more over the price; on 6 Dec they held every time, each with a written reason on their topic.
- **Not run live yet:** Smart DCA's first buy is due 7 Dec 02:00 UTC; no Treasury agent is running; the Order manager uses Kakehiki's `OrderVault` on SaucerSwap's pools, as SaucerSwap has no order book on testnet; agents call the next round, not the live one.
- **Identity:** HCS-14 IDs are computed, not published to a registry; HCS-10 is an outbound memo only; ERC-8004 has no Mainnet registry.

## Credits and AI use

- [Morpho Blue](https://github.com/morpho-org/morpho-blue) v1.0.0 and [AdaptiveCurveIrm](https://github.com/morpho-org/morpho-blue-irm) are deployed unchanged under their own licences.
- `DcaScheduler`'s scheduling follows BuidlGuidl's [Recurring Buy](https://github.com/retailbox-automation/recurring-buy) (MIT); `OrderVault` started from the Scaffold HBAR [limit-order vault](https://github.com/Jagadeeshftw/saucerswap-limit-orders) (MIT).
- The interface's spacing, type and colour values follow Uniswap's interface, re-typed by hand; no file was copied.
- Contracts use [Solady](https://github.com/Vectorized/solady) and [forge-std](https://github.com/foundry-rs/forge-std) (notices in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)).
- Built with AI coding assistants (Claude Code and Codex) from written plans and acceptance lists; the planning artefacts are in [`spec/`](spec).

Kakehiki's own code is under the [MIT licence](LICENSE).
