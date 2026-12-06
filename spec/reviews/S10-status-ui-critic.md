# S10 · Status (`/status`): ui-critic, round 1

**Date:** 6 Dec 2026. **Read:** `01-all-running-1440.jpg`, `02-all-running-390-top.jpg`, `03-all-running-390-bottom-legend.jpg`, `04-down-off-unknown-1440.jpg`, `05-down-390.jpg` (dark only). The references (`fb3699de`, `7957c520`) are Refero links only, with no copy in `context/design/`, so they're judged from DESIGN.md's description of them.

**Overall: FAIL** (round 1).

## High
1. **FAIL · Too much text** (01, 02, 05). The sub-line repeats what the legend and fact lines show. The Prices meaning line is two sentences on 3 lines at 375 (05), and Settlement's is longer. "Price archive" wraps to 3 lines (02). The reference's rows are just a name and a state word. **Fix:** cut the sub-line to the network name; give each meaning line one sentence, at most 2 lines at 375; make each "does" line fit one line at 375.
2. **FAIL · Acceptance 4, "a stopped service turns amber then red"** (04). The worker has been stopped for 7 h, yet Settlement shows a green Running with "No round paid yet". Agents blames "no agent is live". Both states come from row counts, so a dead keeper looks the same as an idle one. **Fix:** tie both to the worker's heartbeat (the House's market-status row), as Push already is. With no live agent, show Running "No live agents".
3. **FAIL · Every state has a shot.** Not captured: Slow and the amber band, loading, the grey "can't be read" band, the all-unreadable page, the Mainnet not-live line, light theme, 1280×800.

## Medium
4. **FAIL · A "can't" says why and links the fix** (01, 04). "Test accounts are off" only repeats the state. "Connect a wallet" and "from Agents" are plain text. **Fix:** say why ("No faucet stock on Testnet yet"); link the connect sheet and `/agents`.
5. **FAIL · A result's next action; every mention links** (01). "Last proof kept" and "Last round paid" don't open their HashScan record or their series. House, "6 live agents" and MCP server don't link anywhere. **Fix:** link each one.
6. **FAIL · Design quality** (01). At 1440×1100 the nine rows overflow the screen and the legend sits below the fold. The reference reads in one look. **Fix:** after #1, use `py-3` rows so all rows and the legend fit at 1280×800.
7. **FAIL · Craft, hierarchy** (01, 02). The live fact is the smallest, dimmest line (body-4) and sits under the static description (body-3). **Fix:** swap their sizes.
8. **FAIL · Craft, phone** (02, 05). The description shares its column with the state word, so it wraps early. **Fix:** keep only the name beside the state word.
9. **UNKNOWN · Offline.** No shot shows it. In the code, a failed refresh keeps "Everything is running" up. **Fix:** when the last check is more than 30 s old, turn the band grey: "Can't reach Kakehiki · last checked 08:05".

## Low
10. **FAIL · Craft** (03, 04). Not running and Unknown share the same grey dot. **Fix:** a hollow ring for Unknown.
11. **FAIL · Craft** (01). The off reason is styled like the description (body-3, neutral2) and reads as part of it. **Fix:** set the reason in neutral1.
12. **FAIL · Craft** (02). On the phone the h1 (18 px) barely tops the 16 px sub-line. **Fix:** heading-3 at every width.
13. **FAIL · Copy** (03). "Down well past it" loses its referent when it wraps onto its own line. **Fix:** "well past its rhythm".
14. **UNKNOWN** The new Mainnet age on the Prices row has no colour, so a stalled Mainnet would sit inside a green row. Reshoot.

## Rubric
| Item | Result |
|---|---|
| Design quality | FAIL medium (#6, #1) |
| Originality | PASS: summary over a bordered list, state word at the row's end, dot legend (01) |
| Craft | FAIL medium (#7, #8, #10–12). Dark contrast passes (neutral2 about 8:1, critical about 5:1 on its band). Light, 1024 and 1280: UNKNOWN |
| Functionality | PASS: the band answers at a glance (01, 04) |
| Every state shot | FAIL (#3) |
| A "can't" says why and links the fix | FAIL (#4) |
| Offline | UNKNOWN (#9) |
| A result's next action; mentions link | FAIL (#5) |
| Something done for the person, waiting on the person, tip, others in the moment | N/A |
| Reachable by clicking | UNKNOWN: the menu and 500-page links exist in the code (`places.ts`, `error.tsx`) but no shot shows them |
| Same words | PASS |
| Too much text | FAIL high (#1) |
| Other banned defaults | PASS (Inter is the locked face; dot plus word, not pills; no gradients, decoration or copy tells) |

## Acceptance row 4
- Nine services, each with its last sign of life: PASS (01). Per network: UNKNOWN (reshoot).
- Green and red: PASS (01, 04). Amber: UNKNOWN. A stopped keeper turns red: FAIL (#2).
- Not running for the funder: PASS (01). Unknown: PASS (04).
- A plain line for what red means: there, but too long (#1).
- Linked from the menu, the 500 page and the footer: UNKNOWN. Shoot the open menu and the 500 page; the footer waits for `/welcome`.
