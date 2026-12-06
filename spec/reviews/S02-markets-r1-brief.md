ui-critic review of Kakehiki's trading screens (S02, PLAN 230), round 1: Markets, the Series page with its Window
chart and ticket, the review and its step list, Your calls with results and getting money back, the Proof sheet and
Past rounds, and Portfolio.

Judge against:
- the acceptance list `context/acceptance/S02.md`: lines 33 (Markets), 35 (Series, chart, ticket), 37 (review, step
  list, toasts), 39 (Your calls, results, money back), 41 (Proof sheet, Past rounds), 47 (Portfolio), checks #3, #9,
  #10 and #13, and Decisions 1–6;
- `context/product-fidelity/surfaces/web.md` §Markets, §Series page, §Ticket, §Review modal, §Proof sheet, §Portfolio
  and Activity; `context/product-fidelity/flows/trade.md` and `flows/00-shared-money-flow.md` for each state's words;
- the approved look `context/product-fidelity/look.md` and `context/design/DESIGN.md`;
- the rubric `~/.claude/skills/plan-mode-brief/references/ui-rubric.md`.

Code to read for behaviour the stills can't show: `apps/web/src/markets/` (`ticket.tsx`, `ticket-model.ts`,
`review-call.tsx`, `step-list.tsx`, `sell-back.tsx`, `your-calls.tsx`, `call-results.tsx`, `proof-sheet.tsx`,
`verify-round.ts`, `window-chart.tsx`, `series-history.tsx`, `needs-you-strip.tsx`), `apps/web/src/portfolio/`, copy in
`apps/web/src/copy/web.ts` (`MARKETS`, `SERIES`, `TICKET`, `REVIEW`, `CALLS`, `PROOF`, `PORTFOLIO`).

Screenshots, newest first:
1. `context/reviews/shots/S02-markets-r1/` (taken now, from the local dev app on testnet):
   - `home-visitor-*`, `series-visitor-*` and its `-ticket-*`: a visitor with nothing connected.
   - `home-*`, `series-*` (ETH 5 min) with `series-ticket-under|over|max|1-*` (the ticket filled under the minimum,
     over what the round takes, Max, and $1), `series-hbar-*`, `series-btc15-*`, `portfolio-*`, `calls-*`,
     `activity-*`: the S01 trader's account, connected through a read-only wallet (it can read, never sign).
   - `series-tabs-*` with `-tab-past|activity|about-*` and `-past-proof-*`: the tabs under the chart and a past
     round's Proof sheet.
   - `x-rare-*`: the calls answer with four rows added from real ones (won but unpaid, voided and not refunded, payment
     kept by the House, a round nobody finished), to show the states the chain rarely gives on demand.
   - `x-loading-*` (the board held 20 s), `x-error-*` (the board fails), `x-history-error-*` (chart history fails),
     `x-stale-*` (the live stream cut for 75 s).
   - Widths 1440, 1024 and 390, light and dark; `states.log` has each page's text.
2. Earlier today, before the House started holding (these states need a signature, so they can't be re-shot while it
   holds): `S02-call-v2/` (next and live round: review, in flight, placed, ended), `S02-calls/` (chips, sell back's
   review and steps, result, proof sheet, share card), `S02-flow/` (declined in the wallet, two tabs, Checking your
   last trade, Activity, Portfolio), `S02-portfolio-calls/`, `S02-overview/`. Commits after those shots: one HashScan
   link with HashScan's mark in every explorer link, times on the viewer's clock, the shared loading/empty/retry block,
   faces on the charts, the Proof sheet's Supra round per price and Chainlink's shorter line. Check those against the
   code, not the old shots.

Read these before judging:
- The House is holding on testnet now (its HBAR float is under 5), so no series takes calls: the ticket shows the
  series-wide stop with its fix before side and amount, and the hero shows the stop instead of Up/Down. That is a real
  state (`house-holding`); judge it as one. The ticket's under/over/Max shots may therefore show the stop rather than
  the amount checks: say UNKNOWN where you can't see a check, and judge it from `ticket-model.ts`.
- "Agents calling now" arrives with agents in S03; the slot shows the latest calls on the market until then.
- Full-page shots catch the sticky nav where the page was scrolled; the round "N" and the "Issues" pill at the bottom
  left are Next.js's dev tools.
- Times are on the browser's clock (GMT+1 here).

Write the verdict to `context/reviews/S02-markets-ui-critic.md` in the usual form: findings by severity, each FAIL with
the shot it's seen in and the fix; the rubric lines; acceptance lines 33–47 and checks #3, #9, #10, #13 one by one
(PASS, FAIL or UNKNOWN with why); overall.
