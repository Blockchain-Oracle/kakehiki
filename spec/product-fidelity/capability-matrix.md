# Capability matrix (4 Dec 2026)

Key: **W** web desktop · **P** web on a phone (and installed) · **V** voice panel · **N** push notification · **A** outside-agent API/MCP (A3) · **✓** works · **card** voice or API drafts a card or unsigned transaction; a person or the agent's own key confirms · **read** shows it only · **✗** missing although the provider supports it (a symmetry gap) · **n/a** can't, or chosen not to (reason).
Networks: every row works on **Testnet and Mainnet** unless the Networks column says otherwise.

## 1. Rounds and positions
| Action | Networks | W | P | V | N | A | Notes |
|---|---|---|---|---|---|---|---|
| See rounds, prices, chart, house limits | both | ✓ | ✓ | read | — | ✓ | Nothing connected needed |
| Call Up/Down, next round (52.5¢ ± tie tilt ± skew, read from the chain; D38, D50, D55) | both | ✓ | ✓ | card | — | card | Closes 10 s before the round starts |
| Call Up/Down, live round (oracle-priced, filled at the next price) | both | ✓ | ✓ | card | — | card | Opens once the opening price is final (about 35 s in), closes 60 s before end (D36) |
| Pay with HBAR (swapped to USDC) | mainnet | ✓ | ✓ | card | — | card | n/a testnet: no WHBAR/test-USDC pool on SaucerSwap testnet (`hbar-pay-testnet`) |
| Sell back early | both | ✓ | ✓ | card | — | card | Until 60 s before end |
| Collect winnings | both | ✓ | ✓ | card | ✓ (opens it) | card | Usually paid automatically |
| See the proof / Verify | both | ✓ | ✓ | read (says "on screen") | — | ✓ | |
| Share a result | both | ✓ | ✓ | n/a (no image by voice) | — | n/a | |

