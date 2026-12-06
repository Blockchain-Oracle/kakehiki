# /demo, ui-critic, round 1

**Overall: FAIL** (round 1 of at most 2). Four high-severity FAILs: what to try first, the main job buried, the film missing, too much text.

Date: 2026-12-06. Screenshots read (production, full page):
- `context/reviews/shots/S10-demo/demo-1440-light.png`
- `context/reviews/shots/S10-demo/demo-1440-dark.png`
- `context/reviews/shots/S10-demo/demo-390-light.png`
- `context/reviews/shots/S10-demo/demo-390-dark.png`

Not counted (already fixed in code): the phone top bar 7 px too wide, so the phone shots render at 397 px.
Acceptance: `context/product-fidelity/surfaces/house-pages.md` § Demo, plus the brief's "what to try first, then every feature as a section… each row one thing carrying every transaction it made". `context/design/DESIGN.md` has **no Demo row** (see #25). Reference: the described catalog page (stacked sections, each a heading, one line and a full-width table). No reference screen is on file.

## Findings

### High

1. **FAIL · high · Functionality: what to try first** (`demo-1440-light.png` top, `demo-390-light.png` top). The top offers Try it yourself, Open app and a hint, and nothing names what to do once the account exists. Under the buttons, add three one-line links in order, each opening the exact place. "Call Up or Down on BTC 5 min" opens `/markets/btc/5m`. "Make an agent" opens the maker. "See an agent's newest decision and its record on Hedera" opens the newest decision's page. Don't number them.
2. **FAIL · high · Originality: the main job is not first** (`demo-1440-light.png`: "Every agent decision on a Hedera topic" is section 7 of 12, about 3,600 px down a 6,265 px page; `demo-390-light.png`: about five screens down). The product's one line is that every agent decision is logged on Hedera before it acts, yet it gets the same weight as Test accounts. Move "Every agent decision…" and "DeFi jobs acting on chain" to the top, then "The House sets its prices", then rounds, calls and the rest. Order the jump chips the same way.
3. **FAIL · high · Acceptance: the film and its transcript are absent** (all four shots). The acceptance list starts with "The film, its transcript". `DEMO_FILM` is `null`, so nothing draws. Publish both and set `DEMO_FILM`. Until then, list it in the stage report.
4. **FAIL · high · Banned default: too much text** (`demo-1440-light.png` header: the lead runs 3 lines; `demo-390-light.png`: about 6 lines). The lead's first sentence repeats the 12 chips right under it. The second explains the "On Hedera" column. Cut it to one line, for example "The newest real transactions behind each feature, each one opening on HashScan." Keep each section's sub-line to one line at 1440 (the reference's "one line"). Several wrap to two now (Calls, Live entries, Prices, Vault, House, Limits, Schedules, Treasuries, Test accounts).

### Medium

5. **FAIL · medium · Repetition: the same rows appear in two sections** (`demo-1440-light.png`, Decisions vs DeFi jobs). "Moved an order · House Ladder · Record #11 · Sent" and "Repaid part of the loan · House Guardian · Record #1 · Sent" are in both. In Decisions, leave out decisions that sent a job (they belong to DeFi jobs). Show each agent's newest decision that is not a job.
6. **FAIL · medium · One row per thing is broken in the vault** (`demo-1440-light.png`, The House vault). "House fee $0.03 from a $0.30 surplus" and "Paid $0.03 in House fee to The House", both 2 hr ago, show one fee twice. Fold the House-fee Payment into the HouseFee row so the fee shows once.
7. **FAIL · medium · No agent call anywhere** (`demo-1440-light.png`, Calls and payouts, Live entries). All 10 rows say "by a person", and 4 of the call titles read exactly "Up $0.30 on ETH 5 min". A judge can't see an agent calling a round, which is the product's job. Pick rows the way Decisions does: the newest per caller (each agent and one person). If no agent has called on the current contracts, fix that in the product before judging.
8. **FAIL · medium · The DeFi jobs sub-line promises Smart DCA, and no DCA row shows** (`demo-1440-light.png`). With one row per action and a cap of 5, DCA falls off. Show one row per job kind the sub-line names (raise the cap for this section). If no DCA agent has run, take "Smart DCA buys" out of the line.
9. **FAIL · medium · Link labels don't say what they open** (`demo-1440-light.png`). Vault and Limits rows say only "Transaction". Decision and job rows say "Sent" or "Sent 1 of 2". Name the transaction: "Fee", "Deposit", "Withdrawal", "Payment", "Limits set", "Revoked". For a job, use its own word: "Swap", "Order moved", "Repay", "Swap 1 of 2".
10. **FAIL · medium · The House's rows can't be read without the code** (`demo-1440-light.png`, The House sets its prices). Titles say "Tie tilt" and "Volatility". Details say "σ 63.38% → 75.45%", "15-min next lane", "$0.000005 half step" and "tilt 1.306 → 0.966". Title each change in plain words with its number, for example "ETH volatility raised to 75%" or "HBAR 15 min: Up now wins ties". Keep one short reason and drop σ and the internal names.
11. **FAIL · medium · "on contracts v3" on about 25 rows** (`demo-1440-light.png`: rounds, calls, live entries, vault, limits, schedules). The same jargon repeats on every row. Say it once per section, next to the total ("older rows ran on the previous contracts"), or drop it.
12. **FAIL · medium · Design quality: a grey ledger** (`demo-1440-light.png`, `demo-1440-dark.png`). Every row is grey text. The BTC, ETH and HBAR rows have no asset logo, agent names (House Steady, House Ladder…) have no face, and outcome words (Up won, Down won, Won $0.57, Lost, Not filled) have no colour. The mood is clearly weaker than the app's own series and landing pages. Put `AssetLogo` before round, call, entry and price titles. Put the agent's face before its name in details. Use the `up`, `down` and `critical` tokens on outcome words.
13. **FAIL · medium · Linked titles don't look like links, and agent names aren't linked** (`demo-1440-light.png`, `demo-390-light.png`). Row titles open the series, `/house`, the agent or the decision, but they are neutral1 with an underline only on hover, and a phone has no hover. Give linked titles a visible affordance (a trailing chevron or a quiet persistent underline). Link agent names in details to `/agents/<id>` (the Must-have "every mention links to it").
14. **FAIL · medium · Test accounts is empty** (`demo-1440-light.png` bottom). It says "None yet" on the very feature the page's main button makes, and its chip shows no count. Check that the index records test accounts made on this deployment with a create transaction. Make the empty state carry the action: "None yet: Try it yourself makes the first one", with the button.
15. **FAIL · medium · A wall of chips on the phone** (`demo-390-light.png`, `demo-390-dark.png`). The 12 jump pills wrap to about 9 rows. With the title, lead and buttons, the first table starts below the first 844 px screen. On a phone, show the jump list as one horizontally scrolling row so the first section is on screen one.
16. **FAIL · medium · Must-have: states not captured.** No shots of loading (`DemoSkeleton`), a section that failed to read, Mainnet (not deployed / `tryTestnetOnly`), a returning visitor whose test account already exists (Try hidden), or the film present. There are no 1024 or 1280 shots of these stretching tables either. Capture them. The copy for both Mainnet messages says "switch … in the account panel" with no control: add the button that switches to Testnet (the Must-have "every can't links the exact fix").
17. **FAIL · medium · The phone captures are broken** (`demo-390-light.png`, `demo-390-dark.png`). The stitch repeats the sticky bar mid-page ("Get started" floats near the end) and then starts the page over at the bottom. Treasuries and Test accounts never appear at phone width (UNKNOWN there). Re-capture at a true 390 px after the top-bar fix.

### Low

18. **FAIL · low · Rounds look stalled** (`demo-1440-light.png`). The newest round is "2 hr ago", under a line saying RoundBook opens each 5- and 15-minute round. If rounds open only when a call comes in, say so in the line. If they should open every 5 minutes, the index is behind.
19. **FAIL · low · Raw IDs as labels** (`demo-1440-light.png`). The House section's on-link reads "0.0.11736076": call it "The House's topic". The treasury row's detail is a bare account ID: make it a HashScan account link.
20. **FAIL · low · Rows missing their last transaction or time zone** (`demo-1440-light.png`). "Sweep booked for the 06:00 hour" doesn't say UTC: add it, or use the viewer's clock as the When column does. Sweeps link only the booking, and "Move proposed… Signed and run" doesn't link the run. Add a "Ran" link when it exists, so the row carries every transaction it made.
21. **FAIL · low · Proof numbers read as the same proof** (`demo-1440-light.png`, Prices). "Proof #528" appears on the HBAR, BTC and ETH rows, and "#522" on two more. Prefix the asset ("HBAR proof #528"), or put the boundary time in the title ("HBAR at $0.04843 · 14:05").
22. **FAIL · low · The Guardian's reason speaks to its owner on a public page** (`demo-1440-light.png`): "below your 1.60 trigger". Use the third person: "its owner's 1.60 trigger".
23. **FAIL · low · "Hedera Testnet, read now" reads oddly** (`demo-1440-light.png`). Use "Hedera Testnet · read just now", or the age.
24. **FAIL · low · Unnamed actors** (`demo-1440-light.png`). Rows say "Paid $0.57 in winnings to an agent" and "an agent · on contracts v3" (Limits). Resolve the names of earlier deployments' agents where the index has them.
25. **FAIL · low · Process: no reference recorded.** `DESIGN.md` has no Demo row, although `demo-page.tsx` cites "DESIGN.md, Demo". Record the pick and its URL, as the standing rule asks.
26. **UNKNOWN · low · Cramped at 640–767 px.** The table grid switches on at `md` (640) with fixed 120 + 300 px columns, which leaves about 115 px for "What happened". Capture 700 px, or switch the grid at `lg`.
27. **Known, not counted:** the white "Try it yourself" label on pink is 3.2:1. It is with Abu (DESIGN.md, "Proposed changes").

## Rubric, line by line

| Line | Result | Shot | Sev | Item |
|---|---|---|---|---|
| Design quality (x2) | FAIL | 1440 light/dark | medium | #12 |
| Originality (x2) | FAIL | 1440 light, 390 light | high | #2 (the layout follows the catalog reference; the main job isn't first), #25 |
| Craft | PASS at 1440 light and dark: aligned columns, even spacing, no clipping seen, neutral2 at or above 4.5:1. UNKNOWN at true 390, 1024 and 1280 | 1440 light/dark | medium | #16, #17, #26, #27 |
| Functionality | FAIL | 1440 light, 390 light | high | #1 |
| Every state has a shot | FAIL | none | medium | #16 |
| Every "can't" says why and links the fix | UNKNOWN (no shot; the copy has no control) | none | medium | #16 |
| Offline said up front | UNKNOWN | none | low | not shown |
| A result offers the next action | PASS (rows open in the app and on HashScan) | 1440 light | low | #13 |
| The product says what it did | UNKNOWN (the Try it yourself result isn't shown) | none | medium | walk |
| What's waiting sits on top | PASS (nothing waits) | 1440 light | low | none |
| A first-time element has one tip | PASS (the hint under Try it yourself) | 1440 light | low | none |
| Anyone else understands | PASS | 1440 light | low | none |
| Reachable; every mention links | PASS for reachability (landing nav, footer, places); FAIL on agent names | 1440 light | medium | #13, #19 |
| Same words on every platform | PASS (call, round, Up/Down, the House, record) | 1440 light | low | none |
| Too much text | FAIL | 1440 light, 390 light | high | #4, #10 |
| Same components every time | PASS | 1440 light | high | none |
| Hand-rolled UI | PASS | 1440 light | high | none |
| Fake brand marks | PASS (HashScan's own mark) | 1440 light | high | none |
| Default type | PASS (Inter, per the locked look) | 1440 light | high | none |
| Default colour | PASS | 1440 light/dark | high | none |
| Pills everywhere / numbered labels | PASS (pill buttons and chips are the locked look) | 1440 light | high | #15 |
| Everything centred, same rhythm | PASS (left-aligned; the even rhythm is the reference's) | 1440 light | high | #2 |
| Decoration | PASS | 1440 light | high | none |
| Motion with no job | UNKNOWN (not captured; the code uses a skeleton, not a spinner) | none | high | none |
| Copy tells | PASS | 1440 light | high | none |

## Acceptance

| Item | Result | Shot | Sev | Item |
|---|---|---|---|---|
| The film | FAIL | all | high | #3 |
| Its transcript | FAIL | all | high | #3 |
| The transaction list with HashScan links | PASS, with findings | 1440 light/dark | medium | #5–#11, #19–#21 |
| "Try it yourself" button | PASS (present) | 1440 light, 390 light | low | none |
| …that starts a test account | UNKNOWN. A walk settles it: on Testnet in a fresh browser, click it, see the account made, and its row appear under Test accounts | none | medium | #14 |
| What to try first (brief) | FAIL | 1440 light | high | #1 |
| Each row one thing with every transaction it made (brief) | FAIL | 1440 light | medium | #6, #20 |
