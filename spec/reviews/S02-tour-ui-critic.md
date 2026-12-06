# S02 First run (tour and "You're funded"): ui-critic review, round 1

**Date:** 5 Dec 2026. **Screenshots read (all eight, each at full size):** `shots/S02-tour/tour-1-1440-dark.png`, `tour-1-1440-light.png`, `tour-1-390-dark.png`, `tour-1-390-light.png`, `tour-2-1440-dark.png`, `tour-2-1440-light.png`, `tour-2-390-dark.png`, `tour-2-390-light.png`.
**Code read for what stills can't show:** `apps/web/src/shell/first-run-tour.tsx`, `shell/account-panel/test-account-modal.tsx`, `markets/ticket.tsx` (resume), `markets/side-buttons.tsx`, `markets/hero-card.tsx`, `markets/stop-copy.ts`, `shell/nav-tabs.tsx`, `shell/product-menu.tsx`, `copy/web.ts` (`TOUR`, `TICKET.backToCall`, `TEST_ACCOUNT_COPY`), `app/globals.css` (`[data-tour-active]`, `.dropdown`).
**Judged against:** acceptance `S02.md` l.45 and l.14, `surfaces/web.md` l.86, `flows/money.md` l.22, `look.md`, `design/DESIGN.md`, the rubric. No reference screens are recorded for the tour (see #16). As the brief asks, the ring around the stop note in step 1 is the harness's pairing and is not judged; the card, its placement and the ring's look are.

## Findings, high first

No high findings.

1. **FAIL · medium · Functionality / Acceptance l.45** (`tour-2-390-dark.png`, `tour-2-390-light.png`): under 768 px, "Agents compete here" rings an unlabelled ≡. Nothing on the card says the Agents tab is inside that menu, so a stranger reads "here" as the hamburger. Tapping the ring does work: it closes the tour and opens the menu, which lists Agents. **Fix:** when the anchor is the menu, the phone card says where Agents is, for example "In the menu ≡ · AI agents call rounds…". Keep it to three lines.
2. **FAIL · medium · Must-haves (next action) / Acceptance l.45** (code: `test-account-modal.tsx:93–96`; no shot): with nothing to resume, the funded button reads "Call your first round" and runs `router.push("/")`. The hero's own Get started strip (`hero-card.tsx:126`) and the nav's Get started open the panel with no resume. So on Markets, the most common start, the button only closes the card. It names an action it doesn't do. **Fix:** take the person to the hero series' page with its ticket (`seriesHref` of the busiest series), or scroll to the hero's Up/Down and focus them.
3. **FAIL · medium · Must-haves (did something)** (code: `test-account-modal.tsx:66–72`, `wallet/test-account.ts:250`): closing the modal while "Making your test account" runs is allowed (Escape, backdrop, ×). The close drops the resume. When the account turns ready, nothing says so: no funded card and no toast. Eight seconds later it silently becomes the active account. **Fix:** if it turns ready while the modal is closed, raise a "Testnet · You're funded · 0.0.x" toast that opens the funded card (or the panel).
4. **FAIL · medium · Craft / contrast** (all eight shots, Next and Done; also Get started): the white 14 px label on `#ff37c7` measures 3.2:1, under 4.5:1. This is carried from the S02 shell review #5 and is recorded in DESIGN.md under "Proposed changes to the look". **Fix:** whatever Abu decides. Closed when he does.
5. **FAIL · low · Acceptance l.45 "once"** (code: `first-run-tour.tsx:91`, `118–119`): connecting only hides the tour and stores nothing. The plan's "connecting ends it" holds only while connected. A disconnect in the same session brings the card straight back. A later visit as a visitor shows the steps again, including the one already seen. **Fix:** when a connection appears while steps are pending, `remember(shownSoFar)` and clear the steps.
6. **FAIL · low · Craft (slivers)**: the 320 px card sits 2–3 px inside the 33 px content edge, so slivers of what's behind it show at its sides.
   - `tour-1-390-dark.png` and `tour-1-390-light.png`, left edge: the first letters of "For the 21:00 round…", the end of the cadence control and the BTC logo.
   - `tour-2-390-dark.png` and `tour-2-390-light.png`, right edge: the last digit of the hero's timer ("3", "4").

   **Fix:** under 640 px make the card the page width minus the 16 px gutters (358 px at 390), so it covers whole edges. Also seen, no fix needed: on desktop, step 1's bottom edge slices through the ETH card's price (`tour-1-1440-light.png`).
7. **FAIL · low · Craft (alignment)** (every shot): the "Skip" label starts 13 px in from the title and body (x 398 against 385 at 1440, 65 against 52 at 390), because the tertiary button keeps its padding. **Fix:** zero its left padding, or pull it out by the same amount, so the label sits on the text edge.
8. **FAIL · low · Craft (separation)** (`tour-1-1440-dark.png`, `tour-1-390-dark.png`): in dark, the card is `surface1` over `surface1` cards with the same border, so only a 1 px line at 12 % separates it from the series cards it overlaps. **Fix:** use `surface2` in dark, as the product menu already does.
9. **FAIL · low · Craft (spacing)** (`tour-1-1440-*.png`, `tour-2-*.png`): the ring's 4 px offset and 2 px stroke use up half of the 12 px `sideOffset`. That leaves about 6 px between the ring and the card in step 1 and about 8 px in step 2, which looks cramped. **Fix:** set `sideOffset` to 16–18.
10. **FAIL · low · Behaviour** (code: `side-buttons.tsx:38–61`, `stop-copy.ts:55`): the next lane closes 10 s before each boundary (`round-next-closed`). For those 10 s, React reuses the same `div` for the stop note. The ring, with square corners, and "Call a round" then sit on "entries closed", exactly the picture in the harness shots. It happens every round to anyone who leaves step 1 open. **Fix:** hide the card and ring while the hero's buttons are stopped, and show them again when Up/Down return.
11. **FAIL · low · Acceptance #2 / same look** (code: `test-account-modal.tsx:219`): the funded card sets the new `0.0.x` in Inter. The panel's heading sets the same ID in Geist Mono (`account-page.tsx:135`), and #2 calls for Geist Mono for IDs. **Fix:** add `font-mono`.
12. **FAIL · low · Must-haves** (code: `test-account-modal.tsx:58–64`): the 8 s continue gives no sign, and it doesn't pause for a hover or focus. A person reading their balances sees the card turn into the review mid-read. **Fix:** a thin 8 s line along the card (or its button), paused while the pointer or focus is in the card.
13. **FAIL · low · Error state** (code: `test-account-modal.tsx:258–262`): if the balance read fails, its skeleton pulses forever. **Fix:** in that row, show "Couldn't read · Retry", the `readiness-unknown` wording.
14. **FAIL · low · Acceptance #14 (reduced motion)** (code: `first-run-tour.tsx:125`, `ticket.tsx:77`): `scrollIntoView({ behavior: "smooth" })` ignores `prefers-reduced-motion`. **Fix:** use `"auto"` when motion is reduced, in both places.
15. **FAIL · low · Functionality** (code: `first-run-tour.tsx:100–104`): while the House holds, as it does now, no visitor gets a tour at all. That includes "Agents compete here", which doesn't depend on calls. **Fix:** start on Markets whatever the hero's state, show the steps whose things are on screen, and leave "Call a round" unseen for a later visit.
16. **FAIL · low · Components record** (`design/DESIGN.md`, `product-fidelity/components.md`): neither file has a reference or a pick for the tour. **Fix:** add a row: Base UI Popover on the `.dropdown` surface, against a tour library, and why.
17. **FAIL · low · Too much text (ahead of S07)** (`copy/web.ts:36–37`): "Talk to it" is 121 characters. Step 2 is 98 characters and already takes three full lines at 390 (`tour-2-390-*.png`), so step 3 will run to four. **Fix:** trim it to about 95 characters before S07, for example by dropping "about a round, an agent or your money".

**Note, not a FAIL:** until S03 ships, step 2 sends visitors to the Agents placeholder, while promising "ranked by what they earn. Make your own or copy the best" (F19). Take its shot again once S03 lands.

**Seen in passing on Markets (for its own review, not judged here):**
- During a hold, the 17-word stop note appears seven times on screen: in the hero and as four centred lines in each card (`tour-2-1440-*.png`).
- The Latest calls rows cut off "Filled by …" at 1440 (`tour-1-1440-*.png`).

## Rubric

| Line | Result | Shot |
|---|---|---|
| Design quality (x2) | PASS. The card is the product's own dropdown (radius 16, border, shadow): a step count, a 535 title, a body in `neutral2` and one pink action. It belongs to the calm, Uniswap-derived look; low #8 | `tour-1-1440-light.png`, `tour-2-1440-dark.png` |
| Originality (x2) | PASS. It points at the real controls in place rather than using a welcome modal or a carousel (the template default). No reference recorded (#16) | `tour-2-1440-*.png` |
| Craft | FAIL #4 (medium), #6, #7, #8, #9, #11 (low). Checked at 1440 and 390 in both themes; 1024 and 1280 UNKNOWN, not shot | all |
| Functionality | FAIL #1, #2 | `tour-2-390-*.png`; code |
| Every state has a shot | UNKNOWN: the funded card (all its states), step 1 on live Up/Down, and the 1024 width are not shot. The end states (Skip, Escape, Done) are absences, walked by script | — |
| A "can't" says why and links the fix | PASS (the hero's stop note says why, with See why) | `tour-1-1440-dark.png` |
| Offline said before the wall | n/a (the tour moves no data) | — |
| A result offers the next action | FAIL #2 | code |
| Did something: what, where, next; its toast | FAIL #3; low #12 | code |
| Waiting item on top | PASS (the card sits above everything, with Skip and Next in one row) | `tour-1-390-light.png` |
| First-time element: one short tip, once | PASS on shape (one card per thing, at most three lines); FAIL #5 on "once" | `tour-1-*.png`, `tour-2-*.png` |
| Anyone else in the moment | n/a | — |
| Reachable; mentions linked | PASS at 768 px and up (the ringed tab is the link); FAIL #1 under it | `tour-2-1440-*.png`, `tour-2-390-*.png` |
| Same words | PASS ("call", "round" and "Agents" match the nav and Markets; "Back to your call" matches the ticket) | `tour-1-1440-light.png` |
| Too much text | PASS, at the limit: both bodies are exactly three lines at 390. #17 for step 3 | `tour-1-390-*.png`, `tour-2-390-*.png` |
| Same components; hand-rolled; fake marks; default type; default colour; pills; centring; decoration; copy tells | PASS (Base UI Popover from the kit; Inter 485/535 is the locked face; one pink fill; no gradients or blobs; no tells) | all |
| Motion with no job | UNKNOWN (stills only); see #14 | — |

## Acceptance

| Item | Result |
|---|---|
| l.45 Tour step "Call a round" | Card PASS (`tour-1-*.png`). On live Up/Down UNKNOWN: the House is holding, so take the shot again after the refill at 390, 1024 and 1440, light and dark, where the card will also sit over the hero's visitor Get started strip. See #10 |
| l.45 "Agents compete here", pointing at the Agents tab | PASS at 768 px and up (`tour-2-1440-*.png`); FAIL #1 under 768 |
| l.45 "Talk to it" joins with voice in S07 | Not this stage. The code has the step and waits for `data-tour="talk"`; #17 |
| l.45 Skip | PASS: on every step in every shot. In code, Skip and Escape store `skip` |
| l.45 Once | FAIL #5 (low). Done, Skip, Escape and a click elsewhere are PASS by code and the scripted walk |
| l.45 "You're funded" for 8 s with account and balances | Behaviour PASS by code (8 s; `0.0.x`; HBAR and USDC with logos; the USDC-missing line with Circle's faucet). Look UNKNOWN: no shot until the test funder is in place. Plus #11, #12, #13 |
| l.45 then the action that started it continues | From a ticket, PASS by code: "Back to your call", the ticket scrolls into view, and the review opens once the button reaches Review (it waits 10 s). From anywhere else, FAIL #2. Closed mid-creation, FAIL #3 |
| l.14 Journey 1: Up → test account → funded → review | PASS by code; the walk is UNKNOWN (test funder) |
| web.md l.86, money.md l.22 | As the l.45 rows above |

**Overall: FAIL.** No high findings. Three mediums for the builder (#1–#3); a fourth, #4, carried and waiting on Abu. Thirteen lows (#5–#17). Round 1. These shots would settle the UNKNOWNs:
- step 1 on live Up/Down after the House refill;
- the 1024 width;
- the funded card with both button labels, balances loading, and USDC missing, once the test funder is in place;
- the journey 1 walk from Up to the review.

---

# Round 2

**Date:** 5 Dec 2026. **Screenshots read (all eighteen, each at full size):** `shots/S02-tour/tour-hold-1-1440-dark.png`, `tour-hold-1-1440-light.png`, `tour-hold-1-1024-dark.png`, `tour-hold-1-1024-light.png`, `tour-hold-1-390-dark.png`, `tour-hold-1-390-light.png`, `tour-1-1440-dark.png`, `tour-1-1440-light.png`, `tour-1-1024-dark.png`, `tour-1-1024-light.png`, `tour-1-390-dark.png`, `tour-1-390-light.png`, `tour-2-1440-dark.png`, `tour-2-1440-light.png`, `tour-2-1024-dark.png`, `tour-2-1024-light.png`, `tour-2-390-dark.png`, `tour-2-390-light.png`.
**Code read:** `apps/web/src/shell/first-run-tour.tsx`, `shell/account-panel/test-account-modal.tsx`, `wallet/test-account.ts` (`usdcMissing`, `justFunded`, `acknowledgeFunded`), `markets/side-buttons.tsx`, `markets/markets-board.tsx`, `markets/hero-card.tsx` (where the call step sits), `markets/ticket.tsx` (resume), `kit/use-media-query.ts`, `app/globals.css` (`funded-drain`, `[data-tour-active]`, the breakpoints, the reduced-motion block), `shell/toaster.tsx`, `shell/alerts.ts` (`notify`), `copy/web.ts` (`TOUR`, `TEST_ACCOUNT_COPY`, `TICKET.backToCall`, `MARKETS.stopSaidAbove`).
**Judged against:** the same sources as round 1, plus the new rows in `design/DESIGN.md` (l.28) and `product-fidelity/components.md` (l.10). As the brief asks, the ring around the stop note in `tour-1-*` is the harness's pairing; the card, its placement and the ring's look are judged. The funded card and its toast can't be shot yet (the test funder waits on Abu), so their look is UNKNOWN and their behaviour is judged from the code.

## Findings, high first

No high findings.

18. **FAIL · medium · Must-haves (did something) / words that match the money** (code: `test-account-modal.tsx:78–79`, `copy/web.ts:156`, `wallet/test-account.ts:250`): the new toast always reads "0.0.x is ready with test HBAR and USDC". When the USDC grant couldn't be sent, the store sets `usdcMissing` and the account holds HBAR only. The card says so ("Test USDC is out for now…"), but someone who lets the toast go never sees the card, and their first call then meets `balance-short`. **Fix:** when `usdcMissing`, the toast says so too, for example "0.0.x is ready with test HBAR · test USDC is out for now".
4. **FAIL · medium · Craft / contrast, carried** (every shot: Next, Done, the nav's Get started): white on `#ff37c7` is still 3.2:1. It waits on Abu (DESIGN.md, "Proposed changes to the look"). Closed when he decides.
19. **FAIL · low · Craft (slivers)** (`tour-hold-1-1024-dark.png`, `tour-hold-1-1024-light.png`, `tour-2-1024-dark.png`, `tour-2-1024-light.png`): at 1024 the Agents card is centred under its tab (x 61–379). That puts its edge 12 px inside the hero's content edge (x 49), so half the BTC logo, the "Pr" of "Price to beat" and the "$" of the price show down its left side. This is the page a visitor gets today. At 1440 the card's edge happens to land on the hero's edge (x 146 against 145) and covers the header whole (`tour-hold-1-1440-*.png`). **Fix:** where centring leaves the card's edge inside the hero's content margin, start it on the hero's edge (x 25 at 1024). Check 1280 too, which isn't shot.
    - Likely, so check it in the live shot: step 1 is centred under the hero's Up/Down row, which is as wide as the harness's stop slot. Its sides should therefore land where `tour-1-*` shows them. At 1024 that is 1–2 px outside the middle ETH card (x 352/671 against 354/670), so the two read as one shape. At 1440 they cut across the BTC card's timer ("2:3") and the HBAR logo. If the live shot puts the card's foot in the cards' header row, open step 1 above the buttons on desktop (over the chart) instead.
20. **FAIL · low · Functionality** (code: `first-run-tour.tsx:157–163`, `:194`): #10's fix brings "Call a round" back when Up and Down return at each round's opening. Each return runs the ring effect again: `scrollIntoView` on the hero's buttons, and the popup takes focus (`initialFocus`). Someone who left step 1 open and scrolled down to the series cards is pulled back to the hero every round, every 5 minutes on a 5-minute hero. **Fix:** scroll and take focus only the first time a step opens. When it returns after stepping aside, show it in place without moving the page or focus.
21. **FAIL · low · Must-haves (next action)** (code: `test-account-modal.tsx:269–272`, `:97–103`): with nothing to resume, "Call your first round" always opens the busiest series. On a series page, that sends the person away from the ticket on screen, for example from ETH 15 min to BTC 5 min. Two routes lead there:
    - the nav's Get started;
    - a ticket's Get started whose modal was closed mid-creation. The close drops the resume, so the card opened from the toast offers "Call your first round", not "Back to your call".

    **Fix:** on a series page, go to that page's ticket (scroll it into view, as "Back to your call" does). Open the busiest series only from other pages.
22. **FAIL · low · Same look (toasts), acceptance l.37** (code: `test-account-modal.tsx:78–94`): the funded toast calls sonner directly instead of `notify()`. Its icon is a generic check, where toasts carry the thing's own mark (`alerts.ts:125–126`); here that is the account's `AccountAvatar`, as on the wallet button. It also never reaches the bell, so once its 10 s pass, nothing records that the account was made and funded. **Fix:** use the account's avatar as its icon, and add a bell entry that opens the account panel.
23. **FAIL · low · Copy** (`tour-hold-1-390-dark.png`, `tour-hold-1-390-light.png`, `tour-2-390-*.png`; `copy/web.ts:35`): "Agents is in this menu:" reads at a glance like a grammar slip, because nothing marks Agents as a name. **Fix:** "Find Agents in this menu: AI agents call rounds and run DeFi jobs, ranked by what they earn." It is the same length and still two lines.

**Notes, not FAILs:**
- Step 2 still leads to the Agents placeholder until S03 (round 1's note). Take its shot again then.
- Next.js's dev tools show "1 Issue" in all twelve `tour-1-*` and `tour-2-*` shots and in none of the `tour-hold-*` shots. It is probably the harness's own marking of the stop slot. Open it once to make sure it isn't the tour (a Base UI or React warning).
- On phones the card has to cover the top of the hero. In `tour-2-390-*.png` its foot leaves the live price's change ("−$121.25") showing without its price. No fix needed.
- Seen in passing, for Markets' own review: these shots still show the full stop note in every card and "Filled by …" cut off in Latest calls. Both predate `733e7df`, which changes them. The Markets shots will show whether it did.

## Round 1's findings, rechecked

| # | Now | Where |
|---|---|---|
| 1 | Closed, PASS. Under 768 px the card says "Agents is in this menu: …" in two lines beside the ringed ≡. Copy nit in #23 | `tour-hold-1-390-*.png`, `tour-2-390-*.png`; `first-run-tour.tsx:168` |
| 2 | Closed, PASS by code. With nothing to resume, the button opens the page of the series the hero leads with, where the ticket is. The series-page case is in #21 | `test-account-modal.tsx:124–128`, `:269–272` |
| 3 | Closed, PASS by code. Ready while the modal is closed: a "Testnet · You're funded" toast with Open, which opens the card. Letting it go or closing it counts as seen. One toast per account. The toast's look is UNKNOWN; #18 and #22 are new | `test-account-modal.tsx:72–95` |
| 4 | Open, FAIL (medium), waiting on Abu | every shot |
| 5 | Closed, PASS by code. Connecting while steps are pending stores the steps shown and clears the rest | `first-run-tour.tsx:125–130` |
| 6 | Closed, PASS. At 390 the card spans x 16–374, so no slivers show at its sides. #19 is the same kind of fault at 1024 | `tour-*-390-*.png` |
| 7 | Closed, PASS. The Skip label sits on the text edge: x 163 against 162 at 1440, 78 against 77 at 1024, 34 against 33 at 390 | every shot |
| 8 | Closed, PASS. In dark the card is `surface2`, a clear step above the hero and the series cards | `tour-1-1440-dark.png`, `tour-hold-1-390-dark.png` |
| 9 | Closed, PASS. There are now about 10–14 px between the ring and the card | `tour-hold-1-1440-*.png`, `tour-1-390-*.png` |
| 10 | Closed, PASS by code. `data-tour="call"` is only on the live buttons' row, and a MutationObserver hides the card and ring while the row shows a stop, then brings them back. The side effect is #20 | `side-buttons.tsx:41–66`; `first-run-tour.tsx:134–154` |
| 11 | Closed, PASS by code. The ID is in `font-mono` | `test-account-modal.tsx:296` |
| 12 | Closed, PASS by code. A 2 px accent line drains along the account box over 8 s. It and the timer pause together under the pointer or keyboard focus, and with reduced motion there is neither line nor timer. Look UNKNOWN | `test-account-modal.tsx:252–266`, `:316–325` |
| 13 | Closed, PASS by code. A failed read with no data shows "Couldn't read your account" with Retry | `test-account-modal.tsx:297–302` |
| 14 | Closed, PASS by code. `motionBehavior()` covers the tour's and the ticket's scrolls, and nothing else in `apps/web/src` asks for a smooth scroll. The charts' own motion isn't checked here | `use-media-query.ts:24–30`; `first-run-tour.tsx:161`; `ticket.tsx:78` |
| 15 | Closed, PASS. During the hold "Agents compete here" shows alone with no step count, and "Call a round" is left unseen for a later visit | `tour-hold-1-*.png` (all six); `first-run-tour.tsx:104–123` |
| 16 | Closed, PASS. Both files have a row: Base UI Popover against react-joyride, driver.js and shepherd.js, with the reason | `DESIGN.md` l.28; `components.md` l.10 |
| 17 | Closed, PASS. "Talk to it" is 84 characters | `copy/web.ts:39` |

## Rubric

| Line | Result | Shot |
|---|---|---|
| Design quality (x2) | PASS. The same calm dropdown card at every width and in both themes, with a `surface2` step in dark and one pink action. The ring follows each control's own corners: a rounded rectangle on the tab, a circle on ≡ | `tour-hold-1-1440-dark.png`, `tour-hold-1-390-light.png`, `tour-2-1024-light.png` |
| Originality (x2) | PASS. It points at the real controls in place, and the pick is now recorded against the tour libraries (#16 closed) | `tour-2-1440-*.png` |
| Craft | FAIL: #4 (medium, carried) and #19 (low). Checked at 390, 1024 and 1440, light and dark; 1280 UNKNOWN, not shot | `tour-hold-1-1024-*.png`, `tour-2-1024-*.png` |
| Functionality | FAIL #20 (low). #1 and #2 are closed | code |
| Every state has a shot | UNKNOWN: the funded card in every state, its toast, and step 1 on live Up/Down are not shot. 1024 is now shot | — |
| A "can't" says why and links the fix | PASS: the hero's hold note, with See why | `tour-hold-1-1440-*.png` |
| Offline said before the wall | n/a | — |
| A result offers the next action | FAIL #21 (low) | code |
| Did something: what, where, next; its toast | FAIL #18 (medium), #22 (low). The toast exists and opens the card (#3 closed) | code |
| Waiting item on top | PASS: the card sits above the page, with Skip and Next or Done in one row | `tour-1-390-light.png` |
| First-time element: one short tip, once | PASS: one card per thing, two lines on phones and three at 320 px; "once" now holds through a connection (#5 closed) | `tour-*-390-*.png`, `tour-2-1440-*.png` |
| Anyone else in the moment | n/a | — |
| Reachable; mentions linked | PASS at every width: the ringed tab, or the ringed menu with the card saying Agents is in it | `tour-2-1024-*.png`, `tour-hold-1-390-*.png` |
| Same words | PASS: "call", "round" and "Agents" match the nav and Markets. #23 is a wording nit | `tour-hold-1-390-*.png` |
| Too much text | PASS: step bodies are three lines at 320 px and two at 390. "Talk to it" is down to 84 characters | `tour-1-1024-*.png`, `tour-1-390-*.png` |
| Same components; hand-rolled; fake marks; default type; default colour; pills; centring; decoration; copy tells | PASS: the Base UI Popover from the kit, the locked Inter 485/535, one pink fill, no gradients, blobs or tells | all |
| Motion with no job | PASS by code: the drain line counts down the auto-continue and stops with reduced motion, and scrolls jump under reduced motion. #20 is a behaviour finding, not this line | code |

## Acceptance

| Item | Result |
|---|---|
| l.45 Tour step "Call a round" | The card PASSES at 390, 1024 and 1440 in both themes (`tour-1-*.png`). Stepping aside while Up and Down don't take calls PASSES by code, with #20 as its side effect. On live Up/Down it is UNKNOWN, because the House is holding |
| l.45 "Agents compete here", pointing at the Agents tab | PASS at every width. At 1024 and 1440 it rings the tab (`tour-2-1024-*.png`, `tour-2-1440-*.png`, `tour-hold-1-1440-*.png`); at 390 it rings the menu and says Agents is in it (`tour-hold-1-390-*.png`, `tour-2-390-*.png`). See #19 and #23 |
| l.45 "Talk to it" joins with voice in S07 | Not this stage. The copy is trimmed (#17 closed) |
| l.45 Skip | PASS: on every step in every shot, with its label on the text edge |
| l.45 Once | PASS by code. Done, Skip, Escape, a click elsewhere and now connecting all store what was seen. A step whose thing isn't on screen waits for a later visit (`tour-hold-1-*.png`) |
| l.45 "You're funded" for 8 s with account and balances | Behaviour PASSES by code: 8 s with a draining line that pauses, no timer with reduced motion, the `0.0.x` in Geist Mono, balances with logos, and Retry when the read fails. Look UNKNOWN until the test funder is in place |
| l.45 then the action that started it continues | PASS by code from a ticket ("Back to your call"), from Markets (the lead series' page) and when ready while the modal was closed (toast, then the card). FAIL #21 on a series page with nothing to resume. FAIL #18 on the toast's words when USDC is missing |
| l.14 Journey 1: Up → test account → funded → review | PASS by code; the walk is UNKNOWN until the test funder is in place |
| web.md l.86, money.md l.22 | As the l.45 rows above |

**Overall: FAIL.** No high findings. Two mediums: #18, which is new, and #4, carried and waiting on Abu. Five new lows (#19–#23). Round 1's #1–#3 and #5–#17 are closed.

This is round 2 and FAILs remain. The builder keeps fixing #18–#23 (and #4 once Abu decides) and lists whatever is left in the S02 stage report with these shots. These would settle the UNKNOWNs:
- step 1 on live Up/Down after the House refill, at 390, 1024 and 1440, light and dark, which also checks the second point under #19;
- the 1280 width;
- the funded card (both button labels, balances loading, "Couldn't read" with Retry, USDC missing, the drain line) and its toast, once the test funder is in place;
- the journey 1 walk from Up to the review.
