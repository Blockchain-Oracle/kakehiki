# S02 · Markets: a live call, Sell back, and the payout at settlement — 6 Dec 2026, 16:15–16:21 UTC

Walked on https://kakehiki.xyz/markets/btc/5m (Hedera Testnet) with test account `0.0.11764694`, BTC 5-minute round
16:15–16:20 UTC (17:15–17:20 on the page, GMT+1). RoundBook `0.0.11753465`. Fillers: the House agent `0.0.11736076`
and the archiver `0.0.11736080` (both fill permissionlessly; the slower one gets `NotPending()`).

| UTC | What happened | Evidence |
|---|---|---|
| 16:15:50 | The live round had no opening price on chain: the ticket said so and offered **Open live entries**; about 36 s later live calls opened (Up 29¢, Down 82¢) | page states |
| 16:16:14 | Review for $0.30 Down asked for a spending limit first (this account had none for the vault): limit set to 20 USDC | `0.0.11764694-1796573767-055870560` (CRYPTOAPPROVEALLOWANCE) |
| 16:16:15 | **Defect:** the dry run straight after it was refused with no reason ("The market refused it (unknown) · nothing was sent"): the mirror node it runs on hadn't seen the new limit yet | page; fixed in `561c02d` (below) |
| 16:16:58 | **Defect, same cause:** Try again asked for the limit a second time and sent a second approval | `0.0.11764694-1796573809-807996649` |
| 16:17:00 | `requestEnter` Down $0.30 on the live round | `0x9b22e7da85e77e6f84257eee61740d4a6e691286515d39a6d10c2fa3e74dfd83` |
| 16:17:08 | 8 s with no fill: the review showed **Fill it myself · ≈ 1.35 HBAR fee** from the proof the page kept, with "Back in full in 3 s if nobody fills it" | page |
| 16:17:13 | The archiver filled it (`fill`) at 95¢, before the click reached the chain; the House's fill in the same second got `NotPending()`. "Called Down · Filled at 95¢ · you get $0.32 if Down" | `0x3c4a0ef359f68fa24c0cc808ac5739e0358c9913191be898ac24e29da92bd7f9`, `0xda01ed3f…` (NotPending) |
| 16:17:52 | Second `requestEnter` Down $0.30 (one step: the limit already covered it); the House filled it 6 s later | `0xb5825e80db4cbdd4bea037581c3d87f8ccd19f3e71bf3c5e6b53211720ffb8b5`, `0x295ba53f8fff1c37ff0b3b9303f442f708264e505795b60d6bbfff0c375f09c0` |
| 16:18:15 | **Sell back** of the second call: `requestSellBack` | `0x7a3863d32fad7012e38dc066cf098755a4e5b1664b523e2cb0bd00435c8e7db6` |
| 16:18:22 | The House bought it (`fillSellBack`) at 86¢: "Sold back · $0.27 to your wallet"; the row reads Sold | `0xf69699a3fd29bd880a6699f07fd94522014a617071ebc5abae2a455dad0fb01a` |
| 16:20:00 | Round closed at $46,637.31 against $46,699.67: Down won; the page said "Closing price recorded · final in 6 s" | page |
| 16:20:40 | The House's `payRound` paid the winner: "Down won · $0.32 paid to your wallet"; the row reads Won with Proof and Share. **Collect** wasn't needed: the payout came with settlement (Collect is the button for a round nobody paid) | `0xef02aef18ef0549c7dd169f6c8d9f42a5c3807ea1b7118cb0c070b169167bde8` |
| 16:21 | Proof sheet → **Verify**: "Matches Hedera" on 8 checks (both prices in Supra's signed proof, archived on HCS `0.0.11736082` #663 and #669, recorded on chain; settled with these prices; result follows) | page |

Balance after: 2.986468 USDC (3.00 − 0.30 − 0.30 + 0.27 + 0.32, less rounding), 4.21 HBAR.

Screenshot: `S02-markets-live-call-sell-back-paid-20261206T1621.jpg` (Your calls: Won $0.32 paid; Sold $0.27).

**Still not walked:** Fill it myself landing its own transaction (the archiver beat the click), Collect on an unpaid
round, Get my stake back on a void round.

**Fix (`561c02d`, not deployed yet):** after the spending-limit step the review waits until the mirror node shows the
new limit (`readSpendingLimit` ≥ the stake, polled up to about 14 s) and writes it into the ticket's limit query, so the
dry run sees it and Try again doesn't ask again.
