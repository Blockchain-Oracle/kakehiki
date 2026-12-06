# S10 Landing (`/welcome`): ui-critic, round 1

**Date:** 6 Dec 2026. **Read:** `shots/S10-landing/welcome-1440-light.png`, `welcome-1440-dark.png`, `welcome-390-light.png`, `welcome-390-dark.png`; embedded sources `../design/shots-landing/call-light.png`, `make-light.png`, `record-light.png`. Refs: DESIGN.md row 30.

## High
1. **FAIL · Craft** (`390-light`, `390-dark`): the hero card's chart is an empty box about 190 px tall between the prices and Up/Down. It draws only at 1440. Give the chart a fixed height below 640 px (or draw it after mount) and re-shoot.
2. **FAIL · Originality, weaker than 1b5172ca** (`1440-*`, `390-*`): the How it works pictures are whole 1440 app frames, app nav included, shrunk to 0.38× (desktop) and 0.24× (phone), so their text is 3–5 px grey texture. Crop each to its moment (ticket + chart; Identity + "How should it think?"; Checks + Proof on Hedera) at 2×, with phone-width captures below 640.
3. **FAIL · Banned: numbered labels** (`1440-light`): "01 / 02 / 03" above the three rows. Remove them.
4. **FAIL · Banned: too much text** (`1440-light`, `390-light`): the hero stacks a sub-line, three ticked lines (line 2 repeats the sub-line), a note in the card and a caption under it. Each How it works row has two sentences, 3–4 lines on phone. Drop tick line 2, merge the note and caption into one line, and keep one sentence per row.
5. **FAIL · Banned: same components** (`1440-light`): Five kinds is the default feature grid, each card a stock icon in a pink tile with a blurb. Swap the icon for that kind's House agent face and its latest action.

