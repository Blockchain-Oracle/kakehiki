# Calling a round, selling back, results and collecting

Mechanism: `../../10-build/research/01-market-mechanism.md` §6. Contract shape: `08-prediction-market-architecture.md` §10 (with D4: no deposit; USDC is pulled per trade under a spending limit).

## Round lifecycle (what the round page shows)
| Round state | Header | Chart | Ticket |
|---|---|---|---|
| Next (opens when the previous round starts; closes 10 s before its own start) | "BTC · 5 min · 12:10–12:15 · starts in 2:41" | The live round's chart; a ghost band for this round's window | Up / Down at the chain's next-lane price (52.5¢ ± tie tilt ± skew), "pays 1.90×" at 52.5¢ |
| Live, entries open (once the opening price is final, about 35 s in → end − 60 s; D36, D55) | "Price to beat $51,385.76 · Up needs +$12.40" · "Ends in 3:12" | Window chart: dashed price-to-beat line, green fill above, red below, time-left wash, pulsing head with a rolling price | Up 61¢ · pays 1.64× / Down 44¢ · pays 2.27× (oracle-priced) |
| Live, closing (last 60 s) | Countdown turns urgent; "Entries closed" | Same | Button reads `round-live-closed`; "Go to the 12:10 round" |
| Ended (waiting for the closing price, final 30 s after it is recorded; settled 39–53 s after the boundary in S01; D36) | "Waiting for the 12:15:00 price" | Head stops at the close line | Your position: "Result in about a minute", then each step as it happens (price recorded · final · settled · paid) |
| Settled | Stamp "UP won · $51,402.11 at 12:15:00" with "Proof" | Final line, close marker | Your result card: Won $1.90 (paid) / Lost $1.00 |
| Refunded | Stamp "Refunded · no oracle price at 12:15:00" | Grey | Until refunded: "Round voided · the refund of $1.00 runs after 11:00 · Get my stake back now" (`round-voided-unrefunded`); then "Refunded · $1.00 back in your wallet" (D25, D40, D55) |

The next round's card is always on the page: never an empty lane (C20).

