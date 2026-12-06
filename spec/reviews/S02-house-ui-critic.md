# S02 · House page (`/house`) · ui-critic, round 1

**Date:** 2026-12-05. **Read (all 32, `shots/S02-house/`):** house-{390,1024,1440}-{dark,light}; settlements-{390,1024,1440}-{dark,light}; decisions-{390,1024,1440}-{dark,light}; books-past-{390,1024,1440}-dark; books-fees-open-{390,1024,1440}-dark; proof-{390,1024,1440}-dark; mainnet-{390,1440}-dark; x-books-loading-1440-dark, x-books-failed-1440-dark, x-settlements-failed-1440-dark.

## High
1. **FAIL · high · Banned: too much text** (house-1440-dark, house-390-dark). The holding banner has a title and four lines, and lines 1 and 2 repeat the float and the refill. On a phone it fills the first screen above House capital. Every rail card adds a grey explaining sentence, and the stat-grid footnote, the ledger header line and the sub-lines under Calls, Thinking, Net, Settlement fees and HBAR sent add more. Fix: cut the banner to two lines ("Holding new risk · HBAR float 4.52 of 5 needed" / "Since 18:24 · Decision #385 · open calls still settle, pay and sell back"). Drop the card subtitles where the rows already say it. Move the footnote into a hint on "Free to withdraw".
2. **FAIL · high · Acceptance #12, R58** (books-past-1440-dark). Fri 4 Dec reads "Final", but its Record on HCS line says "Waiting to post" and links the topic, not a message. No shot shows a posted daily ledger. Fix: post finished days and link the message by topic and sequence number. If only production posts, capture a past day from the deployed app.
3. **FAIL · high · Functionality: two numbers disagree on one screen** (house-1440-dark). The banner says "HBAR float 4.96" while the House agent card says 4.52 HBAR. The capital line says "−$0.84 today" while Net for the day says −$7.33, and nothing connects the two. A judge checking the money sees both within a minute. Fix: show the live float in the banner, or label it "4.96 at 18:24". Add one line that ties the vault's change to the fees paid from the agent's HBAR.

## Medium
4. **FAIL · Craft at 1024** (house-1024-*, settlements-1024-*).
   - Calls that finished: round names wrap to three lines, the "By us" chip breaks onto two lines, the caller is cut to "0x408b…9…", and "Caller / won" and "For the / House" wrap.
   - Settlements: HBAR rows wrap while ETH rows don't.
   - The stat-grid labels wrap, so the values in a row sit at different heights. Top-ups amounts drop under the ID.
   - Fix: below 1280, stack the rail or use the phone row layout. Keep chips and round names on one line, and bottom-align the stat values.
5. **FAIL · Craft: contrast** (house-1440-light/dark). neutral3 (35% ink) is used for body-sized lines: "Read from the vault…", the footnote, "The vault pays…", "22 swaps", "149.58 HBAR at the start…", "counting outside calls only", "Fixed" and "% of capital". That is about 2.4:1 in light and 3.2:1 in dark, under 4.5:1. Fix: use neutral2 for text a reader needs.
6. **FAIL · Acceptance #12: a HashScan link for every revenue and cost row** (house-1440-dark, books-fees-open-1440-dark). Settlement fees and "22 swaps" have no link. The fee breakdown links only to the account, and "Other · 2 transactions" isn't named. Fix: add expanders with HashScan rows per transaction, and name the fee kinds.
7. **FAIL · Design quality** (house-1440-dark). The ledger is a list card, then a 2×2 grid of uneven cards (Settlement fees half empty), then a wide HCS card, so it doesn't read as one statement. The four groups #12 asks for (trading result, fees received, our funding, costs) aren't named. Fix: make it one list under those four headings. Top-ups, swaps, HBAR sent and settlement fees become rows; the HCS record becomes the footer row.
8. **FAIL · Functionality: phone** (house-390-dark, books-past-390-dark). The tabs start about 2,950 px down, under five rail cards. Fix: put the tabs after the stat grid and the rail cards after the tabs.
9. **FAIL · Copy** (decisions-1440-dark). "Refilled its HBAR · Blocked" and "Traded the pool to the oracle · Blocked" state actions that didn't happen. Fix: "Refill HBAR · Blocked".
10. **FAIL · Must-have: every "can't" says why and links the fix** (house-1440-dark, x-books-failed, x-settlements-failed). The banner gives no "what's next" (who refills it, when new risk resumes). The errors say "didn't load" without a cause. Fix: "Resumes once the float is over 5 HBAR", and name the source that failed.
11. **FAIL · Must-have: every state** (all shots). Missing: page loading, page error, stale NAV ("Not updating · retry"), offline, Decisions loading, failed and empty, Exposure with positions, and the x-states in light. The Ledger skeleton is six plain bars, not shaped like its rows.
12. **FAIL · Acceptance #13, seen from Settlements** (proof-1440-dark, proof-390-dark). The proof shows "Supra · 18:15:00" with no Supra round. Verify's outcome: UNKNOWN.
13. **FAIL · Must-have: every mention links** (settlements-1440-dark, house-1440-dark). Round names in Settlements and in Calls that finished aren't links. "Seeded with $28.00" has no transaction link.

## Low
14. **FAIL · Decision 13** (house-1440-dark). The row reads "Thinking · Decides by written rules…", not "Thinking cost · $0.00 · the House decides by rules, no model". The row is never hidden: PASS.
15. **FAIL · Decision 12.** The tabs are Ledger · Settlements · Decisions; NAV, Limits, Exposure and Agent are always-on sections. All the content is present. Rename the tabs, or amend Decision 12 and D55 to the shipped structure.
16. **FAIL · Same words.** "Ledger" vs "The day's books didn't load"; "Show more" vs "Older"; "Recorded by PriceGate" vs "Prices" in Contracts.
17. **FAIL · Craft** (settlements-1440-*). One "$0.00" is red; zero should be neutral.
18. **WARN.** Decisions has no "Older" control and the tabs show no counts. Times give no zone even though days are UTC, and Settlements has no day headings. In proof-1440 "37 / bps apart" wraps. Contracts show no EVM address. Mainnet could show its planned limits.

## Rubric lines
- **Design quality:** FAIL (7). **Originality:** PASS: it follows look.md's references (identity header, rolling NAV header, 1D/1W/All, two panels, underline tabs, the House face). **Craft:** FAIL (4, 5, 17). **Functionality:** FAIL (3, 8).
- **Must-haves:**
  - FAIL: states (11), "can't" (10), mentions link (13), same words (16).
  - PASS: next action (Proof, HCS and Done links).
  - Not applicable: done for you, waiting on you, first-time tip, the other person.
  - UNKNOWN: offline, and reaching the page by clicking (the product menu, the ticket's house line and the condition fixes aren't shot).
- **Banned defaults:**
  - FAIL: too much text (1).
  - PASS: same components, brand marks (real BTC, ETH, HBAR and HashScan marks), type (approved Inter 485/535 and Geist Mono), colour, pills (only the status badge is one), centring, decoration, copy tells, and skeleton rather than spinner.
  - UNKNOWN: hand-rolled UI, and the rest of motion.

## Acceptance #12 and Decisions 12–14
- **PASS:**
  - account and HBAR over time;
  - NAV chart (1W and All not shot);
  - limits in $ and %;
  - settlements with proofs;
  - breaker state in words;
  - contracts;
  - counterparties marked "By us" or outside;
  - σ and skew changes linked to HCS;
  - no footer;
  - Mainnet copy matches Decision 14.
- **FAIL:** HashScan for every row (6); daily ledger on HCS (2); Decision 12 (15); Decision 13 wording (14).
- **UNKNOWN:** exposure by asset and side (only the empty state is shot); spread and tilt changes; how the page is reached.

No change to look.md is proposed.

**Overall: FAIL.** Round 1; fix 1–17 and re-shoot, adding the missing states.

---

# Round 2

