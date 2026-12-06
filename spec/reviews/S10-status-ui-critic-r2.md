# S10 · Status (`/status`): ui-critic, round 2 (last)

**Date:** 6 Dec 2026. **Read:** all 15 `r2-` shots in `shots/S10-status/` (running dark, light and 375, connect-from-row, menu, slow dark, light and 375, unknown, unreadable, loading, down-local, offline, Mainnet not-live, 500 page). Code checked: `status-page.tsx`, `server/status.ts`.

**Overall: FAIL** (round 2, no high-severity FAIL). Two of the newly shot states read wrong, and the fixes caused two small regressions. Per the rules, list them in the stage report; there is no third round.

## Round-1 items
| # | Result | Evidence |
|---|---|---|
| 1 Too much text | FIXED | running-1280 and 375: the sub-line is the network; each meaning line is one sentence, at most 2 lines at 375 (slow-375) |
| 2 Stopped keeper | FIXED | down-local: Settlement and Agents show Down with "Worker last ran 7 h ago", and Agents says "No live agents" |
| 3 Every state shot | FIXED | every missing state is now shot |
| 4 Says why, links fix | FIXED | running: "No test-account stock… Connect a wallet", and the link opens the panel (connect-from-row-375) |
| 5 Mentions link | FIXED | running: Last round paid, Last proof kept and 6 live agents are links; names with a page have chevrons |
| 6 Fits 1280×800 | FIXED | running-1280: the legend is on screen |
| 7 Hierarchy | FIXED | the fact is larger and brighter than the description |
| 8 Phone column | FIXED | running-375 |
| 9 Offline | FIXED | offline-375: a grey band, "Can't reach Kakehiki · Last checked 08:20:56" |
| 10 Ring | FIXED | unknown-1280 |
| 11 Reason colour | FIXED | running-1280 |
| 12 Phone h1 | FIXED | running-375 |
| 13 Copy | FIXED | the legend |
| 14 Mainnet age colour | FIXED | amber in slow, red in down-local |

## Findings in the newly shot states
- **FAIL · medium · Functionality** (`r2-mainnet-not-live`): a green "Everything is running" sits above "Mainnet isn't open yet" and six Not running rows, so the page contradicts itself. **Fix:** when `report.live` is false, show the not-live line inside the band, in grey, and drop the separate line.
- **FAIL · low · Functionality** (`r2-unreadable`): with the database unreachable, the band says red "1 part needs attention" while eight rows are Unknown. **Fix:** when both apply, name both counts ("1 part needs attention · 8 can't be read").
- **NEW REGRESSION · low · Craft** (`r2-slow-375`, `r2-offline-375`): the facts are now body-3 (fix #7), so at 375 Settlement's facts wrap and leave a "·" at the end of a line. **Fix:** put each separator in a no-wrap span with the part after it.
- **NEW REGRESSION · low · Craft** (`r2-down-local`): the worker fact (fix #2) gives Settlement three facts, which push its description onto its own line, unlike every other row. **Fix:** drop "No round waiting" whenever the worker line shows.
- **Note** (`r2-down-local`): Notifications shows Unknown, not the worker line the brief describes. The local push read failed; production reads it ("Nothing sent yet").

## Still UNKNOWN
- Acceptance row 4, "linked from the footer": no shot shows it, and the `/welcome` footer is uncommitted. **To settle:** a shot of the landing footer showing Status.
- Craft at 375 in light, and at 1024: not shot (low).

## Acceptance row 4
- Nine services, each with its last sign of life, per network: PASS (running, Mainnet).
- Green, amber and red: PASS (running, slow, down-local). A stopped keeper turns red: PASS (down-local).
- Not running and Unknown: PASS. A plain line for what red means: PASS.
- Linked from the menu: PASS (menu-375). From the 500 page: PASS (500-page). From the footer: UNKNOWN.

## After round 2 (lead, 6 Dec, no third review)
- Mainnet not live: the band itself says "Mainnet isn't open yet…" in grey; the separate line shows only when something also needs attention (`r3-mainnet-not-live-1280x800.png`, from the `closed` dev fixture).
- Unreadable: the band names both counts, "1 part needs attention · 7 can't be read" (`r3-unreadable-1280x800.png`).
- Each "·" travels with the fact after it, so a wrapped line never ends on a dot.
- A stopped worker drops "No round waiting", leaving Settlement two facts.
- Footer link: settled with the `/welcome` footer shots (S10 landing).
