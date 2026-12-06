Round 6 of the ui-critic review of the House page (`/house`) of Kakehiki, S02. Rounds 1–5 are done; this round
checks round 5's fixes and looks for anything new.

Read your round-5 verdict first: `context/reviews/S02-house-ui-critic.md` (the section "Round 5", findings 1–6). Judge
the screenshots in `context/reviews/shots/S02-house-r5/` that were taken again for this round (newer than the round-5
verdict; the others are unchanged) against the same sources:
- the acceptance list `context/acceptance/S02.md` (#10, #12, #13 and Decisions 12–14),
- the approved look `context/product-fidelity/look.md` and `context/design/DESIGN.md`,
- the rubric `~/.claude/skills/plan-mode-brief/references/ui-rubric.md`.

Append the verdict to `context/reviews/S02-house-ui-critic.md` as a new section "Round 6" at the end. Do not rewrite
the file: add the section after the last line (rounds 1–5 must stay byte for byte as they are).

What changed since round 5, by your round-5 finding number (check each against the shots and the code; don't take my
word for it):
1. Every total on the Ledger is added from the figures shown above it, and every figure is cut toward zero, HBAR
   included (`house/books.tsx`: `centsOf`, `hundredthsOf`, `feeCents`, `feeHundredths`):
   - Net for the day and its "Outside calls only" line are the trading result rows less the cost rows, as shown;
   - the Network fees row is the day's fees cut to the cent (and to the hundredth of an HBAR); its kinds, opened, are
     shared out from it by largest remainder (`shareOut` in `house/model.ts`), so they add up to the row exactly and
     each stays within a cent of its own exact amount;
   - each closing's change is its closing less its opening, as shown;
   - where the exact amounts differ from what is shown by a fraction, the closing's note says which fraction each row
     drops ("of a cent" for dollars, "of a hundredth" for HBAR).
2. "Rounds still ran: their costs are above" shows only on a day when prices were recorded or rounds kept up; on a day
   with neither (4 Dec) the empty list says "No rounds ran this day."
3. A range whose read fails keeps the rest of the page on the last read that answered (`useHeldHouse` in
   `house/use-house.ts`): the House agent card, the hold banner's decision link and the seed's HashScan link stay. Only
   the chart says it couldn't read, now in the shared retry block with a Retry button and its source ("Couldn't read
   the capital's history from our index"). The same block replaced the red text-only Retry on Portfolio's chart and in
   the spending limit (fix the pattern everywhere).
4. An account younger than the range draws its HBAR over its own life at the finest step that does it in 60 points
   (`hbarSteps` in `server/house.ts`), so All shows its first hours hour by hour.
5. Settlements' first load keeps the desktop column header over its placeholder rows; Decisions' first load has rows
   shaped like a decision (what it did with its chip and time, the reason, the record's link).
6. "1 bp" for one basis point, "bps" otherwise, in Safety checks and the proof sheet's Chainlink line.

Shots taken again for this round: `house-*`, `house-top-*`, `settlements-*`, `decisions-*`, `books-open-*` (the fee
kinds opened), `books-past-*`, `proof-*`, `mainnet-*`, `ledger-today-*`, `ledger-past-*` (4 Dec, the House's first day),
`x-settlements-loading-*`, `x-decisions-loading-*`, `x-books-loading-*`, `x-books-failed-*`, `capital-1W-*`,
`capital-All-*`, `x-agent-failed-*`, `x-agent-part-*`.

Notes:
- The round "N" badge and the "Cache disabled" or "Issues" pill at the bottom left are Next.js's dev tools.
- The House is holding on testnet (its HBAR float is under 5), so the banner and the amber states show throughout.
- `x-*` shots hold, fail or cut one request: `x-agent-failed-*` fails the whole 1W House read (the capital line, the
  agent and the deposits come in that one request).
- `ledger-*` are captures of the statement element: where it is taller than the window, the sticky nav sits over its
  top edge.

Use the same form as before: findings by severity, each FAIL with the shot it's seen in and the fix; round 5's
findings rechecked one by one; the rubric lines; acceptance #10, #12, #13 and Decisions 12–14; overall.
