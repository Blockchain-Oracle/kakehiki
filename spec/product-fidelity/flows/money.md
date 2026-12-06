# Getting in: connect, the test account, test funds, allowing USDC, paying with HBAR, moving money out, leaving

## 1. Connect (the account panel)
Uniswap's pattern: "Get started" (pink, top right) opens the 368 px account panel under the nav (a bottom sheet on phones), never a centred modal.

| Step | What it shows |
|---|---|
| Panel | Title "Connect"; grouped list card (radius 16): **HashPack**, **Kabila** (native Hedera, "QR or app"), **MetaMask**, other detected EVM wallets ("Detected"), last used marked "Recent"; on Testnet, a divider "or" then **Use a test account · no wallet needed** (pink secondary button); legal line "By connecting you agree to the Terms and Privacy" |
| HashPack / Kabila | WalletConnect QR (desktop) or deeplink (phone) inside the panel; "Open HashPack and scan"; the direct-extension button is not offered for native Hedera (#670) |
| Pending | The row's own spinner; for WalletConnect a 48 px wallet icon with a pulsing ring, "Approve in HashPack" |
| Connected | "Is this you?" row: avatar, `0.0.1234567`, EVM alias `0x12ab…9f3c`, wallet badge, network it reports; if it differs from the app's network: "Your wallet is on Mainnet · Switch the app to Mainnet?" (one line, one button) |
| Error | "Connection didn't finish · try again, following the steps in your wallet" · Try again · Close (inside the panel) |
| Return visit | Session restored silently (`session-restoring` shows "Reconnecting…" in the wallet button, never an error) |

## 2. The test account (testnet only, D6)
Triggered by "Use a test account" in the panel, or by any first action with nothing connected on Testnet (the ticket's "Get started" offers it first on Testnet).

| State | Copy | What happens |
|---|---|---|
| Offer | Modal: "Your own test account · Hedera Testnet · 50 test USDC and 20 HBAR · free" · Create · Connect a wallet instead | — |
| Creating | Steps: "Making your key in this browser" → "Creating your Hedera account" → "Adding test HBAR and USDC" (each ticks; HashScan link per step) | Browser generates an ECDSA key (kept in IndexedDB); server creates the account with that public key and `maxAutoAssociations = -1`, funds it from the test funder, rate-limited per browser and IP; a `?judge=` code lifts the IP limit only (never a shared account) |
| Done | "You're funded" card (8 s): account `0.0.x`, balances with logos, "Call your first round" | The action that triggered it continues where it was |
| Test funds limited | `test-funds-wait`, `test-funds-out` | — |
| Returning | Same browser: the same account. New browser: a new one (`test-account-limit` explains) | Key never leaves the browser except by Export |
| Export | Account panel → "Take it to HashPack": shows the testnet key once behind "Show key", with copy; "Testnet only · anyone with this key controls the account" | — |
| Keep my work | When a wallet connects on Testnet while a test account exists: "Move your test account's agents and funds to {wallet}?" · Move · Keep separate | Agents' owner is changed (owner key in each agent's threshold key rotated to the wallet's key, signed by the test key), funds swept, history re-labelled "moved from test account" |

## 3. Get test funds (testnet)
Account panel → balance → "Get test funds" (once a day per account): HBAR and test USDC, each with its transaction. Also offered as the fix for `no-hbar-fees` and `balance-short` on Testnet.

## 4. Allow USDC and the spending limit (both networks)
- **Allow USDC** (association) appears only when the account can't hold USDC: one step inside the first flow that needs it; cost line "one-time, about $0.05".
- **Spending limit** for the Kakehiki vault (the contract that holds USDC and is its spender, D33, D55): asked on the first trade, default "$20" with chips $5 · $20 · $100 · custom; shown in Account panel → "Spending limits" (the Kakehiki vault, each agent's budget) with Change and Revoke. MetaMask: ERC-20 `approve`; HashPack/Kabila: `AccountAllowanceApproveTransaction`.

## 5. Pay with HBAR (mainnet, A2)
Ticket "Pay with" → HBAR: the readout adds "21.4 HBAR → $1.02 USDC · SaucerSwap · 0.3% fee"; review shows both steps (Swap, then Call); compensation in `00-shared-money-flow.md`. On Testnet: `hbar-pay-testnet`.

## 6. Receive and send out
- **Receive:** account panel → Receive: QR of the account ID and EVM alias, copy buttons, network warning line "Send only on Hedera {network}".
- **Send out** (test account, an agent's account): token picker (HBAR, USDC, WHBAR), amount with Max (net of fees), destination `0.0.x` or EVM address (checked as you type: exists, is associated for that token, not this account), review, done with HashScan link.

## 7. Disconnect, forget me
- **Disconnect:** account panel → power icon → Switch wallet · Disconnect. The network setting stays (`modes.md`).
- **Forget me:** Settings → Data → "Forget me": lists what is deleted (agent memories, settings, push subscriptions, voice transcripts, drafts) and what stays because it is on Hedera (transactions, decision records, profiles); active agents must be deleted first (`agents.md`). Confirm by typing the account ID. Receipt: "Deleted · on-chain records stay on Hedera".
- **Export my data:** a JSON file of activity, decisions, memory and settings.

## Interruptions
| While | This happens | Person sees |
|---|---|---|
| Scanning the QR | Leaves for the phone, comes back | The panel still shows the QR with "Waiting for HashPack…" until 2 min, then "No answer · show a new code" |
| Creating the test account | Tab closes after step 2 | Next visit resumes at step 3 (same key, same account) |
| Connected | Wallet switches account in the extension | The app follows: "Switched to 0.0.x" toast; drafts cancelled |
| Connected | Wallet changes network | `wallet-wrong-network` appears only at the next action, as Uniswap does |