**Date:** 2026-12-05. **Read (all 56, `shots/S02-house-r2/`):** house-{390,1024,1440}-{dark,light}; house-top-{390,1024,1440}-{dark,light}; settlements-{390,1024,1440}-{dark,light}; decisions-{390,1024,1440}-{dark,light}; books-open-{390,1024,1440}-dark; books-past-{390,1024,1440}-dark; proof-{390,1024,1440}-dark; mainnet-{390,1440}-dark; db-down-{390-dark,1440-dark,1440-light}; db-down-settlements-{390-dark,1440-dark,1440-light}; db-down-decisions-{390-dark,1440-dark,1440-light}; x-page-loading-1440-{dark,light}; x-books-loading-1440-{dark,light}; x-books-failed-1440-{dark,light}; x-settlements-failed-1440-{dark,light}; x-offline-1440-{dark,light}, x-offline-390-dark; x-stale-1440-dark.

Not judged: the dev server's "N" badge and its "Issues" pill, and the nav captured mid-page in full-page shots (a capture artefact).

## High
1. **FAIL · high · Acceptance #12, R58** (books-past-1440-dark, -1024-dark, -390-dark). Fri 4 Dec reads "Final" and Record on HCS still says "Waiting to post", linking the topic, not a message. It's open by the builder's own note (the worker posts only in production). Fix: deploy the worker and shoot a posted day from production, with the row linking its message by topic and sequence number.
2. **FAIL · high · Functionality: the money still doesn't add up** (house-1440-dark, house-top-1440-dark). The banner and the agent card now agree (3.88 HBAR): that part is fixed. Still wrong:
   - Capital reads "−$0.84 (2.79%) today", which means $30.11 at the start. The Ledger's Today gives the vault +$1.63 from calls less $0.35 paid to its agent, so +$1.28, which is also what "Seeded $28.00" to $29.27 shows (Fri 4 Dec had no calls). Nothing on the page shows $30.11.
   - The agent's HBAR: 149.58 at the start, plus 55.00 from top-ups and 82.20 bought, less 75.74 sold and 206.06 in fees, gives 4.98. The card says 3.88, so 1.10 HBAR is missing from the books.
   - Fix: work out the capital change over the same UTC day as the Ledger, or name its window if it's different, and make the 1D chart agree. Make the HBAR sum close, or mark the Ledger "as of hh:mm" if it lags the live float.

## Medium
3. **FAIL · medium · Craft: contrast in light** (house-top-1440-light, house-1440-light, decisions-1440-light, settlements-1440-light, x-offline-1440-light). These use the warning tone as text on white or on the warning tint:
   - the banner title "Holding new risk: HBAR float 3.88, needs 5";
   - the header pill;
   - "House agent holding new risk" in Safety checks;
   - the "Blocked" chips.

   DESIGN.md measured that tone at about 4.3:1 and set the rule: neutral1 text, with the tone on the icon only. Fix: in light, use neutral1 text with an amber dot or icon. Dark is fine.
