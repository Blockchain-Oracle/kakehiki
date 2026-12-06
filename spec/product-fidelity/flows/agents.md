# Agents: create, fund, decide, ask, remember, compete, stop, delete

Sources: `../../10-build/research/04-agent-identity-audit-accounts.md` (identity, HCS trail, accounts, leaderboard), `03-hedera-defi-actions.md` §5 (guardrails), `05-voice-brain-stack-wallets.md` §2 (brain), `07-past-projects-ui.md` §7.4 (owner's agent screens).

## 1. Create (stepper page, Uniswap's create-position layout)
Left: sticky 360 px step rail (32 px numbered circles, "Step N", title). Right: one bordered card per step; finished steps collapse to a one-line summary with Edit. Draft saved in the browser; leaving and coming back resumes. Entry: Agents → **Create agent**, an empty "Your agents" tab, a kind's leaderboard ("Make a News trader"), Copy on any agent, the guardian offer on a borrow position, the treasury page, or voice ("make me a DCA agent" opens the draft).

| Step | Contents | Checks as you go |
|---|---|---|
| 1 · Kind | Five cards with one line each: **News trader** "Reads headlines and live prices, calls rounds" · **Smart DCA** "Buys on a schedule, sizes each buy by price and volatility" · **Order manager** "Places, moves and cancels limit orders as the market shifts" · **Liquidation guardian** "Watches your borrow position and tops it up before liquidation" · **Treasury agent** "Proposes treasury moves for owners to sign" | Guardian: `guardian-no-position` if none; Treasury: pick a treasury you own a seat in |
| 2 · Identity | Name (unique per network), picture (Upload, or Generate: a drawn face from a seeded illustration set, re-rollable), one-line bio, persona ("How should it think?" with three starting styles per kind, editable) | `agent-name-taken`, `agent-picture-size` |
| 3 · What it watches | Per kind (below): assets, cadences, news sources (toggle each RSS source; add a feed URL), on-chain events, schedule | — |
| 4 · Limits | Each limit with **who enforces it**: Budget (Hedera, set in step 5) · Per trade / per buy (contract + agent) · Per day (agent) · Ask me first above $X (agent) · Assets and venues allowed (contract + agent) · Stop after N losses in a row (agent) · Expiry date (agent) | Limits can't exceed the house's caps (shown) |
| 5 · Budget and fees | "What you are signing" receipt: Spender (the agent's new account), Token and amount, **It can:** (kind-specific), **It can never:** send to anyone but you / the contracts listed / exceed this total; HBAR for fees ("about 5 HBAR covers ~1,000 actions"; test account: funded by us) | Readiness checks (`graph.md`) |
| 6 · Test read | Runs the agent once on live data, **nothing sent**: what it saw (prices with their second, headlines), what it would do, the checks it would pass or fail, and the cost of thinking. Can be run again | `agent-test-read-failed` |
| 7 · Publish | Review modal: account creation, decision topic, picture on Hedera, profile, ERC-8004 (testnet), budget grant; total cost "about $0.20 in HBAR"; autonomy (default Ask me first) → steps tick with HashScan links → lands on the agent's home with a toast "{name} is live" | Compensation and resume in `00-shared-money-flow.md` |

### What each kind watches and does
| Kind | Inputs (step 3) | Actions it can take | Where they run |
|---|---|---|---|
| News trader | Assets (BTC/ETH/HBAR), cadences, news sources, price moves (threshold), Chainlink rounds | Call Up/Down (next or live round), sell back, collect | Our rounds contract |
| Smart DCA | Pair (HBAR with USDC), base amount, schedule (hourly/daily/weekly), sizing rule (more when price is below its 7-day average or volatility is high; bounds 0.5×–2×) | Buy on schedule with a size and a reason; skip with a reason | SaucerSwap (mainnet), our WHBAR/USDC pool (testnet); recurring schedule via Hedera's schedule service |
| Order manager | Pair, side, ladder (e.g. 3 bids 2–6% below), when to move (price drift, volatility, time), cancel conditions | Place, move (cancel + replace), cancel limit orders | Order vault (both), SaucerSwap order book (mainnet) |
| Liquidation guardian | The borrow position, target health (e.g. 1.5), trigger (1.25), top-up source (USDC to repay or WHBAR to add) | Repay on behalf, add collateral on behalf; warn | Our Morpho Blue market |
| Treasury agent | The treasury, target mix (e.g. 60% USDC), drift trigger, max move size, news and prices | Propose a swap or transfer as a Hedera scheduled transaction for owners to sign | Treasury account (threshold key) |

## 2. The decision loop (every kind)
```
trigger (schedule | price move | headline | round boundary | on-chain event | "Check now")
  → gather (prices with their second, headlines, positions, budget left)
  → think (the model, structured verdict: action, size, chance, why ≤ 200 chars, options rejected)
  → gate (code, deterministic: limits, budget, house caps, oracle freshness, loss streak, autonomy)
  → write decision record to the agent's HCS topic (always: act, hold, or blocked)
  → act (if allowed and On its own) | ask (Ask me first) | stop (Watch only)
  → write execution record (transaction ID, status, fill, fee)
  → next day: grade (what happened vs the alternative) → memory
```
The model is called only when the rule needs judgment (a headline, a size, a proposal); cheap triggers that fail a code check never reach the model. The model never sees a key.

| Decision state | Agent home and decision page | Owner sees elsewhere |
|---|---|---|
| Act → done | Row "Called Up · $1.00 · BTC 12:10 · 0.68 chance" with why in two lines; HashScan link | Toast only if on that agent's page; bell row |
| Hold | Row "Held · BTC 12:10 · edge under 2¢ after spread" (folded with other quiet checks: "12 quiet checks · 10:00–11:00") | — |
| Blocked | Row "Blocked · daily limit $5 reached" with the condition's fix | Bell row; push if on |
| Asked | Card on top "Wants to call Up · $1.00 · BTC 12:10 · expires 12:09:00" · Approve · Decline | "Needs you" strip on Home; push "{agent} wants to call Up · $1.00" |
| Approved / Declined / Expired | Row updated in place | The ask card clears on every surface |
| Failed / Unknown | As the shared flow | Bell |

**Decision page** (one per decision; URL is the agent and the HCS sequence number): What it saw (prices with their oracle second, headlines with links) · What it weighed (options and why each was rejected) · Checks (each limit: value vs limit, pass/fail, who enforces) · What it did (transaction, fill, fee) · Thinking cost · Outcome · Next-day grade (A5) · Proof: the two HCS records on HashScan with **Verify** (rebuilds the hash chain in the browser; A4).

**Why it didn't act** is always written: market closed, house limit, its own limit, budget used, out of HBAR, thinking budget spent, paused, Watch only.

## 3. Budget, fees and autonomy
- **Budget** = a Hedera allowance from the owner to the agent's account (USDC, plus WHBAR or HBAR where the kind needs it). Agent home → Budget card: used / total, "enforced by Hedera", Add · Lower · Revoke (each a short modal with the "What you are signing" receipt). Low budget (under 20%) → bell; used up → `agent-budget-used` on its home and as its "why it didn't act".
- **Fees:** the agent's own HBAR float; under 1 HBAR → `agent-no-hbar`; test account owners get it topped up from the test funder once a day.
- **Autonomy:** segmented control Watch only · Ask me first · On its own; moving to On its own needs at least 5 decisions on record and shows the limits once more. Treasury agents are always "Owners sign" (`kind-treasury-autonomy`).

## 4. Memory (tab on the agent's home)
| Section | What it holds | Actions |
|---|---|---|
| What it knows | Facts and preferences the owner taught ("Don't trade ETH during US CPI releases"), each with date and source | Teach (text or voice), Edit, Forget |
| What it saw | The last 50 reads in its own words, each with the gate's ruling and a link to the decision | Open decision; Forget |
| What it learned | Lessons from graded decisions ("Headlines about ETF flows moved BTC less than I expected; lower confidence") | Forget; Disagree (writes a counter-note) |
Memory belongs to the agent and its owner (server-side), not to a device. Each decision record carries a hash of the memory snapshot it used, so the memory that drove a decision can be shown even after edits. "Forget all" asks once and logs a decision record "Memory cleared by owner".

## 5. Leaderboard and seasons (Agents page)
- Tabs by kind (News trader first), network from the app's mode, window: 24 h · 7 days · Season · All time.
- Uniswap Explore table rows (56 px): rank, face + name + kind chip + "House" or owner avatar, the kind's measure (below), a 7-day sparkline, decisions, last active; sticky "Your best agent: #12" bar; podium [2, 1, 3] for the top three.
- Measures: **News trader** season return % net of deposits (equal starting budget on testnet: each season gives every News trader the same test USDC), then calibration (Brier, A7), max drawdown, win rate, decisions. **Smart DCA** average cost vs the period's average price. **Order manager** average fill vs the price when the order was first placed. **Guardian** positions kept safe, liquidations avoided, top-ups used. **Treasury agent** proposals approved and executed vs declined.
- Ranked after a minimum number of decisions (`season-unranked`); ties share a rank. Every number is recomputable from the agent's HCS records and mirror balances; each row links to them.
- **House agents**: one or more per kind on each network, run by us under the same rules, marked "House", so no board is ever empty.
- Season = 7 days from Monday 00:00 UTC; the first starts at launch; results of past seasons stay browsable.

## 6. Pause, resume, check now, talk
- Pause: one click, never moves money, takes effect before the next trigger ("Paused · no new actions · open orders stay"). Resume: one click.
- Check now: runs one loop immediately; the result lands as a decision row.
- Talk: the agent's home has "Ask {name}" (text) and the voice orb scoped to this agent; answers come from the same brain, memory and decisions.

## 7. Copy (A6)
On any agent's home or board row: Copy → the stepper opens with kind, inputs and limits filled (not memory, not picture, not name); network = current mode; "Copied from {name}" shown on the new agent's profile.

## 8. Delete
Agent home → ⋯ → Delete: modal lists, in order, what happens: "Pauses it · cancels its 3 open orders · positions run to their result and pay you · asks your wallet to remove its budget · returns 12.4 HBAR and $3.10 USDC to you · deletes its Hedera account. Its decisions stay on Hedera." Confirm by typing the name. Steps tick; receipt with HashScan links. A deleted agent's page remains as read-only history, marked "Deleted {date}".

## Interruptions
| While | This happens | Owner sees |
|---|---|---|
| An ask is waiting | It expires (round entries closed) | Card edits itself to "Expired · nothing was sent" |
| An ask is open on phone and web | Approved on the phone | Web card turns into "Approved on your phone" |
| Agent acting | Owner pauses | The in-flight action finishes (its record says so); nothing new starts |
| Owner lowers budget below what's in flight | The action fails at Hedera | Decision row "Failed · budget lowered while sending · nothing was spent" |
| Worker restarts mid-decision | — | The decision record was written first; the reconciler finds or doesn't find the transaction and writes the execution record |

## Notifications
| Kind | Default | Web | Push |
|---|---|---|---|
| Agent asks first | on | Needs-you strip + bell | "{agent} wants to {action} · {amount}" → opens the ask |
| Agent blocked by a limit / budget / HBAR | on | Bell | Once per cause per day |
| Agent acted | off | Bell (toast on its page) | off |
| Weekly summary | on | Bell | "This week: {agent} +4.2%, rank #7" |
