Round 4 of the ui-critic review of the House page (`/house`) of Kakehiki, S02. Rounds 1–3 are done; this round
checks round 3's fixes and looks for anything new.

Read your round-3 verdict first: `context/reviews/S02-house-ui-critic.md` (the section "Round 3", findings 1–15). Then
judge the new screenshots in `context/reviews/shots/S02-house-r4/` against the same sources:
- the acceptance list `context/acceptance/S02.md` (#10, #12, #13 and Decisions 12–14),
- the approved look `context/product-fidelity/look.md` and `context/design/DESIGN.md`,
- the rubric `~/.claude/skills/plan-mode-brief/references/ui-rubric.md`.

What changed since round 3, by your round-3 finding number (check each against the shots; don't take my word for it):
1. Window words come from where each line really starts. When the vault or the agent's account is younger than the
   range, the change and the chart say "since 14:31" or "since 4 Dec 22:54" instead of "past 24 h". The agent's HBAR
   line now starts at its account's creation, with the balance it was made with (150.00 HBAR), so "From … · since …"
   is true. The Ledger's back arrow stops at the House's first day (its account was made on 4 Dec), and no day before
   it is posted any more.
2. R58: a finished day not yet on the topic says when it posts ("Posts at 00:10 UTC, once the day has settled", then
   "Not posted yet · the House agent posts finished days every 5 minutes"). A posted day on production is shot
   separately as `prod-books-posted-*` (the deployed app, 4 Dec's books with its record on the topic), and Verify on a
   settled round as `prod-proof-verified-*`.
3. The archive note is said once, under Result; each card's row reads "Archived proof · Not kept".
4. Each price header names its Supra round, read from PriceGate's recording transaction ("Supra round … · 18:15:00").
   Chainlink's line is "#21522 · $1,314.78 · 37 bps apart".
5. The seed has its own row under Our own funding: "Seeded the vault · 1 deposit · all from us · +$28.00", opening to
   its transaction, sender and "By us" chip (books-open-*, today's books).
6. The House agent card's errors: a failed read is one neutral row with Retry; when part of it (HBAR or USDC) couldn't
   be read, one Retry under the rows covers it. "Seeded with $28.00" keeps a link when the deposits can't be read (to
   the vault's page).
7. While the vault is on its way, each rail card shows its title and placeholder rows instead of a bare grey block; once
   our index fails they step aside with the vault card's error (both reads give up together, about 8 s in).
8. "HBAR · 3 s old · 35 bps from Chainlink" (no "price"); HBAR amounts are joined to their number with a no-break
   space everywhere on the page.
9. Mirror transaction names are words ("Topic created", "Account created", "Scheduled transaction"…).
10. The closing says "Adds up with the rows above, before each drops its fraction of a cent" when the cents on screen
    are a cent off (every amount on the page is cut to the cent, never rounded up; the check counts in USDC base units). The House agent's USDC now opens and closes; its closing row adds up to the unit with the settlement
    fees and each swap's USDC.
11. The zone is named once: the Ledger's header ("UTC day · times GMT+1" in a browser outside UTC, "UTC day" in UTC),
    Decisions' header line ("… · times UTC"), and the hold banner ("Since 18:24 UTC").
12. Offline and stale: "Not updating · last read 20:31".
13. The page skeleton carries the real breadcrumb, so the header doesn't drop when the page arrives.
14. New shots: the first load of Settlements and Decisions (`x-settlements-loading-*`, `x-decisions-loading-*`) and
    1280 (`house-1280-*`, `settlements-1280-*`, `decisions-1280-*`, `books-open-1280-dark`, `proof-1280-dark`).
15. WARN items unchanged.

Notes on the shots:
- They come from the local dev app, in a browser on GMT+1 (so the tables and headers say GMT+1). The round "N" badge and the "Cache disabled" or "Issues" pill at
  the bottom left are Next.js's dev tools, not the product.
- The House is holding on testnet (its HBAR float is under 5), so the banner and the amber states show throughout.
- Full-page shots catch the sticky nav where the page was scrolled to when the capture started: a nav bar in the
  middle of a full-page shot is that, not a layout bug.
- `x-*` shots hold, fail or cut one request. `db-down-*` are taken with our local index (Postgres) stopped.
- The Decisions tab's first page arrives with the page itself when the server can read the House, so its first-load
  shot may show the list already: that is the real first load, not a missed state.

Write the verdict to `context/reviews/S02-house-ui-critic.md` as a new section "Round 4", appended below round 3
(keep rounds 1–3). Use the same form: findings by severity, each FAIL with the shot it's seen in and the fix; round
3's findings rechecked one by one; the rubric lines; acceptance #10, #12, #13 and Decisions 12–14; overall.
