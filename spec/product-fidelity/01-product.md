# The product: identity, promise, people, objects, actions and binding rules

## 1. Identity and promise
**It is a web app, on desktop and phone, for calling short crypto price rounds and running AI agents that do DeFi jobs on Hedera.** The voice panel is a second way into the same app. Web push reaches people when they are away. Hedera itself (HashScan, the decision topics) is the public record anyone can check.

**Promise (traders):** "Call BTC, ETH or HBAR up or down for the next 5 or 15 minutes, with the price proven on Hedera."
**Promise (agent builders):** "Make an agent with its own face and Hedera account, give it a budget, and watch every decision it makes, logged on Hedera before it acts."

**Scored on** (no weights published):
| Who | Criteria (their words) | Where the product answers |
|---|---|---|
| Hedera, "🧠 Smartest DeFi Agent" (primary) | "We're judging how smart and useful your agent is, not how much it makes"; qualification "An AI agent that decides on and executes at least one DeFi action on Hedera testnet or mainnet"; extra points: "Reacts to live data such as oracle prices, news or onchain events", "Guardrails like spending limits or human approval for large moves", "Useful decision audit trail on HCS", "Multiple agents coordinating or competing", "On-chain agent identity using ERC-8004 or HCS-14" (`../00-hackathon/what-judges-want.md` L56–74) | Five agent kinds; decision page; HCS topic per agent; budget, limits and Ask me first; leaderboard; HCS-14/HCS-11 + ERC-8004 on testnet |
| Hedera's judge (workshop) | "novelty… something which is wow okay this can only be done because of AI and and agentic reasoning"; "testnet is the minimum… mainnet… will be a good signal" (`what-judges-want.md` L95–98, L93) | News trader reasoning over headlines and prices with calibration; mainnet live |
| ETHGlobal finalists | "Technicality", "Originality", "Practicality", "Usability (UI/UX/DX)", "WOW Factor" (`../00-hackathon/tracks-and-criteria.md` L107–111) | Real integrations on both networks; Uniswap-grade interface; voice |

## 2. People and journeys
| Person | Wants | First launch → first value → why they come back |
|---|---|---|
| **Judge or first-time visitor**, no Hedera wallet | Understand it in a minute; see an agent decide and act | Landing → "Open app" → Markets live with nothing connected → leaderboard → one agent's decision page with its HashScan proof → presses Up → "Use a test account" → funded → trade placed → creates an agent from the test account. Returns to see the agent's decisions and the round results |
| **Trader with HashPack**, mainnet | Quick small calls with real money and a proof | Connect HashPack (WalletConnect) → switch to Mainnet → Up $1.00 → allow USDC once → result paid to wallet. Returns for the next round, then makes a News trader |
| **Agent builder** | An agent that wins on the board | Agents → Create → News trader → picture, persona, inputs → limits → budget → test read → publish → decisions arrive. Returns daily for results, memory lessons, rank |
| **HBAR holder who borrows** | Borrow USDC on HBAR without being liquidated while asleep | Borrow → supply HBAR, borrow USDC → "Protect it" → Liquidation guardian with a top-up budget → alert and top-up when HBAR drops. Returns on alerts |
| **Team treasurer** (2–3 owners) | Move treasury funds safely with a proposer that thinks | Treasury → create (owners, threshold) → fund → Treasury agent proposes "swap 20% HBAR to USDC" → co-owners get a push → approve in HashPack → executed. Returns on each proposal |
| **DCA saver** | Buy HBAR steadily, more on dips | Agents → Create → Smart DCA ($5 a day, sizing on volatility) → budget → buys appear daily with the reason for each size. Returns weekly |
| **Outside agent developer** (A3) | Let their own agent trade our rounds | Docs → API/MCP → read quotes → draft a trade → their key signs. Returns as their agent competes |

