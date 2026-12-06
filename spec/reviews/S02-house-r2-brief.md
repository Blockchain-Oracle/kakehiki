Round 2 of the ui-critic review of the House page (`/house`) of Kakehiki, S02.

Read your round-1 verdict first: `context/reviews/S02-house-ui-critic.md`. Then judge the new screenshots in
`context/reviews/shots/S02-house-r2/` against the same sources you used in round 1:
- the acceptance list `context/acceptance/S02.md` (#12, #13 and Decisions 12–14; Decision 12 was amended on 5 Dec to the
  built layout: read its new wording, line 61),
- the approved look `context/product-fidelity/look.md` and `context/design/DESIGN.md`,
- the rubric `~/.claude/skills/plan-mode-brief/references/ui-rubric.md`.

What changed since round 1, by your finding number (check each against the shots; don't take my word for it):
1. Banner cut to three short lines (reason with today's float, what lets it resume, since + HCS record); card
   subtitles dropped except Safety checks and House agent; the capital footnote moved into an info hint.
2. R58: the worker that posts finished days runs only in production; the shots here are from the local app, so a past
   day still reads "Waiting to post". After this round the worker deploys and a posted day is shot from production.
3. The banner reads the live float (same number as the agent card); Net's note ties the costs to the agent's HBAR.
4. One column until 1280 (capital, records, then the rail as a two-column grid); tables only from 768, rows on one line.
5. Readable text moved from neutral3 to neutral2.
6. Every Ledger row opens to its transactions on HashScan (settlement fees, top-ups, swaps bought and sold, each fee
   kind with its own transactions; "Other" rows name the transaction type).
7. The Ledger is one statement under named groups: Trading result, Fees received, Our own funding, Swaps, Costs, then
   Net and the Record on HCS row.
8. Phone: tabs come right after the stat grid; the rail is after the records.
9. Decisions that didn't happen use the imperative ("Refill its HBAR · Blocked").
10. Errors name their source (our index, the mirror node); the banner says what lets new risk resume.
11. New states: page loading, offline, stale vault reading, books loading and failed and settlements failed in both
    themes, the database down (vault unreadable, Ledger and Settlements failed while the agent still reads from the
    mirror), the Ledger with rows open, the Ledger skeleton shaped like its rows. Exposure with positions can't be shot
    now (the House is holding, so there are no open calls): say UNKNOWN.
12. The proof sheet is shared with the Series page; say whether the Supra round shows now.
13. Round names link to their series; "Seeded with $28.00" links to the vault's deposit on HashScan.
14. "Thinking cost · $0.00 · The House decides by rules, no model".
15. Decision 12 amended (see above).
16. "Show more" in both lists; Contracts show each job with its contract name (PriceGate etc.) under it.
17. Zero shows plain, not red.

Also new since round 1 (not from a finding): the House agent's own hold reads amber in Safety checks, like the banner
and the pill (red stays for a guardian pause or a breaker); with the database down, the three cards that read the vault
(Limits, Exposure, Safety checks) step aside instead of showing skeletons forever (`db-down-*`).

Shots named `x-*` are states made by holding or failing one request (page loading, books loading and failed,
settlements failed, offline, a stale vault reading); `db-down-*` are with our local index stopped. The Next.js "N" badge
in the bottom-left corner is the development server's own indicator and is not in production.

Write the verdict to `context/reviews/S02-house-ui-critic.md` as a new section "Round 2" under round 1 (keep round 1).
Same format: FAIL/PASS per finding with the screenshot name, severity, and the fix. Short and plain. Read every
screenshot in the folder.
