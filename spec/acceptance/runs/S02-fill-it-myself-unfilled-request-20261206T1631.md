# S02 · Markets: Fill it myself, and a live call nobody filled — 6 Dec 2026, 16:30–16:46 UTC

Walked on https://kakehiki.xyz/markets/btc/5m?side=down&round=live (Hedera Testnet) with test account `0.0.11764694`,
BTC 5-minute round 16:30–16:35 UTC (17:30–17:35 on the page, GMT+1). RoundBook `0.0.11753465` (v4).

| UTC | What happened | Evidence |
|---|---|---|
| 16:30:5x | Live calls open (Up 63¢, Down 50¢); review for a $0.50 Down call: price 50¢, pays 2.01×, fee ≈ 0.43 HBAR, "Fills at the oracle's next price, up to 52¢" | page |
| 16:30:58 | `requestEnter` Down $0.50 (request 3); "Back in full in 14 s if nobody fills it" | `0xe97e65b6ae216ad0fcf6146d0dab717282c4cb219b3f93b488f02444c901717f` |
| 16:31:08 | **Fill it myself · ≈ 1.35 HBAR fee** appeared and was pressed | page |
| 16:31:1x | **Defect:** "Your fill didn't go through · the House or the archiver may still fill it": the page's dry run of `fill` was refused, so nothing was sent | `S02-fill-it-myself-refused-20261206T1631.jpg` |
| 16:31:26 | Nobody filled it: the House returned the stake in full (`expire`), the archiver's `expire` a second later got `NotPending()` | `0xd7acae512eb55a33d01e330f8d3071ff4b570abcf5c063dd715900cbc3b431da`, `0x27eea68e497089db8e959bd72415c0cf35c1bbc3aa6fa777e4da2baa164aab22` |

## Why

RoundBook takes a fill only from a Supra observation stamped in [createdAt + 1 s, createdAt + 3 s)
(`RoundBook.sol` `_observe`). Request 3 was stamped `createdAt = 1796574656`, while its transaction reached
consensus at `1796574658.32`: on Hedera, `block.timestamp` is the start of the transaction's record-file block
(block 44011434), up to 2 s before its own time. Two separate faults followed from that second:

1. **The House and the archiver never tried to fill.** The indexer read `requests(3)` over the JSON-RPC relay as soon
   as it saw the event; the relay's "latest" was still the block before (where the request is empty), so it stored
   `created_s = 0` (the `requests` row). With a window at second 1–3 after 1970, neither keeper found a proof, and
   both expired the request once the contract allowed it. The proof existed: the worker saved a BTC stamp at
   `1796574657173`, inside [657, 659), from Supra's usual 1–1–2 s rhythm (no stamps dropped). Requests 1 and 2 and
   sell-back 1 were stored with their real stamps: it is a race, 1 of 4 live requests on v4.
2. **The page counted its window from the consensus second** (`Math.floor(658.32)`), so it picked a proof from
   [659, 661); the contract refused it (`ObservationOutOfWindow`) and the page showed "Your fill didn't go through".

Checked by reading `requests(3)` at block 44011434 (`createdAt 1796574656`) and at 44011433 (`0`), on both the relay
and the mirror node; the mirror simulates Supra's verification fine (`PriceGate.observe`, about 404k gas).

## Fixes (committed, not deployed: Abu is recording)

- `bf883b3` · Indexer: reads `requests(id)` / `sells(id)` at the block that holds the event, and throws on a zero so
  the page of logs is read again instead of stored wrong.
- `154d340` · Fill it myself: the page reads RoundBook's own stamp at the transaction's block (mirror
  `contracts/call` with `block`), and falls back to the consensus second only if that read fails. The "Back in full
  in N s" countdown counts from the same second.

**Still to walk after the worker and web redeploy:** a live call filled within its window every time, and Fill it
myself landing its own `fill`.