## 2. Account and money
| Action | Networks | W | P | V | N | A | Notes |
|---|---|---|---|---|---|---|---|
| Connect HashPack / Kabila (native) | both | ✓ | ✓ (deeplink) | n/a (needs the wallet app) | — | n/a | QR or deeplink only (#670) |
| Connect MetaMask / EVM wallet | both | ✓ | ✓ | n/a | — | n/a | |
| Use a test account | testnet | ✓ | ✓ | n/a | — | n/a | n/a mainnet: real money needs your own wallet (`mainnet-needs-wallet`) |
| Get test funds (top-up) | testnet | ✓ | ✓ | card | — | n/a | Once a day per account |
| Allow USDC (association) | both | ✓ | ✓ | n/a | — | card | Step inside the first money flow |
| Activate a new MetaMask account (hollow) | both | ✓ | ✓ | n/a | — | n/a | First signed transaction completes it |
| Receive (QR, account ID) | both | ✓ | ✓ | read | — | ✓ | |
| Send out / withdraw from a test account or agent | both | ✓ | ✓ | card | — | n/a | |
| Take the test account to HashPack (export key) | testnet | ✓ | ✓ | n/a | — | n/a | Testnet keys only |
| Keep my test account's work when I connect a wallet | testnet | ✓ | ✓ | n/a | — | n/a | Agents and history move to the wallet |
| Switch network | both | ✓ | ✓ | ✓ (to testnet only; mainnet needs a click) | — | n/a | Switching to mainnet is consequential |
| Forget me (delete off-chain data) | both | ✓ | ✓ | n/a | — | n/a | On-chain records stay; said plainly |

## 3. Agents (per kind)
Kinds: **NT** News trader · **DCA** Smart DCA · **OM** Order manager · **LG** Liquidation guardian · **TA** Treasury agent.

| Action | NT | DCA | OM | LG | TA | W | P | V | A |
|---|---|---|---|---|---|---|---|---|---|
| Create (name, picture, persona, inputs) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | card (opens the draft) | n/a (a person creates agents) |
| Copy from the board (rules, not memory) | ✓ | ✓ | ✓ | ✓ | n/a (a treasury agent belongs to one treasury) | ✓ | ✓ | card | n/a |
| Set limits | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | card | n/a |
| Grant / change / revoke budget | USDC | USDC | USDC, HBAR | USDC, WHBAR | n/a (moves are signed by owners; the agent only proposes) | ✓ | ✓ | card | n/a |
| Add HBAR for fees | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | card | n/a |
| Test read (nothing sent) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ (asks for one on screen) | n/a |
| Publish (account, topic, profile, ERC-8004 on testnet) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | n/a | n/a |
| Change autonomy | ✓ | ✓ | ✓ | ✓ | n/a (always asks: owners sign every move) | ✓ | ✓ | card | n/a |
| Approve / decline an ask | ✓ | ✓ | ✓ | ✓ | (owners sign the proposal) | ✓ | ✓ | card | n/a |
| Pause / resume | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ (pause only: pausing never moves money) | n/a |
| Run a check now | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | n/a |
| Talk to it | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ (text) | ✓ | ✓ | n/a |
| See decisions, verify each | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | read | ✓ |
| Memory: view, teach, edit, forget | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | teach and read; edit on screen | n/a |
| Undo its work by hand | sell back a position | stop future buys | cancel any order | withdraw added collateral = n/a (it belongs to the borrower's position) | cancel a proposal | ✓ | ✓ | card | n/a |
| Delete (stop, revoke, return funds, delete account) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | n/a (needs the read-back) | n/a |
| Ranked on a board | return net of deposits + calibration | cost vs average price over the period | fill price vs the price when placed | positions saved, liquidations avoided | proposals approved and executed | ✓ | ✓ | read | ✓ |
| Testnet | ✓ | ✓ (our pool) | ✓ (order vault) | ✓ (our Morpho market) | ✓ | | | | |
| Mainnet | ✓ | ✓ (SaucerSwap) | ✓ (order vault + SaucerSwap book) | ✓ (our Morpho market) | ✓ | | | | |
| ERC-8004 registration | testnet | testnet | testnet | testnet | testnet | | | | |

## 4. Borrow, treasury
| Action | Networks | W | P | V | N | A | Notes |
|---|---|---|---|---|---|---|---|
| Open a borrow position (supply HBAR, borrow USDC) | both | ✓ | ✓ | card | — | card | |
| Add collateral · Repay · Borrow more · Withdraw · Close | both | ✓ | ✓ | card | — | card | |
| Protect it (attach a guardian) | both | ✓ | ✓ | card | — | n/a | |
| Risk alert (health under 1.2) | both | toast + bell | toast + bell | spoken if a call is open | ✓ | — | Critical: ignores quiet settings |
| Create a treasury (owners, threshold) | both | ✓ | ✓ | n/a (owner list needs the screen) | — | n/a | |
| Approve a proposal | both | ✓ (native wallet or test account) | ✓ (deeplink to HashPack) | card | ✓ (opens it) | n/a | MetaMask: `treasury-evm-wallet` unless HIP-755 is proven |
| Propose a move by hand | both | ✓ | ✓ | card | — | n/a | |
| Cancel a proposal | both | ✓ (admin key holder) | ✓ | card | — | n/a | HashPack can't sign ScheduleDelete: admin key with a Kabila owner or the app |

## 5. Settings and shell
| Action | W | P | V | Notes |
|---|---|---|---|---|
| Theme light/dark/system | ✓ | ✓ | n/a | |
| Notifications per kind (push on/off) | ✓ | ✓ (installed app on iOS) | n/a | |
| Sounds (win, critical alert) | ✓ | ✓ | n/a | Default on; never on taps |
| Hide amounts | ✓ | ✓ | ✓ ("amounts hidden" spoken instead of numbers) | Also hides them in share images and push |
| Export my data | ✓ | ✓ | n/a | |
| Command palette `/` | ✓ | n/a (no keyboard; the search sheet covers it) | n/a | |

## Symmetry gaps found and closed in this spec
1. **Agents could act where owners couldn't undo** (C30): closed by "Undo its work by hand" per kind; the guardian's added collateral is the borrower's own and stays.
2. **Order manager had no testnet venue** (SaucerSwap book down on testnet): closed by the order vault on both networks (rule 5).
3. **DCA and orders on testnet would fill at prices 45–52× off:** closed by our own WHBAR/USDC pool at the oracle price on testnet.
4. **ERC-8004 only on testnet:** kept; the agent card says "ERC-8004 has no mainnet registry" on mainnet (D9).
5. **Pay with HBAR only on mainnet:** kept, with its reason on testnet; the testnet fix is "Get test USDC".
6. **Treasury approvals from MetaMask:** open until HIP-755 is tested; the condition names HashPack, Kabila or a test account.
7. **Voice could change money without a screen:** every voice write is a card (D10).
8. **Test accounts on mainnet:** n/a by design; the mainnet switch says why and offers Connect.