## The ticket (input)
- **Order:** side (Up / Down, the segmented control) → amount → readout → button. Fits one screen on a 390×700 phone (C17).
- **Amount:** a big centred dollar number (36→24 px as it grows), presets as additive chips "+$0.25 · +$1 · +$5" and **Max** (the smallest of: your USDC, the per-trade cap, what the house can still take on that side). On mainnet, a "Pay with" chip switches USDC ⇄ HBAR (A2).
- **Checked as you type** (red line under the field): `below-min`, `over-per-trade`, `house-side-full`, `balance-short`.
- **Readout (fixed shape):** You pay $1.00 · You get $1.64 if Up · Max loss $1.00 · 61% chance. Under it, one quiet line: "Price includes a 3¢ house spread · entries close 12:09:00".
- **Button label ladder** (first that applies; Uniswap's ladder adapted): Get started (nothing connected) → Switch to {network} (wallet on the other network) → Reconnect HashPack → Activate account → Get test HBAR / Add HBAR → Choose Up or Down → Enter an amount → the limit's own words → Not enough USDC → Prices paused (oracle) → Entries closed → **Review**.

## States of one call
| State | Copy | What happens |
|---|---|---|
| review | "You're calling Up on BTC · 12:05–12:10" · rows: Network · Account · Price 61¢ (held 20 s, ring) · Pays 1.64× · You get $1.64 if Up · Max loss $1.00 · Network fee ≈ $0.02 (≈ $0.04 when this entry opens the round; D52) · Spending limit left $19.00 | Price held 20 s; after that `quote-moved` |
| wallet (first time) | Steps: "Allow USDC" (only if not associated) → "Approve spending up to $20" → "Confirm in wallet" | Test account: signed in the browser, steps tick by themselves |
| sending | "Sending to Hedera…" | Next round: filled at once. Live round (opens once the round's opening price is final, ≈ 36 s in, D36): a request; the stake waits in the vault until it is filled at the oracle price 1–3 s after the request landed, if that price is within 2¢ of the held one. Anyone may fill it; the house does at once (D37) |
| done: waiting (live round) | "Placed · filling at the next oracle price" | Usually done within 8 s (the fill is its own transaction) |
| waiting long (live round, 8 s) | "Still waiting for the house · **Fill it myself**" | One more signature fills it with the oracle price the page captured while waiting; or wait: after 20 s anyone can return the stake |
| done: complete | Toast "Called Up · $1.00 · BTC 12:05–12:10"; the position chip appears under the chart ("Your calls") | |
| done: partly filled | "Filled $0.62 at 31¢ · $0.38 back in your wallet · the house pays at most $2.00 on one call" | The price at fill was so far below the held one that the full stake would pass the per-position payout cap; the payout is the cap and the rest comes back in the same transaction (D34) |
| failed: not filled | `not-filled` "Not filled: the price moved past your limit · $1.00 is back in your wallet" | The fill itself returns the stake; only the network fee is spent |
| failed: expired | `request-expired` "Nobody filled it in 20 s · $1.00 is back in your wallet" | `expire` returns the stake in full (anyone can call it; the house does) |
| failed | Provider reason, e.g. "The house hit its limit for Up while you were signing · nothing was charged" | |

## Selling back (live round only)
Position chip → "Sell back · get $0.72 now" (the house buys at fair minus the spread) → review (shows what you give up: "You'd get $1.64 if Up"; "At least $0.70 · if the price falls more than 2¢ first, you keep your position", D53) → wallet → done "Sold back · $0.72 to your wallet". Closes 60 s before the end (`sell-back-closed`).

It is a request like a live entry (D37): the house fills it at the oracle price 1–3 s after it lands, and the same "Still waiting for the house · Fill it myself" step applies after 8 s. It ends one of three ways:
| State | Copy | What happens |
|---|---|---|
| done: sold | "Sold back · $0.72 to your wallet" | The position closes; the proceeds are paid in the fill |
| failed: not sold | `not-sold` | The price at the fill was more than 2¢ under the held one; the position stays open and nothing moves (measured: S01 #8, ETH Up 4.95¢ → 3.46¢ in 5 s) |
| failed: expired | `sell-expired` | Nobody filled it in 20 s; anyone may close the request (the house does); the position stays open |

## Results and collecting
- Winners are paid in the settle transaction when the round has few positions; otherwise the result card shows **Collect $1.90**. Portfolio has **Collect all** (one transaction for several rounds). Agents collect their own automatically.
- Result card: stamp WON / LOST / REFUNDED, the settlement price, its second, and **Proof** (opens the proof sheet: the opening price and its second, the closing price and its second, both from Supra, the Chainlink round beside them, the settle transaction on HashScan, **Verify** rebuilds the proof check in the browser; A4).
- Share: an image card (asset logo, side, price to beat, result, payout, network mark), hidden amounts respected.

## Interruptions
| While | This happens | Person sees |
|---|---|---|
| Reviewing | The held price expires | `quote-moved`, Use new price |
| Reviewing | Entries close (lane switch) | The modal turns into `round-live-closed` with "Go to the 12:10 round" |
| In the wallet app (phone) | They come back after 60 s | "Still waiting for your wallet…", then "No answer · start again" after 2 min |
| Sending | The tab closes or the server restarts | The Activity row is `unknown` until the reconciler finds the transaction; on reopening, the position is there or "Nothing was sent" |
| Any | Network switch | `Switched to {network} · nothing was sent` |
| Reviewing | A critical guardian alert | The alert takes over; the review returns afterwards if the price is still held |
| Same round open in two tabs | Trade in one | The other's position chips and limits update through the stream |

## Notifications
| Kind | Web/phone | Push (if on) |
|---|---|---|
| Your call filled | Toast | — |
| Round result for your position | Toast with the stamp; sound if won (setting) | "BTC 12:10 · Up won · $1.90 paid" (only if no tab is open) |
| Winnings to collect | Bell row + Portfolio badge | "You have $3.80 to collect" (once) |
| An agent's call | Toast with the agent's face, only if you're on that agent's page; otherwise bell | Off by default |

## Outside agents (A3)
`GET /v1/rounds?network=&asset=&cadence=` · `GET /v1/quote?round=&side=&amount=` → `{ side, priceCents, pays, expiresAt, capacityLeft }` · `POST /v1/drafts/enter` → unsigned transaction for the caller's own key; refusals carry the condition ids above.
