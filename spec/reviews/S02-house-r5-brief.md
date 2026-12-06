Round 5 of the ui-critic review of the House page (`/house`) of Kakehiki, S02. Rounds 1–4 are done; this round
checks round 4's fixes and looks for anything new.

Read your round-4 verdict first: `context/reviews/S02-house-ui-critic.md` (the section "Round 4", findings 1–10). Then
judge the new screenshots in `context/reviews/shots/S02-house-r5/` against the same sources:
- the acceptance list `context/acceptance/S02.md` (#10, #12, #13 and Decisions 12–14),
- the approved look `context/product-fidelity/look.md` and `context/design/DESIGN.md`,
- the rubric `~/.claude/skills/plan-mode-brief/references/ui-rubric.md`.

What changed since round 4, by your round-4 finding number (check each against the shots and the code; don't take my
word for it):
1. The nav's search pill shows from 1440 px; below that the search icon opens the same search. At 1280 the wordmark,
   the four tabs and the icon fit (`shell/nav.tsx`, `shell/search-entry.tsx`).
2. The swap rows' dollar line is now the USDC each kind of swap moved ("Bought with its USDC" −$3.55, "Sold into the
   pool" +$3.26), not their HBAR's worth at the network's rate, so the agent's USDC rows (fees, then the two swap
   lines) are the numbers its closing adds. The closing uses the same cents-on-screen check as the vault's: when the
   rows on screen add to a cent more or less than the closing, it says "Adds up · each row above drops its fraction of
   a cent".
3. On phones a row's right-hand sub-line wraps under a narrower width so its note keeps room.
4. List placeholders are shaped like their rows (a mark, a name line, a second line on phones, an amount), in the
   Settlements and Ledger lists alike (`kit/states.tsx` `RowsSkeleton`).
5. In the proof sheet, "Full proof on HCS" wraps the topic ID and message number to the next line instead of cutting
   them (`kit/hashscan-link.tsx` `wrap`).
6. New House records give the pool's reason as "The pool is off the oracle, but by less than a trade's gas would cost:
   it leaves the pool until the gap is worth a trade". Records already on the topic keep their old words: the
   Decisions list shows what was posted.
7. On the House's first day the agent's opening reads "Before this account opened"; a day with no settled rounds says
   "No rounds ran this day." instead of pointing at costs above.
8. Times outside the Ledger and Decisions name the zone once: the capital and agent lines' "since 15:32 GMT+1", and the
   proof sheet's description ("… · times GMT+1"). In a UTC browser they say UTC.
9. New shots for the states round 4 couldn't see:
   - `x-books-loading-*` and `x-books-failed-*`: the Ledger loading and failed, scrolled to the tabs;
   - `capital-1W-*` and `capital-All-*`: the two longer ranges. All now says where its line starts ("since …") unless
     the line fills the range, so it no longer claims "since it opened" when our index started reading later;
   - `x-agent-failed-*` (the House agent's 1W read fails) and `x-agent-part-*` (it answers without USDC);
   - `db-loading-*`: our index stopped, caught while the page still waits on it, so the rail cards show with their
     titles over placeholder rows; `db-down-*` after it gives up.
10. WARN items unchanged.

Shots, all from the local dev app in a browser on GMT+1 unless named `prod-`:
- `house-*`, `house-top-*`, `settlements-*`, `decisions-*` at 390, 1024, 1280 and 1440 in both themes;
  `books-open-*`, `books-past-*` (the day before: 4 Dec, the House's first day), `proof-*` in dark; `mainnet-*`;
- `ledger-today-*` and `ledger-past-*`: the Ledger's statement alone, at 390 and 1440 in both themes;
- `x-settlements-loading-*`, `x-decisions-loading-*`: first loads;
- the round-9 states above;
- `prod-*`: the deployed app (UTC browser), if present.

Notes:
- The round "N" badge and the "Cache disabled" or "Issues" pill at the bottom left are Next.js's dev tools.
- The House is holding on testnet (its HBAR float is under 5), so the banner and the amber states show throughout.
- Full-page shots catch the sticky nav where the page was scrolled to when the capture started.
- `x-*` shots hold, fail or cut one request. `db-*` are taken with our local index (Postgres) stopped.
- `ledger-*` are captures of the statement element: where it is taller than the window, the sticky nav sits over its
  top edge. Judge the statement's top from `house-*` and `books-open-*`.
- The local index's capital line starts mid-afternoon (when the local index began reading); production's starts at
  01:20 UTC.

Write the verdict to `context/reviews/S02-house-ui-critic.md` as a new section "Round 5", appended below round 4
(keep rounds 1–4), in the same form: findings by severity, each FAIL with the shot it's seen in and the fix; round 4's
findings rechecked one by one; the rubric lines; acceptance #10, #12, #13 and Decisions 12–14; overall.