## Medium
6. **FAIL · Copy** (`1440-light`): the header says 08:50–08:55 is live and ends in 2:23, but under the buttons "Buys the 08:55 round · the live round opens when anyone asks" explains internal mechanics and wraps with a leading "·". Label the buttons "Next round 08:55" and cut the rest.
7. **FAIL · Phone first screen** (`390-light`): Up/Down land at about 1,040 px, below an 844 px screen. Below 640, move the tick lines under the card.
8. **FAIL · Phone length** (`390-*`): six stacked agent cards plus five tall kind cards take about 2,300 px. On phone, show 3 agents and "See every agent", and make the kinds compact rows.
9. **FAIL · Acceptance 7**: nothing says it works without a wallet. Change the caption to "No wallet needed: Up or Down starts a free test account with $1 in."
10. **FAIL · Must-have: states**: no shots of the card skeleton, a signed-in avatar, stale or unreadable prices, or an empty or failed agents feed.
11. **FAIL · Copy** (`1440-light`): the House Steady card reads "(IDs: none)… 0.04 edge" (record #118 predates the plain-words fix). Strip ID parentheticals when rendering.

## Low
12. **FAIL · Same words**: the landing says "Make an agent" and "Make one"; the app's heading says "Create agent". Pick one.
13. **FAIL · Same words**: the hero card shows "−$105.86" under Live price; the series page shows "Up needs +$…" under Price to beat. Use the series line.
14. **FAIL · Spacing**: the gap from Five kinds to Live on Hedera is about 78 px; other sections are about 128 px apart.
15. **FAIL · Contrast** (`1440-light`): the card's axis times and price-to-beat tag look like neutral3, probably under 3:1. Use neutral2.
16. **FAIL · Contrast (known, Abu's call)**: white on pink "Open app" is 3.2:1.
17. **FAIL · Copy**: "Live on Hedera Testnet" sits over a card titled "Testnet"; "Contracts version v4" says version twice; "Every service, right now" should be "Status"; "what it chose and why to its own topic" reads awkwardly.

## Passes
- **Design quality:** PASS. One exchange look in both themes, and the hero follows 5a98a3f1 (headline left, live card right, edges aligned).
- **Functionality:** PASS. At 1440 a stranger gets "up/down rounds + your agents on Hedera" in 5 s, and Open app is obvious.
- **§3:** PASS for hand-rolled UI, marks (real BTC logo, Critters faces), type (the locked Inter), colour, pills, centring, decoration and copy tells. Motion UNKNOWN.
- **§2:** PASS for links (records, contracts, kinds, footer Status). Card link targets UNKNOWN, settled on the walk.
- **Acceptance 1:** PASS for nav (Docs and Demo out of scope), hero with Hedera, the live card at 1440, agents, three sections with a HashScan link, kinds, contracts and footer. "Skeleton then live within a second" UNKNOWN.
- **Acceptance 2:** UNKNOWN; the e2e walk settles it.

**Overall: FAIL** (round 1: 5 high, 6 medium, 6 low).

## Round 2

**Date:** 6 Dec 2026. **Read:** `shots/S10-landing/welcome-1440-light-r2.png`, `welcome-1440-dark-r2.png`, `welcome-390-light-r2.png`, `welcome-390-dark-r2.png` (round 1 shots beside them for comparison); code `apps/web/src/app/welcome/page.tsx`, `apps/web/src/landing/live-card.tsx`, `apps/web/src/landing/agents-now.tsx`, `apps/web/src/copy/landing.ts`, `apps/web/src/markets/hero-card.tsx`, chart text colours in `apps/web/src/markets/window-chart.tsx`. Only round 1's items checked.

### Still failing
- **#7 STILL FAILS · Phone first screen** (`390-light-r2`, `390-dark-r2`): the ticks moved under the card and Up/Down rose from ~1,040 px, but their top still sits at about 850–870 px and their bottom near 900–910, below an 844 px screen (and far below Safari's ~750 px visible). Below 640, cut about 150 px above them: e.g. the chart at `h-28` instead of `h-40` on phones, the Live pill kept on the title row (at 390 it wraps to its own line), a shorter sub-line.
- **#2 STILL FAILS, Create an agent picture only · Originality** (`1440-light-r2`, `1440-dark-r2`): Call (360 px) and Record (380 px) are now crisp 1:1 crops of their moment. The Create an agent crop is 818 px wide drawn in a ~472 px column (0.58×), so its inputs read at about 8 px and the think-option lines at about 7 px. Crop it to 480 px wide or less like the other two (or serve the phone capture at every width). The phone version is fine.
- **#6 STILL FAILS (low) · Copy** (`1440-light-r2`): the mechanics line and the leading "·" are gone, but "Up or Down calls the 09:15 round" sits under a header reading "09:10–09:15 · ends in 3:57" and can read as the live round. Say "the next round, 09:15–09:20" (round 1 asked for "Next").
- **Regression from #2 (low):** the Call picture's alt still says "the price to beat, the live price on its chart, and the Up and Down prices", but the crop now shows only the ticket (`copy/landing.ts`, `how.steps[0].alt`). Describe the ticket.

### Fixed
- **#1 FIXED:** the phone chart draws (line, both price tags, 09:10/09:15) in both themes.
- **#3 FIXED:** no 01/02/03 anywhere.
- **#4 FIXED:** two ticks (the repeat is gone), one sentence per How it works row; under Up/Down there are two one-line captions, one for #6 and one for #9.
- **#5 FIXED:** the stock icon-tile grid is gone; the kinds are one divided list (five columns at 1440, rows with arrows at 390). The suggested faces route wasn't taken, but the banned pattern is gone.
- **#8 FIXED:** three agents on phone with See every agent; kinds as compact rows; the page drops from 6,468 to 6,003 px.
- **#9 FIXED:** "No wallet needed: a free test account makes the call" under the card at both widths.
- **#11 FIXED:** House Steady reads "No fresh headlines; the moves conflict across timeframes…", with no ID aside.
- **#12 FIXED:** "Create an agent" and "Create one" throughout, matching the app.
- **#13 FIXED:** "Up needs +$7.04" (1440) and "Down needs −$1.42" (390) under Price to beat.
- **#14 FIXED:** section gaps about 115–125 px at 1440 (`gap-28` and `pb-28`, both 112 px), 80 px on phone.
- **#15 FIXED:** axis times and tag text drawn in neutral2 (`palette.ink2`); visibly darker in `1440-light-r2`.
- **#17 FIXED:** no "Testnet" card title under the heading; "Contracts v4, deployed 5 Dec 2026"; "Status"; the record row reworded.
- **#10 N/A** this round (listed in the stage report). **#16 N/A** (Abu's call).

**Round 2 verdict: FAIL.** Remaining: #7 (phone Up/Down below the first screen), #2 (Create an agent picture shrunk at 1440), #6 ("next" missing), and the Call picture's alt text, plus #10 and #16 carried over. This was the final round, so the builder lists these in the stage report.

## After round 2 (lead session, no third review)
- #6: the line now reads "Up or Down calls the next round, 09:15–09:20" (`copy/landing.ts` forRound, `landing/live-card.tsx`).
- #2: the maker's picture uses its phone capture at every width (`welcome/page.tsx` SHOTS `phoneEverywhere`).
- New low (alt text): the Call picture's alt describes the ticket it shows.
- #7: the landing's hero chart is `h-24` below 640 px (`HeroCard` `chartClassName`), and the page's top padding is 24 px on phones; to be re-measured on the next deploy.
- Still open for the stage report: #10 (state shots) and #16 (Open app colour, Abu's taste).
