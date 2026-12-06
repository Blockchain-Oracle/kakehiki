# What a person can do, and the walks that prove it

People call 5- and 15-minute BTC, ETH and HBAR rounds on Hedera against a capped house priced from Supra's oracle; they make agents of five kinds (News trader, Smart DCA, Order manager, Liquidation guardian, Treasury agent) that each own a Hedera account, write every decision to Hedera before acting, and compete on leaderboards; they borrow on HBAR with a guardian; they run a treasury whose agent proposes and whose owners sign. All of it on the web (desktop and phone), voice in the same app, push when away, on Testnet and Mainnet.

## The feedback that changes the architecture
| What the owner said or experienced | Decision for the whole product |
|---|---|
| "Don't truncate the features" (asks.md:16) | Every agent kind gets the full life: create → budget → decide → log → act → undo → delete → rank |
| "How are we going to get our price that's decentralized?" | Settlement only from verified Supra proofs inside the contract, with Chainlink as a sanity band; no manual outcome ever; refund if no price |
| "Testnet and mainnet too" | Two modes with one switch; every cell names both networks |
| "You already have an account created for you" | Per-browser testnet account created and funded at the first action |
| "Strict… Uniswap interface" | Uniswap's tokens, shell, panel, review modal, step list, tables, stepper |
| Past rule: a disabled control says why | One availability graph; button labels are reasons |
| Past rule: never empty | House agents on every board; next-round card always present; charts open on history |

## Journeys and their acceptance walks
Stages are provisional names; `../10-build/PLAN.md` owns the numbering.

| Person and job | Entry and choices | Interruption, refusal or empty state | Observable result and next step | Stage |
|---|---|---|---|---|
| Visitor calls a round with no wallet | Landing live card → app series page → Up → "Use a test account" → funded → review → Call | Entries close during review → `round-live-closed` → Go to next round | Toast; "Your calls" chip; result stamp with Proof; Verify ✓ | Rounds |
| Visitor sees an agent decide | Agents → top News trader → Decisions → one decision → Verify | Agent held → "why it didn't act" row | Decision page with HCS records on HashScan; Verify ✓ | Agents |
| Trader on mainnet with HashPack | Get started → HashPack (QR) → "Is this you?" → switch to Mainnet (confirm) → Up $1.00 → Allow USDC → Approve $20 → Confirm | Tries $5 → `over-per-trade` "The most per trade is $1.00 on Mainnet" → Use $1.00 | Paid to wallet after settle; Activity row with HashScan | Mainnet |
| MetaMask newcomer, no Hedera account | Connect MetaMask on Testnet → test funds sent to the EVM address (hollow) → first trade activates it | `account-not-active` → Activate step inside review | Account complete; trade placed | Rounds |
| Pay with HBAR on mainnet | Ticket → Pay with HBAR → review shows swap + call | Swap ok, call refused (house side full) → compensation message | USDC stays in wallet; Try again | Mainnet |
| Builder makes a News trader | Agents → Create → kind → identity (upload picture) → inputs → limits → budget receipt → test read → publish | Name taken; test read can't reach a feed → Try again | Agent home live; picture on HashScan via profile; first decision within one round | Agents |
| Builder approves an ask | Push "Kumo wants to call Up" → tap → ask card → Approve → wallet | Ask expires before tap → "Expired · nothing was sent" | Call placed by the agent; decision and execution records | Agents |
| Builder teaches memory | Agent → Memory → Teach "Avoid ETH at US CPI" → next decision cites it | Forget it → decision after no longer cites it | Memory item with date; decision's `mem_h` changes | Agents |
| Builder deletes an agent | ⋯ → Delete → read-back → type name → wallet removes budget | Skips revoking → account deleted anyway | Receipt: funds returned, account deleted, history read-only | Agents |
| Saver runs Smart DCA | Create → Smart DCA → $5 daily → budget $150 → publish | Price spikes → "Skipped" with reason | Buys with sizes and reasons; leaderboard measure vs average price | DCA and orders |
| Order manager moves an order | Create → Order manager → ladder → publish → price drifts | Order fills during a move → "Filled before the move" | Orders tab shows moved/cancelled/filled; owner cancels one by hand | DCA and orders |
| Borrower protects a position | Borrow → Open (HBAR in, USDC out) → Protect it → guardian with budget | HBAR falls; health 1.24 → guardian repays; budget short → partial + `guardian-topup-short` | Health back to target; push; Activity rows | Borrow and guardian |
| Treasurer runs a treasury | Treasury → Create (3 owners, 2 of 3) → fund → attach Treasury agent → agent proposes | Co-owner on MetaMask → `treasury-evm-wallet`; proposal expires | Executed with HashScan links for schedule and inner transaction | Treasury |
| Anyone talks to it | Voice orb → "How's my guardian?" → spoken answer matching the screen → "Repay three dollars" → card → Confirm | Mic blocked → `voice-mic-blocked`; silence → offer to hang up | Card becomes the result; transcript kept | Voice |
| Outside developer drafts a trade | Docs → API key (Testnet) → `rounds.quote` → `rounds.draft_enter` → signs with own key | Over the cap → `over-per-trade` in the JSON | Position visible on the series page under its account | API and push |
| Anyone switches network | Account panel → Settings → Testnet off → confirm Mainnet | Has an open ticket → "Switched to Mainnet · nothing was sent" | Badge gone; boards and agents are Mainnet's | Rounds |
| Returning user | Opens app after 3 days | — | "While you were away" once; Collect all | Portfolio |
| Forget me | Settings → Data → Forget me | Has a live agent → delete it first | Data deleted; on-chain records listed as staying | Portfolio |

Every walk runs at 390 px and 1440 px, light and dark, on Testnet; the money walks again on Mainnet; one walk keyboard-only.

## Connection walks (evidence before calling a connect flow working)
| Provider | Required evidence |
|---|---|
| HashPack | Connect by QR (desktop) and deeplink (phone); native `hedera_signAndExecuteTransaction` signs an allowance and a ScheduleSign; reconnect after refresh; account switch inside HashPack followed by the app |
| Kabila | Same, plus ScheduleDelete with the cancel key |
| MetaMask | Chains 295/296; ERC-20 approve and a contract call; hollow account activation; wrong-network refusal and switch |
| Test account | Created, funded, signs every action in the browser; export key imports into HashPack; Keep my work moves an agent |
| Supra | Price stream within 1.5 s of the oracle second; boundary proof archived each boundary; settle accepted; a stale oracle pauses quoting |
| Chainlink | Sanity band rejects a proof outside it (tested on testnet with a contrived band) |
| SaucerSwap | DCA swap on mainnet with min-out; order book place/cancel on mainnet |
| Morpho Blue (ours) | Supply, borrow, `supplyCollateral` and `repay` on behalf by the guardian, liquidation by a third account, on both networks |
| HCS | Decision and execution records per decision; profile and picture readable on HashScan; Verify matches |
| ERC-8004 | Agent registered on testnet; id shown; mainnet line shown |
| OpenAI voice | A call answers within 2 s of speech end; a write becomes a card; numbers match the screen |
| Web push | Installed on iPhone and Android; each kind opens its thing |