## 3. Objects (every noun, every awkward instance)
| Object | Instances, including the awkward ones | Identity it must show |
|---|---|---|
| Network | Testnet, Mainnet | Word, plus the testnet mark (dashed green tile with a wrench) on testnet only |
| Asset (market) | BTC, ETH, HBAR | Real logo, ticker, live price, sparkline |
| Token (money) | USDC (Circle `0.0.456858` mainnet, `0.0.429274` testnet), HBAR, WHBAR; testnet tokens with instructions in their names (`0.0.11692495`, `0.0.11692678`) are never shown or used | Real logo, ticker, amount, dollar value; tokens chosen only by id from an allow-list |
| Series | asset × {5 min, 15 min} = 6 | Asset logo + cadence chip |
| Round | Next (open for entries, no price yet) · Live (entries open) · Closing (last 60 s, entries closed) · Ended (waiting for the closing price) · Settled Up / Settled Down · Voided (no price, all refunded) · Round with no positions (still shows its result from the archived proof) | "BTC · 5 min · 12:05–12:10", price to beat, result stamp |
| Position | Requested (live-round fill pending) · Open (next round) · Live · Won (paid) · Won (to collect) · Lost · Refunded (void) · Not filled (price moved past the limit; nothing charged) | Side chip, amount, payout, round, who placed it (you, or an agent's face) |
| Account (who acts) | Nobody yet · Test account (testnet, key in this browser) · HashPack/Kabila (native) · MetaMask (EVM; may be a new "hollow" account until its first transaction) · Wrong network · Signed out on refresh | Avatar (wallet's, or generated), `0.0.x` ID in full, EVM alias shortened, wallet logo badge |
| Agent | Draft · Publishing · Watch only · Ask me first · On its own · Paused · Stopped by a limit (budget used, daily limit, out of HBAR, thinking budget spent) · Deleted (history stays) · House agent · Someone else's agent (read-only) · Copied agent | Its picture (on Hedera), name, kind chip, owner, UAID, `0.0.x` account, decision topic |
| Decision | Act · Hold (chose not to act, with why) · Blocked (a check refused it) · Asked (waiting for the owner) · Approved · Declined · Expired; its execution: Sent · Done · Failed · Unknown → Reconciled | Agent face, kind of action, time, HCS sequence number |
| Memory item | Knows (taught by the owner) · Saw (a read it made) · Learned (from a graded decision) | Source (owner, feed, grade), date |
| Budget | None · Active · Low (under 20% left) · Used up · Revoked | Token logo, amount left of total, "enforced by Hedera" |
| Limits | Per trade · Per day · Assets and cadences · Ask-first threshold · Expiry | Each says who enforces it: Hedera, the contract, or the agent |
| DCA plan | Next buy · Bought · Skipped (with why) · Failed | Pair logos, size, the reason for the size |
| Order | Resting · Moved · Part filled · Filled · Cancel pending · Cancelled · Expired; venue Order vault (both networks) or SaucerSwap order book (mainnet) | Pair logos, side, price, size, venue logo, placed-by face |
| Borrow position | None · Healthy · Watch (health under 1.5) · At risk (under 1.2) · Liquidatable (under 1.0) · Part liquidated · Closed | HBAR and USDC logos, health number, liquidation price |
| Treasury | Active, with owners and a threshold ("2 of 3") | Name, generated mark, `0.0.x`, owners' avatars |
| Proposal | Waiting (n of m signed) · Executed · Failed · Expired · Cancelled | Treasury mark, the move in one sentence, signatures |
| Season | Current, past | Dates, network |
| House vault | Open · Side full · At open-risk limit · Paused (oracle stale, oracle disagreement, drawdown) | NAV, caps, exposure, "House" mark |
| Voice call | Idle · Connecting · Listening · Thinking · Speaking · Card on screen · Ended · Error | Agent face if talking to one agent, otherwise the app mark |
| Notification | Result · Risk · Ask (waiting on you) · Arrived | The thing's own mark |

## 4. Actions per object
| Object | Actions a person expects |
|---|---|
| Round | View · Call Up or Down · Set amount (presets, Max) · Watch the chart · See the proof · Share the result |
| Position | View · Sell back early (live round, until 60 s before end) · Collect · See the proof · Share |
| Account | Connect · Use a test account · Switch wallet · Switch network · Get test funds (testnet) · Receive (QR) · Send/withdraw out · Activate (hollow) · Allow USDC (associate) · Take the test account to HashPack (export key) · Keep my test account's work when I connect a wallet · Disconnect · Forget me (delete off-chain data) |
| Agent | Create (5 kinds) · Copy from the board · Name, picture, persona · Choose inputs (feeds, news sources, on-chain events) · Set limits · Grant, raise, lower, revoke budget · Add HBAR for fees · Test read · Publish · Change autonomy · Approve or decline an ask · Pause / resume · Run a check now · Talk to it (chat, voice) · Edit rules · Delete (stops, revokes, returns funds, deletes the account) · Share |
| Decision | View · Verify on Hedera · See the grade · Approve / decline (if asked) |
| Memory | View · Teach a fact · Edit · Forget · Forget all |
| Order | View · Cancel (any order an agent placed, by hand) · See fills |
| Borrow position | Open (supply HBAR, borrow USDC) · Add collateral · Repay · Borrow more · Withdraw collateral · Close · Protect it (attach a guardian) |
| Treasury | Create · Fund (receive) · Add or remove owner (a proposal) · Change threshold (a proposal) · Attach a Treasury agent · Propose a move by hand |
| Proposal | View the move in words · Approve (sign) · Cancel (admin key) · See execution |
| Leaderboard | Switch network, kind, window · Open an agent · Copy · See your rank |
| Voice | Start · Mute · End · Turn a spoken ask into a card · Confirm the card on screen |
| Settings | Theme · Network · Notifications per kind · Sounds · Hide amounts · Voice (voice, start muted) · Export my data · Forget me |

## 5. Glossary (one name per concept, enforced in copy)
| Use | Never | Meaning |
|---|---|---|
| Round | market, window, epoch, question | One asset's Up/Down call over 5 or 15 minutes |
| Price to beat | strike, open, K | The oracle price at the round's first second |
| Up / Down | Yes/No, long/short, higher/lower | The two sides (D1) |
| Pays 1.90× | odds, multiplier alone | Payout per $1 if right, always beside the price in cents |
| You pay · You get if right · Max loss | stake, cost, premium | The ticket readout |
| Collect | claim, redeem | Take winnings not paid automatically |
| Refunded | void, cancelled round | A round with no valid price |
| Test account | seat, demo wallet, guest, burner | The per-browser testnet account we create |
| Testnet · Mainnet | live, demo, real, practice, sandbox | The two networks (`modes.md`) |
| Agent | bot, strategy, AI | A user-created actor with its own Hedera account |
| Budget | allowance (except in the "what you are signing" receipt), envelope | The on-chain spending cap an owner grants |
| Limits | rules, guardrails (in UI) | Per trade, per day, assets, ask-first threshold |
| Watch only · Ask me first · On its own | practice, paper, auto, manual | Autonomy (D8) |
| Decision | log entry, run, event | One record of what an agent chose |
| Proposal | schedule, scheduled transaction | A treasury move waiting for owners |
| Health | health factor, LTV (except in details) | A borrow position's distance from liquidation |
| House | AMM, LP, vault (except in the vault's page title) | The counterparty to every round |
| Allow USDC | associate | Hedera's one-time token association |

## 6. Binding rules
1. **Every row names who did it and where.** You, your test account, an agent (with its face) or the house; the network; the venue (Rounds, SaucerSwap, Morpho market, Order vault, Treasury) with its logo. (C8, C22, C28)
2. **Every "can't" says why in one line and links to the exact fix,** in the same words on every surface, from the graph. A main button's label is the reason (Uniswap's ladder); a button is never grey without words. (C19, C29)
3. **Every object has one home:** round, position (inside its round and in Portfolio), agent, decision, order (inside its agent), borrow position, treasury, proposal, account. Every mention of one links to it. (C28)
4. **The main jobs are two steps from Home:** calling a round (Markets → Up → Review), creating an agent (Agents → Create), approving a proposal (Needs you → Approve). (C17)
5. **Symmetry.** Every agent kind works on both networks; every asset has both cadences; anything an agent does, its owner can see, stop and undo by hand (cancel an order, revoke a budget, delete the agent). A gap names its reason. (C1, C4)
6. **Connect follows Hedera's account model.** Wallets prove ownership (WalletConnect for HashPack and Kabila, EVM for MetaMask); nobody types an account ID to prove it is theirs; the test account is created, never typed; the app shows `0.0.x` and the EVM alias. (C11, C29)
7. **One name per concept,** from the glossary above.
8. **One job per screen, one primary action;** details behind a disclosure; one line of text per card or dialog. (C18)
9. **The container follows the task** (below).
10. **Every control has a verified outcome.** Every HashScan link opens the right page on the right network, every Verify rebuilds and compares, every Copy copies. (C25)
11. **A read-back before anything that moves money or authority,** naming the account, network, amount, price, payout, fee, budget left and any side effect; speech never sends. (C10, C30)
12. **Decided, then logged, then acted.** An agent writes its decision to its Hedera topic before acting, including holds and blocked ones; the execution record follows with the transaction ID. (C6, C28)
13. **You always know the network.** Testnet carries its mark on every screen, toast, push, voice answer and record; mainnet shows the word in the account panel. (C4, C23)
14. **Amounts in dollars, two decimals; token amounts with their dollar value beside them; round prices in cents with "pays N×".** Every agent states why it did not act. (C5, C2)
15. **Nothing empty or pretend.** Charts open on 1-minute history; countdowns come from one clock; boards have real house agents; there is no paper money anywhere. Views update live after any change (one event stream per tab). (C20, C21, C23)

### The container rule
- **Page:** a place someone comes back to: Markets, a series (asset + cadence), Agents (leaderboard), an agent's home, a decision, Borrow, a treasury, a proposal, Portfolio, Activity. Each has a URL and tabs with counts.
- **Side sheet:** none on desktop pages except the voice panel (it stays open beside any page). Row details open their page.
- **Account panel** (Uniswap's 368 px dropdown under the nav, a bottom sheet on phones): connect, account summary, Portfolio preview, Settings, network switch. It holds short sub-pages that slide inside it, never a long flow.
- **Modal** (centred 420 px, bottom sheet on phones): short tasks with one outcome: review and send a trade, allow USDC, grant or change a budget, approve a proposal, test-account creation, delete confirmations. Steps stay inside it; errors stay beside the step that failed; it never closes between steps; closing before the end saves nothing.
- **Stepper page** (Uniswap's create-position layout): creating an agent, opening a borrow position, creating a treasury. Draft saved in the browser.
- **Popover or menu:** network, sort, window, filter, share.
- **Command palette** (`/`): jump to any series, agent, decision or setting; ask the agent by text. An extra way in, never the only one.
- **Toast** (Uniswap's 348 px, top right): a result that just happened, linking to its page and HashScan. Never an error that belongs to a field.
- **Never:** a multi-step flow in a toast or menu; a place someone lives in inside a modal.
