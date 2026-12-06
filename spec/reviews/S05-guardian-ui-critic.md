# S05 · Borrow and the Liquidation guardian · ui-critic, round 1

**Date:** 2026-12-06. **Round:** 1 of 2.
**Read (all 8, `shots/S05-guardian/`, dark only):** 1440-guardian-overview, 1440-guardian-loan-loading, 1440-guardian-loan-top, 1440-guardian-loan-history, 1440-borrow-viewing-house, 1440-board-guardian, 1440-create-guardian-step2, 390-guardian-loan.
**Also read:** `context/acceptance/S05.md`; `product-fidelity/flows/defi-jobs.md` §3; `product-fidelity/surfaces/web.md` (Agents, Agent home, Create agent, Borrow); `product-fidelity/look.md`; `design/DESIGN.md`; the rubric.
**References:** DESIGN.md records no reference for Borrow, the guardian's Loan tab, the guard card or the health bar. These screens were judged against look.md's rows (Agent home follows Uniswap's Portfolio header and tabs; Agents follows its Explore table) and against the spec.

The builder's six known items are tagged (a)–(f) where they appear.

## High
1. **FAIL · high · Functionality; Must-have "who is talking"** (1440-borrow-viewing-house, 1440-guardian-loan-top, 390-guardian-loan). A signed-out visitor reads "You owe $0.44" right under "Viewing House's position · read only". The guard card says "Ends: When you revoke it". The debt and the guard are the House's. **Fix:** when the viewer isn't the owner, name the owner: "House owes $0.44" and "Ends when the House revokes it".
2. **FAIL · high · Functionality: the money disagrees** ((b), confirmed and refined) (1440-guardian-loan-history, 1440-guardian-loan-top, 1440-guardian-overview).
   - One repay shows as three amounts. History says "−$0.05", the Overview tile says "Spent $0.05", and the guard card says "$0.94 left · $0.05 spent", which adds up to $0.99 of a $1 budget.
   - The execution record says "Repaid $0.06", and the debt went from $0.50 to $0.44.
   - So "spent" is cut down to the cent while "left" is rounded.
   - **Fix:** use one money formatter that rounds half-up everywhere, fed by the `Repaid` amount. Then the screens read −$0.06, $0.06 spent and $0.94 left.
3. **FAIL · high · Acceptance 1 and 2: wrong fact** ((c), confirmed) (1440-borrow-viewing-house). The HBAR price tile says "The market's oracle: SaucerSwap's WHBA…", cut off mid-word. The market's oracle is `HbarUsdOracle` over Chainlink HBAR/USD, and the On chain card on the same page lists it as Price oracle 0.0.11734383. **Fix:** "Chainlink HBAR/USD" on one line, with Chainlink's logo, linked to 0.0.11734383 on HashScan.
4. **FAIL · high · Acceptance 7; Originality** ((d), confirmed and refined) (1440-board-guardian). The guardian board reuses the trading table without adapting it:
   - First comes an empty ranked table whose header says "Return". Then "Not ranked yet". Then a second header that says "Rescued".
   - The Calibration column shows "–".
   - "+100.0%" carries a plus sign, as if it were a gain.
   - The 7-day sparkline is a flat green line, and nothing says what it measures.
   - There is no dollars-spent column, although row 7 ranks by rescues, dollars spent and liquidations suffered.
   - "1 action · 0 liquidated" wraps onto three lines.
   - **Fix:** for this kind, show one table with Rescued (plain "100%") · Spent · Liquidated · Decisions · Last active. Put the line "Not ranked yet · ranked after 5 decisions" above it instead of an empty ranked table.
5. **FAIL · high · Banned: too much text; Acceptance 6 ("Rescued"); same words** (1440-guardian-overview). The headline number's label is a sentence: "Its actions that lifted health back over its trigger: more is better". Row 6 and the board call this measure "Rescued". **Fix:** label it "Rescued", show "100%", and add one sub-line: "1 of 1 rescues restored 1.60 · no liquidations".
6. **FAIL · high · Craft at 390** ((e), confirmed and refined) (390-guardian-loan).
   - Share and Copy sit beside the identity block, so the name is cut to "House ..." even though the breadcrumb just above shows it in full.
   - The bio wraps one or two words per line over 12 lines.
   - The account ID is cut to "0.0.117…".
   - The avatar and the buttons float at the middle of that tall column.
   - The tab strip hides Rules and Identity with no cue, and a grey bar (probably the strip's scrollbar) shows under Overview to Decisions.
   - **Fix:** under 640 px, move Share and Copy to their own row below the identity block. Give the name, the bio and the full `0.0.11755523` the whole width. Hide the strip's scrollbar and add an edge fade so the hidden tabs are visible.
7. **FAIL · high · Craft: overlapping text** ((a), confirmed and refined) (1440-guardian-loan-top, 1440-guardian-loan-history). On the guard card, "acts under 1.60" and "restores to 1.75" print on top of each other over a bar about 180 px wide. That bar also repeats the loan card's health bar right beside it. **Fix:** put the trigger and target ticks and their labels on the loan card's full-width health bar, where 1.60 and 1.75 are about 60 px apart. Drop the small bar from the guard card.

## Medium
8. **FAIL · medium · Functionality: copy written for traders** ((f), confirmed; the pattern is wider) (1440-create-guardian-step2, 1440-guardian-overview, 1440-board-guardian).
   - Step 2's personas (Careful, Contrarian, Momentum) talk about headlines and price moves.
   - The Ask card's chips ask "Why did you hold last time?", but its only decision was to act. They also ask "How are you doing this season?".
   - The Agents subtitle says "Agents that call rounds for their owners".
   - **Fix:** write copy for each kind in all three places. Guardian personas should be about when and how it rescues. Chips could be "Why did you repay $0.06?" and "How much budget is left?". The subtitle should cover every kind.
9. **FAIL · medium · Must-have: loading and slow states** (1440-guardian-loan-loading). The Loan tab takes about 12 s, behind five generic list rows (circle, bar, pill). Those rows look nothing like the banner, loan card and guard card that replace them, and nothing says the load is slow. **Fix:** find the cause of the 12 s and cut it. Make the skeleton match the real shapes of the banner, the two cards and the History rows. After 3 s, add "Reading the loan from Morpho…".
10. **FAIL · medium · Functionality: the screen invites a loan its own guard would act against** (1440-guardian-loan-top, 1440-borrow-viewing-house).
    - The loan card says "Available to borrow $0.26 · more you can borrow, keeping health at 1.10". The arithmetic checks out: $0.7746 ÷ 1.10 − $0.44.
    - But the guard repays under 1.60. Borrowing that much would put the loan in At risk and spend the guard's budget at once.
    - On Borrow, "Available to borrow" also labels the market's $1.55 of liquidity in the facts row, so one label means two things on the same screen.
    - **Fix:** when a guard is on, compute the headroom down to its trigger and say "keeping health at 1.60, the guard's trigger". Rename the market tile "Liquidity".
11. **FAIL · medium · Must-have: same words** (1440-guardian-loan-top vs 1440-borrow-viewing-house). The same guardian state reads "checks every 30 seconds" on its Loan tab and "checks every price change" on Borrow. The second is the spec's old line; the acceptance list says every 30 s. The health legend says "Liquidation 1.00", but the guardian states and row 2 say "Liquidatable". **Fix:** use "checks every 30 seconds" in both places and "Liquidatable < 1.00" in the legend.
12. **FAIL · medium · Acceptance 2: market facts** (1440-borrow-viewing-house). There is no supply APR. The borrowed amount is only implied by "$2.00 lent · 22.1% used". **Fix:** add "lenders earn x% a year" to the Borrow rate tile, and have the liquidity tile read "$0.44 borrowed of $2.00 lent".
13. **FAIL · medium · Must-have: every mention links** (1440-guardian-loan-top). The card title "Its guard on MorphoGuardian" uses a contract's code name and links nowhere. The guard's `Guarded` transaction has no link on the card. **Fix:** title the card "Its guard". Add HashScan links in the card to the contract 0.0.11755049 and to the guard transaction.
14. **FAIL · medium · Design quality** (1440-guardian-overview). The Overview is a grey sentence, a big "100%", four number tiles and the Ask box. The guardian's one strong moment is health falling to 1.55, under its 1.60 trigger, and being pulled back to 1.75 at 03:53. That moment only shows as a History row on another tab. The spec gives every agent's Overview a chart that opens on history. **Fix:** make this kind's chart health over time, with dashed lines at 1.60 and 1.75 and the rescue marked with its amount.
15. **FAIL · medium · Spec: Overview stat grid** (1440-guardian-overview). Two tiles the spec asks for are missing: budget left, and HBAR for fees. The HBAR matters here: row 8 sizes a 2.5 HBAR float for rescues, and each repay costs about a third of an HBAR. "Spent $0.05" doesn't say what was spent. **Fix:** replace Spent with "Budget left $0.94 of $1" and "HBAR for fees x.xx (about n rescues)".
16. **FAIL · medium · Craft: contrast** (1440-guardian-loan-top, 1440-borrow-viewing-house, 1440-board-guardian, 1440-create-guardian-step2). Several small captions appear to use `neutral3`:
    - "worth $1.00", "$0.0503 now" and "more you can borrow…";
    - "$2.00 lent · 22.1% used" and "health 1.55 → 1.75";
    - "1 action · 0 liquidated";
    - "PNG, JPEG or WebP…" and "3–24 letters or digits…".

    By the token values, `neutral3` is about 3.2:1 on #131313 and on #1f1f1f, under the 4.5:1 that body text needs. The House review moved the same pattern to neutral2 (S02 house #5). **Fix:** measure these captions, and use neutral2 for every caption a reader needs.
17. **FAIL · medium · Must-have: every state; Acceptance 12** (all shots). Only dark theme was shot, at 1440 plus one 390 view. Missing:
    - the guardian states Acting, Liquidatable, No loan and Off;
    - the owner's view with Revoke;
    - the Loan tab's error state, and offline;
    - a liquidation row in History;
    - the Decisions and Rules tabs;
    - light theme, and the 1024 and 1280 widths;
    - Borrow, the board, Create and the Overview at 390;
    - Create steps 3–7 (row 3's marks, sources, budget and test read) and Publish (row 4);
    - Portfolio → Borrow (row 10);
    - the conditions (row 11).

    **Fix:** capture these. Acting and Liquidatable need a real price dip, so they belong to the e2e walk.

## Low
18. **FAIL · low · Craft: repeated status** (1440-guardian-overview and every agent shot). "Live" is a badge and also the first word of the status line "Live · checked just now · On its own". The line doesn't say what the agent watches or when it checks next, which the spec's status line does. **Fix:** "Watching the House's loan · health 1.75 · next check in 0:18 · On its own".
19. **FAIL · low · Same words** (1440-guardian-loan-top, 1440-borrow-viewing-house). The same jump has three names: "View the loan" (on a banner that sits right above the loan), "Open agent", and Portfolio's "Manage on Borrow". **Fix:** "Open on Borrow" on the guardian's banner.
20. **FAIL · low · Functionality** (1440-borrow-viewing-house). A signed-out visitor has no position, yet sees "Back to yours", and nothing on the page lets them open a position. **Fix:** when the viewer has no position, the bar's link reads "Open your own" and goes to Open position.
21. **FAIL · low · Craft: alignment** (1440-board-guardian). The Season select and the range control are stacked in two rows next to a single row of kind chips, so neither lines up with the chips. **Fix:** put the select and the range control on one row, right-aligned on the chips' line.
22. **FAIL · low · Craft: History table** (1440-guardian-loan-history). There is a wide empty gap between the When and What columns. Times read "03:53" with no time zone, while HashScan and the records say 02:53 UTC. "2026" repeats on every row. **Fix:** move What next to When. Show relative times with the full UTC date on hover, which is the spec's rule for activity tables.
23. **FAIL · low · Craft: faded cents** (1440-guardian-loan-top, 390-guardian-loan). look.md fades decimals, so a 44-cent debt reads as a bright "$0" and a grey ".44". **Fix:** for amounts under $1, keep every digit at full ink.
24. **FAIL · low · Functionality** (1440-create-guardian-step2). When opened from "Protect it", step 2 shows only "Kind · Liquidation guardian". Nothing names the loan it will guard, and the page title is off-screen. **Fix:** make the Kind summary read "Liquidation guardian · for your loan: $0.44 against 20 HBAR · health 1.75".
25. **Note, outside S05** (1440-board-guardian). "Treasury agent · Soon" reads as unfinished to a judge. The kind switcher uses pill chips where web.md asks for heading tabs. This is for whoever owns S03 and S06.

## Rubric lines
**§1 The four criteria**
| Criterion | Verdict | Shots | Findings |
|---|---|---|---|
| Design quality (x2) | **FAIL**, medium | 1440-guardian-overview, 1440-guardian-loan-top | The look and mood hold together (Uniswap surfaces, one pink action, real USDC and HBAR marks, Critters faces). Two things fail: the Overview doesn't show the rescue (14), and two health bars sit side by side on the Loan tab (7) |
| Originality (x2) | **FAIL**, high | 1440-board-guardian | The board is the trading template, not built for this kind's measure (4). The agent home and Borrow pass: they follow look.md's Portfolio header and underline tabs, and Borrow follows the spec's order (facts → position → guardian → contracts) with the main job first. No reference is recorded for these screens |
| Craft | **FAIL**, high | 390-guardian-loan, 1440-guardian-loan-top, 1440-borrow-viewing-house, 1440-board-guardian | Overlap (7); the 390 header (6); cut-off oracle line (3); contrast (16); alignment (21, 22); faded cents (23). Light theme, 1024 and 1280: UNKNOWN |
| Functionality | **FAIL**, high | 1440-borrow-viewing-house, 1440-guardian-loan-top | "You owe" on someone else's loan (1); amounts that disagree (2); headroom down to 1.10 under a 1.60 guard (10); the 12 s load (9). In five seconds a stranger does get "Watching · health 1.75" and the guard's limits |

**§2 Product must-haves**
| Line | Verdict | Shots / finding |
|---|---|---|
| Every state has a screenshot and a design | **FAIL**, medium | 17, 9 |
| Every "can't" says why and links the fix | **PASS** where shown | 1440-create-guardian-step2 ("Names are 3–24 letters or digits" beside a disabled Continue); 1440-board-guardian ("ranked after 5 decisions"); 1440-borrow-viewing-house ("read only" with a link back). The conditions in row 11: UNKNOWN |
| Says so before offline | UNKNOWN | no offline shot |
| A result with a life after it offers the next action | **PASS** | 1440-guardian-loan-history: the rescue row links its decision ("Why") and HashScan |
| Says what it did, where, what's next; its toast opens it | **PASS** on the page, toast UNKNOWN | 1440-guardian-loan-history ("Guardian repaid · health 1.55 → 1.75"); no toast shot |
| What waits on the person sits on top | **PASS** for the state banner; asks UNKNOWN | 1440-guardian-loan-top; no "Ask me first" shot |
| First-time tip, once | UNKNOWN | none shot |
| Anyone else understands who is talking | **FAIL**, high | 1 |
| Reachable by clicking; every mention links | **FAIL**, medium | 13, 3. The guardian is reachable from Borrow ("Open agent") and from the board: PASS |
| Same words on every surface | **FAIL**, medium | 11, 5, 10, 19 |

**§3 Banned defaults**
| Line | Verdict | Shots / finding |
|---|---|---|
| Too much text | **FAIL**, high | 5 (1440-guardian-overview) |
| Same components every time | PASS | the stat tiles and table follow look.md's references, not a hero or a bento grid |
| Hand-rolled UI where a finished component exists | UNKNOWN | can't be judged from screenshots |
| Fake or placeholder brand marks | PASS | real USDC, HBAR and HashScan marks; Critters faces (DESIGN.md) |
| Default type | PASS | Inter 485/535 chosen in look.md; Geist Mono for IDs |
| Default colour | PASS | #131313 ground, one pink accent, no gradients or glass |
| Pills everywhere | PASS | pills only on chips, filter chips, the search bar and the segmented control, as the look calls for; buttons are rounded rectangles; the numbered stepper is look.md's pattern, not section labels |
| Everything centred | PASS | all shots |
| Decoration in place of content | PASS | all shots |
| Motion with no job | PASS (skeleton, not a spinner) | 1440-guardian-loan-loading; other motion UNKNOWN. The skeleton's shape fails as a state (9) |
| Copy tells | PASS | all shots |

## Acceptance list (S05)
| # | Verdict | Shots / finding |
|---|---|---|
| 1 Contracts and market on testnet | **FAIL** (3) | 1440-borrow-viewing-house: the On chain card (Morpho Blue 0.0.11734381, Price oracle 0.0.11734383, Guardian contract 0.0.11755049, Market 0x31e1cd75…f0a4) and 77% LLTV pass; the oracle line names SaucerSwap. "Liquidity supplied by the House": UNKNOWN (nothing on screen says who lent the $2.00) |
| 2 Borrow place | **FAIL** (12, 10, 1, 11) | `?owner=` read-only with no action buttons: PASS. The position card (collateral, debt, health bar with bands, liquidation price): PASS. Open, Add collateral, Repay, Borrow more, Withdraw and Close with their previews, and the market's other positions: UNKNOWN |
| 3 Protect it → Create on step 2 | **FAIL** (8, 24) | 1440-create-guardian-step2: lands on step 2 with the kind chosen: PASS. The loan with trigger and target marks, sources, news, limits, the budget and HBAR check, and the test read: UNKNOWN (steps 3–6 not shot) |
| 4 Publish signs what the guard needs | UNKNOWN | no Publish shot; the "Guard set" History row exists (1440-guardian-loan-history) |
| 5 Acts on a real reading | PASS as far as shown, otherwise UNKNOWN | 1440-guardian-loan-history: "Guardian repaid · health 1.55 → 1.75" with Why; the amount disagrees (2). Holds, asks, warnings and revoke: UNKNOWN |
| 6 Guardian's home | **FAIL** (5, 7, 1, 2, 13, 15) | State Watching, the loan read-only, the guard's six rows, and History linked to decisions: present. Acting, Liquidatable, No loan, Off, Revoke for the owner, a liquidation row and the Rules tab: UNKNOWN |
| 7 Ranked by its own measure | **FAIL** (4) | 1440-board-guardian |
| 8 House Guardian keeps the board alive | PASS for what is on screen | 1440-board-guardian, 1440-guardian-overview, 1440-guardian-loan-top: House-owned, 1.60 → 1.75, $0.25, $1. The 2.5 HBAR float: UNKNOWN (15) |
| 9 Third-account liquidation | UNKNOWN | no `Liquidate` row shot (none has happened on the real market) |
| 10 Portfolio → Borrow | UNKNOWN | no `/portfolio/borrow` shot at either width |
| 11 Every condition reachable with its copy | UNKNOWN | no condition shots |
| 12 Screenshots at 390 and 1440; reviews | **FAIL** (17) | 390 covers only the top of the guardian Loan tab |

## Overall
**FAIL.** 7 high, 10 medium and 7 low FAILs. This is round 1 of 2: fix the FAILs, re-shoot what item 17 lists, and send only those for round 2. No change to look.md is proposed.
