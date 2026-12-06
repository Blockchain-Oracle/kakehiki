Round 3 of the ui-critic review of the House page (`/house`) of Kakehiki, S02. Rounds 1 and 2 are done; this round
checks round 2's fixes and looks for anything new.

Read your round-2 verdict first: `context/reviews/S02-house-ui-critic.md` (the second half, findings 1–22). Then judge
the new screenshots in `context/reviews/shots/S02-house-r3/` against the same sources:
- the acceptance list `context/acceptance/S02.md` (#10, #12, #13 and Decisions 12–14),
- the approved look `context/product-fidelity/look.md` and `context/design/DESIGN.md` (it now documents a
  `warning-ink` colour for amber text on light surfaces),
- the rubric `~/.claude/skills/plan-mode-brief/references/ui-rubric.md`.

What changed since round 2, by your round-2 finding number (check each against the shots; don't take my word for it):
1. R58, a posted day: still from the local app, where the worker that posts days doesn't run. It gets shot on production
   after this round's deploy: say UNKNOWN unless a shot proves otherwise.
2. The money adds up: the capital's change and the chart now name their window ("past 24 h", "past week"). The Ledger
   opens with the day's balances (the vault's capital and the House agent's HBAR at 00:00 UTC) and closes with them
   (at 24:00 UTC, or "Balances now · hh:mm" for today); each closing row says "Adds up with the rows above" or names
   what's left (calls open at either end, HBAR not in the rows). The agent's HBAR is exact to the tinybar.
   See books-open-*, books-past-*.
3. Amber text uses `warning-ink` (#8a6400 in light): the banner title, the pill, the hold in Safety checks, Blocked
   chips, stale ages and warning buttons. Dark keeps the brighter amber.
4. On phones a top-up's sender ("From 0.0.x") is on its own line (books-open-390-dark, books-past-390-dark).
5. New states: Decisions loading more, more failed, empty and failed; Settlements empty; stale in light; every x-state
   at 390 and 1440 in both themes, all re-shot on the current page. Exposure with positions: still UNKNOWN (no open
   calls; the House is holding).
6. With our index down: the books that couldn't update say so ("Couldn't update" with Retry beside the "as of" time);
   a first read that fails shows the error. Both themes now show the same state (db-down-*).
7. Stale capital: "Not updating" with Retry when online (x-stale-*).
8. Proof sheet: the Supra round on both prices, and a missing archive says why and what Verify checks instead
   (proof-*). Verify's outcome is shot on production with the posted day: UNKNOWN here.
9. "Hold new risk" (no past tense left).
10. Decisions has Show more, paging older records from the topic; it keeps its place with a spinner while they load
    (x-decisions-more-loading-*), and a failed page shows the error with Retry under the list (x-decisions-more-failed-*).
11. The range chips' labels are centred.
12. Settlement fees: one precision (four decimals) in the column.
13. Safety and proof lines shortened; a number never splits from its unit.
14. At 768–1279 the rail flows in two balanced columns (house-1024-*).
15. The pill says "Couldn't read" when the vault failed.
16. One Retry style (icon and label) everywhere.
17. Offline: the capital's line says "Not updating" while offline; the strip sits on the content edge (x-offline-*).
18. Skeletons shaped like the page (header, capital, tabs, rows, rail) with a fill that shows in light
    (x-page-loading-*, x-books-loading-*).
19. The agent's HBAR bar is amber while it holds.
20. The stat grid's "Seeded $28.00" links to its deposit on HashScan.
21. "Other" fee rows name their transaction kinds in the row.
22. Time columns name the zone ("UTC" here, the viewer's own zone in a browser outside UTC). Tab counts, EVM addresses
    and Mainnet's planned limits are unchanged (WARN).

Notes on the shots:
- They come from the local dev app: the round "N" badge and the "Cache disabled" or "2 Issues" pill at the bottom left
  are Next.js's dev tools, not the product ("2 Issues" in db-down-* is the server logging the reads made to fail).
- Full-page shots catch the sticky nav where the page was scrolled to when the capture started: a nav bar in the
  middle of a full-page shot is that, not a layout bug.
- `x-*` shots are made by holding or failing one request; `db-down-*` with our local index stopped.

Write the verdict to `context/reviews/S02-house-ui-critic.md` as a new section "Round 3", appended below round 2
(keep rounds 1 and 2). Use the same form: findings by severity, each FAIL with the shot it's seen in and the fix; round
2's findings rechecked one by one; the rubric lines; acceptance #12, #13 and Decisions 12–14; overall.
