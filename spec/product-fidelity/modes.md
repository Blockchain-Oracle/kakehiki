# Modes: Testnet and Mainnet

The product has two worlds because every integration has both (Hedera, Supra, Chainlink, SaucerSwap, our contracts) and the owner asked for both (asks.md:16). They are modes, not objects: a person is in one at a time, and everything on screen belongs to it. An agent, a treasury, a borrow position and a round each live on one network.

| | **Mainnet** | **Testnet** |
|---|---|---|
| Purpose | Real money, small and capped | Trying everything with real test tokens, bigger limits, judges and first-timers |
| What's at risk | Real USDC and HBAR; house limits $1.00 per trade, $2 per side per round, $5 open (D16) | Nothing of value; same contracts, same oracle, same agents |
| Word in the product | "Mainnet" | "Testnet" |
| Provider names (only in connect flows and receipts) | Hedera Mainnet, chain 295 | Hedera Testnet, chain 296 |
| How it's detected | The app's setting (saved per browser); a connected wallet reports its network (WalletConnect `hedera:mainnet` / chain 295) and is asked to match at action time | Same (`hedera:testnet` / 296) |
| Real side effects possible? | Yes | Real testnet transactions; never a mainnet one. The server signs with testnet keys only for testnet requests; the two networks have separate operator keys, databases rows tagged by network, and separate worker queues |
| Test account | Not available: "Mainnet uses real money · connect your own wallet" | Available, one per browser |
| The switch: where | Account panel → Settings → "Testnet" toggle (Uniswap's testnet-mode row); the network menu on the nav badge; command palette; voice ("switch to testnet") | Same |
| The switch: who | Anyone; switching **to Mainnet** is consequential: a modal "Switch to Mainnet? Trades and agents use real money" · Switch · Stay. Voice can only switch to Testnet and asks for a click for Mainnet | Switching to Testnet: a one-line toast "On Testnet · nothing real is at risk" |
| How each surface shows it | Account panel row "Network: Mainnet"; review modals' "Network" row; HashScan links to mainnet | Nav badge: 24 px tile, dashed border, wrench icon, tooltip "You're on Testnet"; a 44 px banner at the top of the account panel "You're on Testnet"; review rows "Network: Testnet"; toasts and push titles start "Testnet ·"; the voice agent says "on testnet" in any answer with a number; HCS records carry `"net":"testnet"` |
| What switching cancels | Unsent drafts (an open ticket, an unfinished agent step): "Switched to {network} · nothing was sent". Anything in flight finishes on its own network and reports there; its toast is tagged with that network, and tapping it offers to switch back | |

## The colour rule
Uniswap marks testnet with a green tint and a dashed green border (`../10-build/research/06-uniswap-interface-fidelity.md` §3.5). Green also means Up and gains. So the testnet signal is **the dashed border plus the wrench plus the word**, never colour alone, and no other element in the app uses a dashed border. Up/Down use solid fills only.

## Rules that follow
- Leaderboards, seasons, agents, Portfolio and Activity are per network; each page title area shows which.
- An agent's network is fixed at creation; "Copy to Mainnet" creates a new agent with the same rules (new account, topic and budget).
- Disconnecting a wallet keeps the network setting (unlike Uniswap, which resets testnet mode on disconnect), because a visitor's test account lives on testnet.
- A mainnet page reached by link while the app is on Testnet opens with one line on top: "This is a Mainnet page · Switch to Mainnet" (not a silent switch).
- Push notifications from the other network still arrive, tagged; tapping one opens the page with the switch line.