4. **FAIL · medium · Acceptance #12: the counterparty is cut on phones** (books-past-390-dark). The top-up row reads "23:54:53 · Fro…  By us +150.00 HBAR", so the sending account is lost. Fix: on phones, put "From 0.0.6257546" on its own line under the time.
5. **FAIL · medium · Must-have: every state** (round 1 #11, partly fixed). Now shot and good: page loading, offline, stale, books loading and failed and settlements failed in both themes, the database down, the Ledger open, and the Ledger skeleton shaped like its rows. Still missing:
   - Decisions loading, failed and empty;
   - Settlements empty;
   - stale in light;
   - the x-states at 390 (only offline is shot there).

   x-books-loading-\*, x-books-failed-\* and x-settlements-failed-\* were shot before the amber change: the float reads 4.04 and the hold is red in Safety checks, so they don't show the shipped page. Exposure with positions: UNKNOWN (no open calls). Fix: shoot the missing states and re-shoot those x-states.
6. **FAIL · medium · One state, two pictures** (db-down-1440-dark vs db-down-1440-light). With our index down, dark shows the whole Ledger and 90 calls with no age, while light shows "Couldn't read the ledger from our index or the mirror node". If the dark one is the cache, a reader can't tell. Fix: when the index is down, cached books show "as of hh:mm · Retry". Otherwise show the error, the same in both themes.
7. **FAIL · medium · Acceptance #10, "can't" with a fix** (x-stale-1440-dark). "Not updating · last read 2 min ago" has no Retry; #10 asks for "Not updating · retry". Fix: add Retry after the age.
8. **FAIL · medium · Acceptance #13** (proof-1440-dark, proof-1024-dark, proof-390-dark). On the shared sheet:
   - both prices still read "Supra · 18:15:00" with no Supra round;
   - "Archived proof · Not recorded" says neither why nor what Verify checks instead;
   - Verify's outcome: UNKNOWN (not shot).

   Fix: show the Supra round on both prices. Say why the archive is missing and what Verify compares without it.

## Low
9. **FAIL · low · Copy** (decisions-1440-dark). "Refill its HBAR · Blocked" and "Trade the pool to the oracle · Blocked" are right now. "Held new risk · Acted" is the one past tense left. Fix: "Hold new risk · Acted".
10. **FAIL · low · Decisions has no "Show more"** (decisions-\*). The list stops at #385 after 12 rows; older decisions are reachable only through "All on HashScan". Fix: add "Show more" as in the other two lists.
11. **FAIL · low · Craft** (house-top-1440-dark, house-top-390-dark). In the selected range chip, "1D" sits about 8 px above the chip's centre. Fix: centre the label.
12. **FAIL · low · Craft** (books-open-1440-dark). The Settlement fees rows mix "$0.03" and "$0.0022" in one right-aligned column. Fix: use one precision for the column.
13. **FAIL · low · Craft: lines wrap in narrow cards at 1440** (house-1440-dark, proof-1440-dark). "within 30 bps / of Chainlink" wraps in Safety checks, and "37 / bps apart" and "Chainlink at / that second" wrap in the proof. Fix: shorten them ("30 bps from Chainlink") or widen the value column.
14. **FAIL · low · Craft at 1024** (house-1024-dark, settlements-1024-dark). The rail grid leaves holes: Exposure is a third of Limits' height beside it, and Contracts sits alone. Fix: pair the cards by height, or let Contracts span both columns.
15. **FAIL · low · Same words** (db-down-\*). The pill says "Not read yet" while the card says "Couldn't read the vault". Fix: "Couldn't read" in the pill.
16. **FAIL · low · Craft** (db-down-1440-\*). The screen has two Retry buttons in two styles: icon and label in the vault card, small and plain in the Ledger error. Fix: use one Retry style.
17. **FAIL · low · Offline** (x-offline-390-dark, x-offline-1440-\*).
   - Under "You're offline" the capital reads "Read from the vault now".
   - The strip's icon starts about 8 px left of the page's content edge.
   - Fix: freeze the age at the last read while offline, and align the strip to the content edge.
18. **FAIL · low · Loading** (x-page-loading-1440-\*). The skeleton has no banner, stat grid or tabs, so the rail drops about 180 px when the page loads. In light the blocks barely show on white. Fix: add those shapes, with a visible fill in light.
19. **FAIL · low · Colour** (house-1440-\*). The agent's HBAR bar fills red, while the same hold reads amber in the banner, the pill and Safety checks. Fix: use amber for the hold.
20. **FAIL · low · Must-have: every mention links** (house-top-1440-dark). The stat grid's "Seeded $28.00" isn't a link, while "Seeded with $28.00" in Safety checks is. Round names: UNKNOWN, since a still can't show a link (check them in the walk).
21. **FAIL · low · Acceptance #12** (books-past-1440-dark). "Other · 2 transactions" still says nothing about what it is when closed. The open row isn't shot (UNKNOWN). Fix: name the type in the row itself.
22. **WARN (carried).** The tabs show no counts. Times in Settlements and Calls that finished give no zone, and Settlements has no day headings. Contracts show no EVM address. Mainnet could show its planned limits.

## Round 1 findings, rechecked
- **1 PASS** (house-top-1440-dark, house-top-390-dark). The banner is three short lines. Only Safety checks and House agent keep a subtitle. The footnote moved into the hint (its content isn't shot).
- **2 FAIL:** see #1 above.
- **3 partly fixed:** the float PASSES; the rest FAILS (#2).
- **4 PASS** (house-1024-\*, settlements-1024-\*). Rows sit on one line, the chips are whole, and the stat values line up.
- **5 PASS** for grey text. New contrast FAIL: #3.
- **6 PASS** (books-open-1440-dark). Each row opens to its transactions, each fee kind lists its own, and top-ups name the sender.
- **7 PASS** (house-1440-dark). One statement under Trading result, Fees received, Our own funding, Swaps and Costs, then Net and Record on HCS.
- **8 PASS** (house-390-\*). The tabs follow the stat grid, and the rail comes after the records.
- **9 PASS.** One leftover: #9.
- **10 PASS** (x-books-failed-\*, x-settlements-failed-\*, db-down-\*, house-top-1440-dark). The errors name "our index" and "the mirror node". The banner says "Resumes over 5 HBAR, from settlement fees or a top-up".
- **11 partly fixed:** see #5.
- **12 FAIL:** see #8.
- **13 partly fixed:** Seeded in Safety checks PASSES; round names are UNKNOWN (#20).
- **14 PASS:** "Thinking cost · $0.00 · The House decides by rules, no model".
- **15 PASS:** matches Decision 12 as amended.
- **16 PASS:** "Show more" in both tables, and "Prices / PriceGate" in Contracts.
- **17 PASS** (settlements-1440-dark). HBAR 10:10 shows a plain "$0.00".

## Rubric lines
- **Design quality: PASS.** The Ledger now reads as one statement. The identity header, rolling capital, range control, underline tabs and rail follow look.md's references, and the page keeps its mood in both themes.
- **Originality: PASS.**
- **Craft: FAIL** (#3, #4, #11–14, #16).
- **Functionality: FAIL** (#2).
- **Must-haves:**
  - FAIL: states (#5, #6), "can't" (#7, #8), mentions link (#20, low).
  - PASS: offline (the strip shows before anything fails; #17 is low), next action, same words apart from #15.
  - UNKNOWN: reaching the page by clicking (the product menu, the ticket's house line and the conditions' fixes aren't shot).
  - Not applicable: done for you, waiting on you, first-time tip, the other person.
- **Banned defaults:**
  - PASS: too much text, same components, brand marks, type, colour, pills, centring, decoration, copy tells, and a skeleton rather than a spinner.
  - UNKNOWN: hand-rolled UI, and the rest of motion.

## Acceptance #12, #13 and Decisions 12–14
- **PASS:**
  - account and HBAR over time;
  - NAV chart (1D shown; 1W and All not shot);
  - limits in $ and %;
  - settlements with proofs;
  - breaker state in words;
  - contracts;
  - the Ledger keeps apart trading result, fees received, our funding and costs;
  - a HashScan link for every revenue and cost row;
  - counterparties marked "By us" or outside;
  - σ and tilt changes linked to HCS;
  - Decision 12 as amended;
  - Decision 13;
  - Decision 14.
- **FAIL:** the day's ledger posted on HCS (#1); the counterparty on phones (#4); the Supra round in the proof (#8).
- **UNKNOWN:**
  - exposure by asset and side (no open calls);
  - spread and skew changes (none in the list);
  - Verify's outcome;
  - reaching the page from the product menu, the ticket's house line and the conditions' fixes.

No change to look.md is proposed.

**Overall: FAIL.** This is round 2 of 2 and FAILs remain (#1–#21). Keep fixing them, and list the ones left in the S02 stage report with these screenshots. #1 needs the production shot of a posted day.

---

# Round 3

**Date:** 2026-12-05. **Read (all 88, `shots/S02-house-r3/`):**
- house-{390,1024,1440}-{dark,light}; house-top-{390,1024,1440}-{dark,light};
- settlements-{390,1024,1440}-{dark,light}; decisions-{390,1024,1440}-{dark,light};
- books-open-{390,1024,1440}-dark; books-past-{390,1024,1440}-dark; proof-{390,1024,1440}-dark; mainnet-{390,1440}-dark;
- db-down-{390-dark,1440-dark,1440-light}; db-down-settlements-{390-dark,1440-dark,1440-light}; db-down-decisions-{390-dark,1440-dark,1440-light};
- at 390 and 1440 in both themes: x-page-loading, x-books-loading, x-books-failed, x-settlements-empty, x-settlements-failed, x-decisions-empty, x-decisions-failed, x-decisions-more-loading, x-decisions-more-failed, x-offline, x-stale.

**Not judged:**
- the dev server's "N" badge and its "Cache disabled" and "Issues" pills;
- the nav and the phone bottom bar caught mid-page in full-page shots.

**Notes on the shots:**
- The capture browser was on GMT+1: the tables say "GMT+1", not "UTC". Times below are as shown.
- The longest phone shots (books-open-390-dark, house-390-\*) are too small to read row by row. Their rows are judged from the 1024 and 1440 shots of the same state.

## High
1. **FAIL · high · Functionality: the capital headline contradicts the Ledger** (house-top-1440-dark, house-1440-dark, books-past-1440-dark, settlements-1440-dark).
   - **Fixed:** the HBAR side closes exactly (148.48 + 55.00 + 82.20 − 75.74 − 206.12 = 3.82), and the windows are named.
   - **What the Ledger says:** the vault didn't exist at 00:00 UTC today ("Vault's capital $0.00 · Before this vault opened", and Fri 4 Dec opens and closes at $0.00). It was seeded with $28.00 today and holds $29.27 now. Over the past 24 h it is up $29.27, or $1.27 after the seed.
   - **What the headline says:** "▼ $0.84 (2.79%) past 24 h", which puts the vault at $30.11 a day ago.
     - The 1D chart opens on that level too, with no seed and no morning gains in it.
     - Settlements from 17:00 (+0.30, −0.45, −0.27, −0.11, +0.30, −0.27, −0.27) less their fees replay to −$0.83. So both the change and the chart start in the afternoon, not 24 h ago.
   - **The House agent card does the same:**
     - It says "From 149.58 HBAR · past 24 h". Fri 4 Dec shows the agent at 0.00 HBAR until its 150 HBAR top-up at 23:54:53, so 24 h ago it held nothing.
     - With 1W selected it says "From 148.48 HBAR · past week" (x-decisions-empty-1440-\*). That start is later than the 24 h view's.
   - **Fix:**
     - When an account is younger than the window, measure from its first balance and say so ("+$1.27 since seeded 02:10"), with the chart starting at the seed.
     - If the stored history starts later than the account, label the window from that time ("since 16:40"), never "past 24 h".
     - Draw nothing before the first reading.
2. **FAIL · high · Acceptance #12, R58** (books-past-1440-dark, -1024-dark, -390-dark). Fri 4 Dec reads "Final", and Record on HCS still says "Waiting to post", linking the topic rather than a message. The brief says the poster runs only in production. Judged on the shots, though, none shows a posted day. Fix:
   - Shoot a posted day on production, with the row linking its message by sequence number.
   - A finished day that hasn't posted should say when or why ("Posts at 00:05 UTC", or the reason), not wait without a word.
3. **FAIL · high · Banned default: too much text** (proof-1440-dark, proof-1024-dark, proof-390-dark). Both price cards carry the same paragraph: "Our archiver kept no copy of this second. Verify checks PriceGate's record against the settlement instead." That is four lines in each card on desktop and three on phones: eight lines for one fact. Fix:
   - Say it once, in one line under Result: "No archived proof for these seconds · Verify checks PriceGate's records against the settlement".
   - Leave each card's row at "Archived proof · None".

## Medium
4. **FAIL · medium · Acceptance #13: no Supra round** (proof-1440-dark, proof-1024-dark, proof-390-dark). The price headers still read "Supra · 18:15:00" and "Supra · 18:20:00". The only round numbers on the sheet (21522, 21524) sit in the "Chainlink then" rows, so they read as Chainlink's. Fix:
   - Put the Supra round in each header ("Supra round … · 18:15:00").
   - If 21522 is in fact Supra's, move it there and give Chainlink's answer its own round.
5. **FAIL · medium · Acceptance #12: the seed is missing from Our own funding** (house-1440-dark, books-open-1440-dark).
   - The vault was seeded with $28.00 today. In the Ledger it shows only in the closing line, "+$29.27 with $28.00 deposited".
   - Our own funding lists only the agent's top-ups, so the day's largest movement has no row and no HashScan link in the statement.
   - Fix: add "Seeded the vault · +$28.00 · From 0.0.x · By us", with its transaction, under Our own funding on the day it happened.
6. **FAIL · medium · Must-have: every "can't" links its fix** (x-decisions-failed-1440-dark, x-decisions-failed-1440-light, x-books-loading-1440-dark).
   - When the agent's topic can't be read, the House agent card shows "Couldn't read the House agent from the mirror node" in red with no Retry. The Decisions error beside it has Retry, and every other error on the page is neutral text.
   - "USDC · Couldn't read" sits in the same card with no Retry and no cause.
   - In that state, "Seeded with $28.00" in Safety checks loses its HashScan link.
   - Fix: show the card's error as the same neutral row with Retry that the lists use. One Retry on the card covers USDC too.
7. **FAIL · medium · States: blank blocks under an error** (db-down-settlements-390-dark).
   - Under "Couldn't read settled rounds from our index" sit three empty grey blocks, each about 190 px tall, where the rail should be.
   - On the Ledger tab at 390 (db-down-390-dark) and at 1440, the vault's cards step aside and House agent and Contracts follow.
   - Fix: let those cards step aside at 390 on every tab.

## Low
8. **FAIL · low · Craft: lines still wrap, and a number splits from its unit** (house-1440-light, x-books-loading-1440-dark, x-books-failed-1440-\*, proof-1440-dark, proof-1024-dark, books-past-390-dark).
   - In Safety checks at 1440, "HBAR price 3 s old · 35 bps / from Chainlink" wraps whenever the bps has two digits, and so does ETH's at "10 s old".
   - In the proof, "Round 21522 · $1,314.78 · / 37 bps apart" wraps.
   - On phones, the Other fee row reads "1.50 / HBAR".
   - Fix: drop "price" ("HBAR · 3 s old · 35 bps from Chainlink") or let the line run the card's width, and keep every amount and its unit unbreakable.
9. **FAIL · low · Copy** (books-past-1440-dark, -1024-dark, -390-dark). "Other · 2 transactions · consensuscreatetopic, Token association" shows the mirror's raw name beside a readable one. Fix: "Topic created".
10. **FAIL · low · The vault's closing is a cent off, and the agent's USDC never closes** (house-1440-dark).
    - The rows give $28.00 + $1.63 − $0.35 = $29.28, while the closing says $29.27 and "Adds up with the rows above". Fix: show the parts to the precision that makes them close, or say they're rounded.
    - Settlement fees go into the agent's USDC and swaps spend it, but the balances cover only the vault and the agent's HBAR (the card shows $0.06 USDC). Fix: add "House agent's USDC" to the opening and closing balances.
11. **FAIL · low · Times with no zone inside a UTC day** (house-1440-dark, books-open-1440-dark, decisions-1440-dark, house-390-\*).
    - The Ledger says "UTC day" and "At 00:00 UTC", but its rows are in the viewer's GMT+1 with no zone: settlement fees at 17:55:39, top-ups at 18:04:06, "Balances now · 20:33".
    - Decisions' times and the banner's "Since 18:24" carry no zone either.
    - On phones, the list of calls drops the header that names the zone.
    - Fix: name the zone once in the Ledger header ("UTC day · times GMT+1") and in Decisions' header line.
12. **FAIL · low · Offline copy** (x-offline-1440-\*, x-offline-390-\*). "Not updating · last read now" contradicts itself. Fix: give the time of the last read ("last read 20:31").
13. **FAIL · low · Loading** (x-page-loading-1440-\*, x-page-loading-390-\*). The skeleton is now shaped like the page and shows in light. Still:
    - It has no breadcrumb row, so the header drops about 35 px when the page arrives. Fix: add the breadcrumb row.
    - Leaving out the holding banner is fine: it only shows while the House holds.
14. **FAIL · low · States not shot.** Missing:
    - the first load of the Decisions and Settlements tabs (only "Show more" loading is shot);
    - 1280, the narrowest two-panel width.

    UNKNOWN:
    - cached books reading "Couldn't update · Retry" (every db-down-\* shot shows a failed first read);
    - "#385 · Hold new risk" (no shot shows the list after Show more);
    - Exposure with positions.
15. **WARN (carried).**
    - The tabs show no counts.
    - Settlements has no day headings.
    - Contracts show no EVM address.
    - Mainnet could show its planned limits.

## Round 2 findings, rechecked
- **1 FAIL:** see #2.
- **2 partly fixed:**
  - PASS: the agent's HBAR closes exactly, and the windows are named.
  - FAIL: the capital headline and the chart (#1).
  - Low: the cent and the agent's USDC (#10).
- **3 PASS** (house-top-1440-light, decisions-1440-light, x-stale-1440-light, x-offline-1440-light, x-books-failed-1440-light).
  - In light, the banner title, the pill, the hold row, the Blocked chips and the stale age use the dark amber ink. They read clearly on white and on the tint.
  - Dark keeps the bright amber.
- **4 PASS** (books-past-390-dark, books-open-390-dark). "From 0.0.6257546" is on its own line.
- **5 mostly fixed.**
  - Now shot: Decisions empty, failed, loading more and more failed; Settlements empty; stale in light; every x-state at 390 and 1440 in both themes.
  - Still missing: the tabs' first load (#14).
  - UNKNOWN: Exposure with positions.
- **6 PASS** (db-down-1440-dark, db-down-1440-light).
  - Both themes show the same error with Retry.
  - UNKNOWN: the cached "Couldn't update" path (#14).
  - New: #7.
- **7 PASS** (x-stale-\*). "Not updating · last read 2 min ago" now has Retry.
- **8 partly fixed:**
  - PASS: the missing archive now says what Verify checks instead, though it says it twice (#3).
  - FAIL: the Supra round (#4).
  - UNKNOWN: Verify's outcome.
- **9 UNKNOWN.** #385 isn't in any shot (#14).
- **10 PASS** (decisions-\*, x-decisions-more-loading-\*, x-decisions-more-failed-\*). Show more keeps its place with a spinner. A failed page shows the error with Retry under the list.
- **11 PASS** (house-top-\*). "1D" is centred.
- **12 PASS** (books-open-1440-dark). Every fee row has four decimals.
- **13 partly fixed:** see #8.
- **14 PASS** (house-1024-\*, decisions-1024-\*, settlements-1024-\*). Limits, Exposure and Safety checks sit beside House agent and Contracts, and the two columns end within about 60 px of each other.
- **15 PASS** (db-down-\*). The pill says "Couldn't read".
- **16 PASS** for the vault card and every list error: icon and label. The House agent card is the exception (#6).
- **17 partly fixed:**
  - PASS: the strip's icon sits on the content edge.
  - Low: the age (#12).
- **18 partly fixed:** see #13.
- **19 PASS** (house-1440-\*). The agent's HBAR bar is amber in both themes.
- **20 PASS** (house-top-\*). "Seeded $28.00" carries the HashScan mark.
- **21 partly fixed:**
  - PASS: the kinds are named in the row.
  - Low: the raw name (#9).
- **22:**
  - PASS: Calls that finished and Settlements name the zone.
  - Low: the rest of the times (#11).
  - The other items stay WARN (#15).

## Rubric lines
- **Design quality: PASS.** The page is still one statement under the identity header, the rolling capital and the rail. The new amber ink keeps the mood in light.
- **Originality: PASS.**
- **Craft: FAIL** (#7, #8, #9, #13).
- **Functionality: FAIL** (#1).
- **Must-haves:**
  - FAIL:
    - states (#7, #14);
    - "can't" (#6, and the silent "Waiting to post" in #2).
  - PASS:
    - offline: the strip shows before anything fails (#12 is low);
    - next action;
    - mentions link: Seeded, the decisions and the proofs carry HashScan;
    - same words, apart from #9.
  - UNKNOWN:
    - reaching the page by clicking (the product menu, the ticket's house line and the conditions' fixes aren't shot);
    - round names as links (a still can't show it).
  - Not applicable: done for you, waiting on you, first-time tip, the other person.
- **Banned defaults:**
  - FAIL: too much text (#3).
  - PASS: same components, brand marks, type, colour, pills, centring, decoration, copy tells, and skeletons rather than spinners (the only spinner is on "Show more").
  - UNKNOWN: hand-rolled UI, and the rest of motion.

## Acceptance #10, #12, #13 and Decisions 12–14
- **PASS:**
  - #10: stale numbers show their age, then "Not updating" with Retry;
  - account and HBAR over time;
  - limits in $ and %;
  - settlements with proofs;
  - breaker state in words;
  - contracts;
  - counterparties marked "By us";
  - σ and tilt changes linked to HCS;
  - the Chainlink answer labelled as such;
  - the settle transaction;
  - Decisions 12, 13 and 14.
- **FAIL:**
  - NAV chart with history: the 1D change and line start in the afternoon but are labelled the past 24 h (#1);
  - our own funding and its HashScan rows: the seed is missing (#5);
  - the day's ledger posted on HCS (#2);
  - the Supra round in the proof (#4).
- **UNKNOWN:**
  - exposure by asset and side (no open calls);
  - spread and skew changes (none in the list);
  - Verify's outcome, and whether each HashScan link opens the right network;
  - reaching the page from the product menu, the ticket's house line and the conditions' fixes.

No change to look.md is proposed.

**Overall: FAIL.** This is round 3, past the two-round limit, and FAILs remain: #1–#3 high, #4–#7 medium, #8–#14 low. Keep fixing them, and list the ones left in the S02 stage report with these screenshots. #2 and Verify's outcome need the production shots.

---

# Round 4

**Date:** 2026-12-05. **Read (all 79, `shots/S02-house-r4/`):**
- house-{390,1024,1280,1440}-{dark,light}; house-top-{390,1024,1280,1440}-{dark,light};
- settlements-{390,1024,1280,1440}-{dark,light}; decisions-{390,1024,1280,1440}-{dark,light};
- books-open-{390,1024,1280,1440}-dark; books-past-{390,1024,1280,1440}-dark; proof-{390,1024,1280,1440}-dark; mainnet-{390,1440}-dark;
- db-down-{390-dark,1440-dark,1440-light}; db-down-settlements-{390-dark,1440-dark,1440-light}; db-down-decisions-{390-dark,1440-dark,1440-light};
- at 390 and 1440 in both themes: x-settlements-loading, x-decisions-loading;
- at 1440 in both themes: x-page-loading, x-books-loading, x-books-failed, x-settlements-failed, x-offline; plus x-offline-390-dark and x-stale-1440-dark;
- production: prod-books-posted-{390,1440}-dark, prod-proof-verified-{390,1440}-dark.

**Not judged:**
- the dev server's "N" badge and its "Cache disabled" and "Issues" pills;
- the nav and the phone bottom bar caught mid-page in full-page shots.

**Notes on the shots:**
- The local app's capital line starts where the local index's readings start, mid-afternoon, so it reads "since 15:25" to "since 15:33" depending on when the shot was taken. Production's line starts at 01:20 UTC, 13 minutes after the seed. Both name the time the line starts.
- x-books-loading-1440-\* and x-books-failed-1440-\* are 900 px viewport captures that end above the tabs. They show the normal page, not the Ledger's loading or failed state.
- The longest phone shots (books-open-390-dark, house-390-\*) are too small to read row by row. At 390 only layout is judged; rows are judged from the 1024–1440 shots of the same state.

## High
None.

## Medium
1. **FAIL · medium · Craft at 1280: the nav's search covers "Treasury"** (house-top-1280-dark, house-top-1280-light, house-1280-\*, settlements-1280-\*, decisions-1280-\*, books-past-1280-dark, proof-1280-dark).
   - At 1280 the search pill sits on top of the last nav link, which reads "Tre".
   - 1280 is the rubric's desktop width. The nav is shared, so every page shows this.
   - At 1440 both fit, and at 1024 the search is already an icon.
   - Fix: collapse the search to its icon below the width where the links and the full pill both fit, or narrow the pill there.

## Low
2. **FAIL · low · The agent's USDC closing is a cent off but says it adds up** (house-1440-\*, house-1280-\*, house-1024-\*, books-open-1440-dark).
   - The rows give $0.00 + $0.35 − $3.57 + $3.29 = $0.07. The closing reads $0.06 with "Adds up with the rows above".
   - The vault's closing gets the rounding note in this case. The USDC row only compares base units (`usdcNote` in books.tsx).
   - Fix: test the USDC row's cents on screen the same way, and use "…before each drops its fraction of a cent" when they differ.
3. **FAIL · low · Craft at 390: notes squeezed into narrow columns** (house-390-dark, house-390-light, books-past-390-dark, prod-books-posted-390-dark).
   - The vault's closing note, "Adds up with the rows above, before each drops its fraction of a cent", wraps to four or five lines beside "+$29.27 with $28.00 deposited".
   - "Trading result less costs · costs come out of the agent's HBAR, not the vault" wraps to three lines beside "Outside calls only: −$0.07".
   - Fix: on phones, put the right-hand sub-line under the value, or let the note run the row's full width.
4. **FAIL · low · States: the Settlements skeleton is plain bars** (x-settlements-loading-1440-dark, -1440-light, -390-dark, -390-light).
   - The first load shows five 40 px grey bars with no column header.
   - A row has an asset mark, a round, a count, a chip, an amount, a time and Proof. At 390 each row is two lines, about 60 px, so the list jumps when it lands.
   - Round 1 #11 fixed the same pattern in the Ledger.
   - Fix: shape the rows like the Ledger's skeleton, keep the column header, and use the phone row's height at 390.
5. **FAIL · low · Craft: an ID cut in the proof sheet** (prod-proof-verified-1440-dark). In the 400 px sheet, "Full proof on HCS · 0.0.1173608…" loses the end of the topic ID and the message number. On phones it fits ("0.0.11736082 #356"). Fix: shorten the label to "On HCS", or give the ID its own line, so the ID and sequence show whole.
6. **FAIL · low · Copy: a reason that doesn't parse** (decisions-\*, every width and theme). "The pool is off the oracle, but trading it back is smaller than the trade's gas is worth: it leaves the pool until the gap is worth a trade" shows three times on the first page. The text is the House agent's own record (`packages/agents/src/house/pool.ts`). Fix there, for new records: "The pool is off the oracle, but trading it back would gain less than its gas: it waits until the gap is worth a trade".
7. **FAIL · low · Copy on the House's first day** (books-past-1440-dark, -1280-dark, -1024-dark, -390-dark, prod-books-posted-\*).
   - The opening reads "House agent's HBAR · At 00:00 UTC · 0.00 HBAR", but the account was made at 22:54 UTC that day: the card says "since 4 Dec 22:54" in production. The vault row just above says "Before this vault opened". Fix: "Before this account opened".
   - The empty calls read "No calls finished on this day · Rounds still ran: their costs are above". On 4 Dec no round ran: the vault opened on 5 Dec, and the costs above are a topic creation, a token association and one transfer. Fix: drop the second line on a day with no settled rounds.
8. **FAIL · low · Times with no zone outside the Ledger and Decisions** (house-top-1440-dark, house-1440-\*, proof-1440-dark, proof-1280-dark, proof-1024-dark, proof-390-dark).
   - The capital's "since 15:32", the agent card's "since 4 Dec 23:54", and the proof sheet's "ETH 18:15–18:20" and "Supra · 18:15:00" are in GMT+1 with no zone.
   - The same round reads 17:15 in production's UTC browser. Its Supra round, 1796490900000, is 17:15:00 UTC in milliseconds.
   - Above the tabs, only the hold banner names the zone, and it shows only while the House holds.
   - Fix: name the zone once on the capital's line and once on the proof sheet's title line ("· times GMT+1"), and drop it in a UTC browser as the Ledger does.
9. **FAIL · low · States not shot, or not visible in the shot.**
   - No shot shows the House agent card failing or part-read, so round 3 #6's fix isn't seen: x-decisions-failed wasn't re-shot. The code has the neutral row with Retry (rail.tsx).
   - "Seeded with $28.00" linking to the vault's page when deposits can't be read: not shot.
   - The titled rail cards while the vault loads: not caught. The page skeleton's rail is still two bare blocks (x-page-loading-1440-\*).
   - The Ledger's loading and failed states: x-books-loading-1440-\* and x-books-failed-1440-\* end above the tabs. Shoot them full-page or scrolled to the Ledger.
   - 1W and All: no shot has them selected. In the code (`overLabel`, model.ts:23), All says "since it opened" wherever its line starts. On the local index that line starts mid-afternoon, 13 hours after the 02:07:32 seed and after the morning's calls, so it would claim the change since opening. Shoot both ranges on the local app and on production.
   - Still UNKNOWN from round 3: cached books with "Couldn't update · Retry"; "#385 · Hold new risk" after Show more; Exposure with positions.
10. **WARN.**
    - The Supra round prints as a 13-digit number that is the second in milliseconds ("round 1796490900000"). It meets #13. Setting it in Geist Mono like the other IDs would make it read as an ID, not noise.
    - On Fri 4 Dec the disabled back arrow sits in a filled circle that looks active (books-past-1280-dark, -1440-dark). It is probably the pointer's hover; check it in the walk.
    - Carried: the tabs show no counts; Settlements has no day headings; Contracts show no EVM address; Mainnet could show its planned limits.

## Round 3 findings, rechecked
- **1 PASS** (house-top-\*, prod-books-posted-1440-dark, -390-dark).
  - The change and the chart name where the line starts. On the local app it reads "▼ $0.84 since 15:32", because the local index's readings begin mid-afternoon. In production it reads "▲ $1.28 since 01:20", 13 minutes after the seed, and the line includes the morning's rise.
  - The House agent card reads "From 150.00 HBAR · since 4 Dec 23:54". That matches the Ledger, where the account was made with 150 HBAR at 23:54:53.
  - The Ledger's back arrow stops at Fri 4 Dec.
  - UNKNOWN: 1W and All (#9).
- **2 PASS** (prod-books-posted-1440-dark, -390-dark, books-past-\*, house-1440-\*).
  - Production's Fri 4 Dec ends with "Record on HCS · 0.0.11736078 · #412".
  - Locally, today reads "Posts at 00:10 UTC, once the day has settled". A finished day reads "Not posted yet · the House agent posts finished days every 5 minutes".
- **3 PASS** (proof-\*). The archive note is said once, under Result, in two lines. Each card reads "Archived proof · Not kept".
- **4 PASS** (proof-\*, prod-proof-verified-\*). The headers read "Supra · 18:15:00 · round 1796490900000". Chainlink's line reads "#21522 · $1,314.78 · 37 bps apart". The round's format is a WARN (#10).
- **5 PASS** (books-open-1440-dark, -1280-dark, -1024-dark). "Seeded the vault · 1 deposit · all from us · +$28.00" opens to "02:07:32 · From 0.0.6257546 · By us · +$28.00", with its HashScan mark.
- **6 UNKNOWN.** No shot shows the card failing (#9).
- **7 PASS** (db-down-settlements-390-dark, db-down-390-dark). Under the error, House agent and Contracts follow, with no grey blocks. UNKNOWN: the titled cards while the vault loads (#9).
- **8 PASS** (house-1440-\*, house-1280-\*, proof-1440-dark, books-past-390-dark). "HBAR · 7 s old · 14 bps from Chainlink" holds one line at 1280 and 1440, and so does the proof's Chainlink line. "1.50 HBAR" stays together on phones.
- **9 PASS** (books-past-\*). The row reads "2 transactions · Topic created, Token association".
- **10 partly fixed.**
  - PASS: the vault's closing says "…before each drops its fraction of a cent", and the agent's USDC now opens and closes.
  - FAIL: the USDC closing's cent (#2), and the note's wrap at 390 (#3).
- **11 PASS** (house-1440-\*, decisions-\*, prod-books-posted-1440-dark).
  - The Ledger reads "UTC day · times GMT+1", or just "UTC day" in UTC.
  - Decisions reads "… · times GMT+1".
  - The banner reads "Since 18:24 GMT+1", or "Since 17:24 UTC" in production.
  - What's left: #8.
- **12 PASS** (x-offline-1440-\*, x-offline-390-dark, x-stale-1440-dark). "Not updating · last read 21:24"; stale adds Retry.
- **13 PASS** (x-page-loading-1440-\*). The skeleton carries the breadcrumb.
- **14 partly fixed.**
  - PASS: every tab at 1280 in both themes; the Decisions first load, whose list arrives with the page.
  - FAIL: the Settlements skeleton (#4).
  - UNKNOWN: #9.
- **15 WARN, carried** (#10).

## Rubric lines
- **Design quality: PASS.** The page reads as one statement under the identity header, the rolling capital and the rail, at 1280 too, and it keeps its mood in both themes. It is not weaker than look.md's references: token details' two panels, the portfolio header with underline tabs, and the value chart with its range control.
- **Originality: PASS.**
- **Craft: FAIL** (#1 medium; #2, #3, #5 low).
- **Functionality: PASS.** In five seconds a reader sees the capital, the hold with its reason, and where the money came from. The headline, the Ledger and the agent card now agree, apart from the cent in #2.
- **Must-haves:**
  - FAIL: states (#4, #9).
  - PASS:
    - "can't": every error names its source and has Retry; a finished day says when it posts; the hold says how it resumes. The House agent card's own error is UNKNOWN (#9);
    - offline: the strip shows first, with the last read's time;
    - next action: Proof, HCS, Done, Verify again;
    - mentions link: the seed row, Seeded, the decisions, the proofs and the posted record carry HashScan;
    - same words, apart from #7.
  - UNKNOWN: reaching the page by clicking (the product menu, the ticket's house line, the conditions' fixes); round names as links.
  - Not applicable: done for you, waiting on you, first-time tip, the other person.
- **Banned defaults:**
  - PASS: too much text (the archive note is one two-line sentence, and the banner has three short lines), same components, brand marks, type, colour, pills, centring, decoration, copy tells, and skeletons rather than spinners.
  - UNKNOWN: hand-rolled UI, and the rest of motion.

## Acceptance #10, #12, #13 and Decisions 12–14
- **PASS:**
  - #10: stale numbers show their age, then "Not updating · last read 21:25" with Retry (x-stale-1440-dark);
  - account and HBAR over time ("From 150.00 HBAR · since 4 Dec 23:54");
  - NAV chart with history, labelled by where it starts; production's starts at 01:20, after the seed (prod-books-posted-\*);
  - limits in $ and %;
  - settlements with proofs;
  - breaker state in words;
  - contracts;
  - the Ledger keeps apart trading result, fees received, our own funding (now with the seed) and costs;
  - a HashScan link for every revenue and cost row;
  - counterparties marked "By us", with the sending account;
  - the day's ledger posted to the House topic (production, #412);
  - σ and tilt changes linked to HCS;
  - #13: opening and closing price with the second and the Supra round; the settle transaction; the Chainlink answer labelled "Chainlink then";
  - #13: Verify on a settled round reads "Matches Hedera" and names its eight checks: the price in Supra's signed proof, archived on HCS and recorded on chain for each end, settled on chain with these prices, and the result follows from them (prod-proof-verified-\*);
  - Decisions 12, 13 and 14.
- **FAIL:** none.
- **UNKNOWN:**
  - exposure by asset and side (no open calls);
  - spread and skew changes (none in the list);
  - 1W and All (#9);
  - Verify on a round with no positions: Settlements lists only rounds with calls, so this belongs to the series page's walk;
  - Verify where no archive was kept (local);
  - whether each HashScan link opens the right network;
  - reaching the page from the product menu, the ticket's house line and the conditions' fixes.

No change to look.md is proposed.

**Overall: FAIL.** This is round 4, past the two-round limit. No high FAIL remains. #1 is medium (the shared nav at 1280), and #2–#9 are low. Keep fixing them, and list the ones left in the S02 stage report with these screenshots. #9 needs x-decisions-failed re-shot, the 1W and All ranges shot, and the Ledger's x-states shot full-page.

---

# Round 5

**Date:** 2026-12-05. **Read (all 89, `shots/S02-house-r5/`):**
- house-{390,1024,1280,1440}-{dark,light}; house-top-{390,1024,1280,1440}-{dark,light};
- settlements-{390,1024,1280,1440}-{dark,light}; decisions-{390,1024,1280,1440}-{dark,light};
- books-open-{390,1024,1280,1440}-dark; books-past-{390,1024,1280,1440}-dark; proof-{390,1024,1280,1440}-dark; mainnet-{390,1440}-dark;
- ledger-today-{390,1440}-{dark,light}; ledger-past-{390,1440}-{dark,light};
- at 390 and 1440 in both themes: x-settlements-loading, x-decisions-loading;
- at 1440-dark and 390-light: x-books-loading, x-books-failed, capital-1W, capital-All, x-agent-failed, x-agent-part, db-loading;
- db-down-{390-dark,1440-dark,1440-light}; db-down-settlements-{390-dark,1440-dark,1440-light}; db-down-decisions-{390-dark,1440-dark,1440-light};
- production: prod-books-posted-{390,1440}-dark, prod-proof-verified-{390,1440}-dark.

**Code read:** `shell/search-entry.tsx`; `house/books.tsx` (Opening, Closing, Statement, KindRow, Calls); `house/capital.tsx`; `house/house-page.tsx` (the hold banner); `house/model.ts`; `house/records.tsx`; `house/use-house.ts`; `kit/states.tsx`; `server/house.ts` (`HBAR_STEPS`, `readHouseHbar`); `format.ts`; `packages/agents/src/house/pool.ts`.

**Not judged:**
- the dev server's "N" badge and its "Cache disabled" and "Issues" pills;
- the nav and the phone bottom bar caught mid-page in full-page shots, and the nav over the top edge of the `ledger-*` element captures.

**Notes on the shots:**
- capital-\*, x-agent-\* and x-books-\* were taken at 21:00–21:02 UTC, before the swap-line change. Their Ledger shows the swaps as "$3.57" and "$3.29" with no sign, and the USDC closing reads "Adds up" over rows that give $0.07. The house-\*, ledger-\* and books-\* shots, taken from 21:03, show the shipped lines. The earlier shots are judged for the states they were taken for; round 4 #2 is judged from the later ones.
- x-agent-failed-\* cuts `/api/house?range=1W`. That one read carries the capital line, the House agent and the vault's deposits, so the shot shows more failing than the agent card (#3).
- The longest phone shots are judged for layout only; rows are judged from ledger-\*-390 and the 1024–1440 shots.

## High
None.

## Medium
1. **FAIL · medium · Craft: three more Ledger lines are a cent off their parts, with no note** (house-1440-\*, house-1280-\*, ledger-today-1440-\*, ledger-today-390-\*, books-open-1440-dark, books-open-1280-dark). Round 4 #2's fix reached the agent's USDC row only. Every amount is cut toward zero (`formatUsd` uses `roundingMode: "trunc"`). These three totals are cut from the exact sum instead of being added from the cents on screen:
   - **Net for the day** reads −$7.36. Its rows give $0.00 (outside) + $1.63 (accounts we fund) − $9.00 (network fees) − $0.00 (thinking) = −$7.37. This is the statement's bottom line.
   - **House agent's HBAR** closes at 3.74 from 148.48, and its rows give 55.00 + 82.20 − 75.74 − 206.20 = −144.74. The sub-line reads "−144.73 HBAR", beside "Adds up with the rows above".
   - **Network fees** read −$9.00. Opened, the kinds read $0.19 + $2.10 + $2.82 + $0.02 + $1.99 + $1.36 + $0.49 + $0.00 = $8.97. Their HBAR adds up exactly, to 206.20.
   - This is the third round of the same pattern (round 3 #10, round 4 #2), and the standing rule is to fix every sibling.
   - Fix: give each total the cents-on-screen test the vault and USDC rows use (`centsShown`), with the "each row above drops its fraction of a cent" note where they differ. Give the HBAR change as the closing on screen less the opening on screen, or test it the same way. Do the same for the fee kinds against their total.

## Low
2. **FAIL · low · Copy on the House's first day, half fixed** (books-past-1440-dark, -1280-dark, -1024-dark, -390-dark, prod-books-posted-1440-dark, -390-dark).
   - Fixed: the agent's opening rows read "Before this account opened".
   - Still wrong: under "No calls finished on this day" the page still says "Rounds still ran: their costs are above." No round ran on 4 Dec; the costs above are one transfer, a topic and a token association.
   - The cause is `books.tsx:139`: `roundsRan` is any network fee above zero, and every day has some.
   - Fix: test for rounds instead (settlement fees, or the "Rounds opened and settled" and "Opening and closing prices" kinds), so the note reads "No rounds ran this day."
3. **FAIL · low · A failed range read takes down more than the chart** (x-agent-failed-1440-dark, x-agent-failed-390-light). One read carries the line, the agent and the deposits, so when the 1W read fails:
   - **The chart's error doesn't match the rest of the page.** It reads "The chart didn't load · Retry" in red text, in a grey block (`capital.tsx:107`). It names no source, its Retry is plain text, and it says "didn't load". Every other error on the page is a neutral row reading "Couldn't read … from our index" (or "the mirror node"), with an icon-and-label Retry.
   - **The banner loses its reason.** It drops to "Holding new risk · Its reason is on the House agent's topic", with no link to the topic and no Retry.
   - **The stat grid's "Seeded $28.00" loses its HashScan mark**, while "Seeded with $28.00" in Safety checks keeps it.
   - **The House agent card fails as well**, although nothing in it depends on the range.
   - Fix:
     - When only a range's line fails, keep the agent, the hold and the deposits from the last good read, so only the line fails.
     - Show that failure as the `RetryNote` row: "Couldn't read the capital line from our index · Retry".
     - When the hold's record can't be read at all, link the topic in the banner.
4. **FAIL · low · All draws the agent's HBAR as a steady decline** (capital-All-1440-dark, capital-All-390-light).
   - All is sampled once a day (`HBAR_STEPS.All` in `server/house.ts:116`). The account is a day old, so the line runs from 150.00 at its creation, through 00:00, then straight to 3.74 now.
   - 1D and 1W show what happened: a fall in the first hours, then flat (capital-1W-1440-dark, house-1440-\*). All shows steady spending all day.
   - Fix: while the account is too young for All's daily step, read All at the finer step (1W's six-hourly or 1D's hourly), so every range shows the same path at its own scale.
5. **FAIL · low · States: placeholders, round 4 #4 partly fixed** (x-settlements-loading-1440-dark, -1440-light).
   - Fixed: the Settlements placeholder rows have a mark, a name, a second line on phones and an amount, and the Ledger's keep the statement's shape (x-books-loading-\*).
   - Still missing: the desktop column header (Round · Calls · Result · For the House · Settled · GMT+1). It appears only when the list lands, so the rows drop about 30 px.
   - Decisions use the same `RowsSkeleton` (`records.tsx:284`): a mark and an amount standing in for rows of about 115–135 px, each with a title and chip, a one- or two-line reason, a checks line and a link. Every shot loads the decisions with the page, so this one is judged from the code.
   - Fix: keep the header in the Settlements placeholder, and give Decisions a placeholder of its own shape.
6. **FAIL · low · Copy: "1 bps"** (house-1440-light, settlements-1280-light, decisions-1280-light, decisions-1440-light). Safety checks reads "BTC · 3 s old · 1 bps from Chainlink". Fix: "1 bp" (`chainlinkNear`, copy/web.ts:1038).
7. **States still not shot (UNKNOWN):**
   - cached books with "Couldn't update · Retry";
   - "#385 · Hold new risk" after Show more;
   - Exposure with positions;
   - 1W and All on production;
   - the Decisions placeholder (#5).
8. **WARN.**
   - The capital line's start moves with the hourly samples. Locally, shots minutes apart read "since 15:25" to "since 15:33 GMT+1". Production reads "since 01:09 UTC" (prod-books-posted-1440-dark) and "since 01:33 UTC" (-390-dark). Starting the line at the seed, as the agent's line starts at its account's creation, would keep it steady.
   - At 390, "+$29.27 with $28.00 / deposited" leaves one word on its second line (ledger-today-390-\*).
   - When the ID wraps, "Full proof on HCS ·" ends its line with the dot (prod-proof-verified-1440-dark).
   - At 1280 and 1440, "Nothing at stake in the live or / next rounds" wraps in Exposure now, with room left on the first line.
   - Records posted before the new pool reason keep the old sentence (#415, #413 and #407 on the first page). That's right for a record, and newer decisions will push them off the first page within hours.
   - Carried:
     - the Supra round's 13 digits aren't in Geist Mono;
     - on Fri 4 Dec the back arrow sits in a filled circle (books-past-1280-dark, -1440-dark, prod-books-posted-1440-dark), probably the pointer's hover; check it in the walk;
     - the tabs show no counts;
     - Settlements has no day headings;
     - Contracts show no EVM address;
     - Mainnet could show its planned limits.

## Round 4 findings, rechecked
- **1 PASS** (house-top-1280-\*, house-1280-\*, settlements-1280-\*, decisions-1280-\*, house-top-1440-\*). At 1280 the nav shows the wordmark, all four tabs in full and the search icon. From 1440 the pill shows, 35 px clear of "Treasury" (`min-[90rem]` in search-entry.tsx). At 1024 it is still the icon.
- **2 PASS** for the row named (house-1440-\*, ledger-today-\*).
  - The swap lines show the USDC each kind moved: "Bought with its USDC" −$3.55, "Sold into the pool" +$3.26.
  - The agent's USDC closes at $0.00 + $0.35 − $3.55 + $3.26 = $0.06, "Adds up with the rows above". The vault's closing keeps its rounding note.
  - The same pattern remains in three sibling lines (#1).
- **3 PASS** (ledger-today-390-\*, ledger-past-390-\*, house-390-\*). The vault's note takes two lines and Net's takes three, beside sub-lines of two. The one-word line is a WARN.
- **4 partly fixed:** see #5.
- **5 PASS** (prod-proof-verified-1440-dark). "Full proof on HCS ·" wraps to a second line, "0.0.11736082 #356", with the ID whole. On phones it stays on one line.
- **6 PASS** for new records (decisions-\*, `pool.ts:106`). #417 reads "The pool is off the oracle, but by less than a trade's gas would cost: it leaves the pool until the gap is worth a trade". Older records keep their posted words (WARN).
- **7 partly fixed:** the opening PASSES; the empty-calls note FAILS (#2).
- **8 PASS** (house-top-\*, proof-\*, prod-\*).
  - On GMT+1: the capital reads "since 15:32 GMT+1", the agent "since 4 Dec 23:54 GMT+1", and the proof sheet "ETH 18:15–18:20 · times GMT+1".
  - In production's UTC browser: "since 01:09 UTC", "since 4 Dec 22:54 UTC" and "times UTC".
- **9 mostly fixed:**
  - PASS: the Ledger's loading and failed states, scrolled to the tabs (x-books-\*). Loading shows six rows shaped like the statement's. Failed shows "Couldn't read the ledger from our index or the mirror node" with Retry.
  - PASS: 1W and All name where their line starts ("since 15:30 GMT+1", "since 15:28 GMT+1"). All no longer claims "since it opened" (capital-\*). New: #4.
  - PASS: the House agent card's own error is the neutral row with Retry (x-agent-failed-\*). A part read shows "USDC · Couldn't read" and one "Couldn't read all of it from the mirror node · Retry" (x-agent-part-\*). New: #3.
  - PASS: while our index is out, the rail cards keep their titles over shaped rows and the pill reads "Not read yet" (db-loading-\*). The House agent and Contracts fill in from the mirror. After the index gives up, db-down-\* match round 4.
  - Partly: Safety checks' "Seeded with $28.00" keeps its link when the read fails, but the stat grid's doesn't (#3).
  - UNKNOWN: #7.
- **10 WARN**, carried (#8).

## Rubric lines
- **Design quality: PASS.** The page still reads as one statement under the identity header, the rolling capital and the rail, at every width and in both themes. It is not weaker than look.md's references: token details' two panels, the portfolio header with underline tabs, and the value chart with its range control.
- **Originality: PASS.**
- **Craft: FAIL** (#1 medium; #5 and #6 low).
- **Functionality: PASS.** In five seconds a reader sees the capital, the hold and its reason, and the day's money. The headline, the Ledger and the agent card agree, apart from the cents in #1 and All's line in #4.
- **Must-haves:**
  - FAIL:
    - states (#3, #5);
    - "can't": in a failed range read, the chart's error names no source, and the banner points at the topic without a link (#3);
    - mentions link: the stat grid's Seeded in a failed read (#3);
    - same words: "didn't load" beside "Couldn't read" (#3).
  - PASS:
    - offline and stale: not re-shot; round 4's x-offline and x-stale shots stand, and the capital still shows the age of its read;
    - next action: Proof, HCS, Done, Verify, and Retry on every list;
    - mentions link, outside the failed read: the seed row, the decisions, the proofs and the posted record carry HashScan.
  - UNKNOWN: reaching the page by clicking (the product menu, the ticket's house line, the conditions' fixes); round names as links.
  - Not applicable: done for you, waiting on you, first-time tip, the other person.
- **Banned defaults:**
  - PASS:
    - too much text (the banner has three short lines and the archive note is one sentence);
    - same components, brand marks, type, colour, pills, centring, decoration and copy tells;
    - skeletons rather than spinners.
  - UNKNOWN: hand-rolled UI, and the rest of motion.

## Acceptance #10, #12, #13 and Decisions 12–14
- **PASS:**
  - #10: the numbers show their age ("Read from the vault now"); "Not updating · last read hh:mm" with Retry stands from round 4's x-stale-1440-dark (not re-shot);
  - account and HBAR over time ("From 150.00 HBAR · since 4 Dec 23:54 GMT+1"), with #4 low on All's line;
  - NAV chart with history at 1D, 1W and All, each labelled by where its line starts;
  - limits in $ and %;
  - settlements with proofs;
  - breaker state in words;
  - contracts;
  - the Ledger keeps apart trading result, fees received, our own funding (seed and top-ups), swaps and costs;
  - a HashScan link for every revenue and cost row;
  - counterparties marked "By us", with the sending account;
  - the day's ledger posted to the House topic (production, Fri 4 Dec, #412);
  - σ and tilt changes linked to HCS;
  - #13:
    - opening and closing price with the second and the Supra round;
    - the settle transaction;
    - the Chainlink answer labelled "Chainlink then";
    - Verify reads "Matches Hedera" and names its eight checks (prod-proof-verified-\*);
  - Decisions 12, 13 and 14 (mainnet-\*: "Mainnet markets open once the vault is funded · Switch to Testnet").
- **FAIL:** none.
- **UNKNOWN:**
  - exposure by asset and side (no open calls while the House holds);
  - spread and skew changes (none in the list);
  - Verify on a round with no positions (the series page's walk), and where no archive was kept (local);
  - whether each HashScan link opens the right network;
  - reaching the page from the product menu, the ticket's house line and the conditions' fixes.

No change to look.md is proposed.

**Overall: FAIL.** This is round 5, past the two-round limit. No high FAIL remains. #1 is medium: round 4 #2's cents pattern is still in three sibling lines, Net for the day among them. #2–#6 are low. Keep fixing them, and list the ones left in the S02 stage report with these screenshots.
