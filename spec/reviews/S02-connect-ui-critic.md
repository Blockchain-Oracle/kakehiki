# S02 Connect and account panel: ui-critic review, round 1

**Date:** 5 Dec 2026. **Read:** all 32 contact sheets in `sheets/S02-connect/` (14) and `sheets/S02-account/` (18), plus 46 single shots: every account state at 1440 light (some in dark), and these at 390: 01, 03, 04, 08, 29, 32 and 11, 12, 14, 20. Connect states were also opened at 1024 (04) and in 1440 dark (01, 03, 04, 09). Judged against S02.md lines 29, 31 and 57, money.md §1–4, 6, 7 and Interruptions, `capability-graph.yaml`, look.md, DESIGN.md and 06 §3–4. The Next.js "N" badge is ignored.

## Findings, high first

1. **FAIL · high · Functionality** (`1440-light-20-account-hidden.png`, `390-light-20-…`): with Hide amounts on, the readiness card still shows 4.48 HBAR, 3.58 USDC and 30.01 USDC. **Fix:** mask every amount in the panel, readiness rows included.
2. **FAIL · high · Acceptance l.31 / Error state** (`*-07-browser-declined.png`, all six): when the browser wallet declines, the panel looks exactly like 06 apart from a hover. No error shows. **Fix:** show the spec's in-panel error: "Connection didn't finish · try again, following the steps in your wallet", with Try again and Close.
3. **FAIL · high · Craft** (`*-10-connect-offline.png`): offline, every wallet logo is a broken-image icon. **Fix:** inline or precache the logos (SVG in the bundle).
4. **FAIL · high · Craft, clipped text** (every 390 account shot, e.g. `390-dark-14-switch-wallet.png`): the nav's wallet button runs off the right edge ("0x408b...9a7", with no padding and no ellipsis). **Fix:** under 640 px show only the avatar, as the reference does at ≤1024, or end the label with an ellipsis inside the button.
5. **FAIL · high · Too much text** (`*-22-account-new-address`, `*-23-…`): "No account at this address yet · HBAR sent to it makes one" appears twice, under Total value and in the readiness row. In `*-03/04/05-pairing`, "Or copy the link and paste it into HashPack" repeats the Copy link button. **Fix:** show $0.00 (or a dash) under Total value, keep the sentence only in the readiness row, and drop the pairing line.
6. **FAIL · high · Acceptance l.57** (`1440-light-21-account-offline.png`): offline, the panel shows "Ready" with four green checks and the balances at full strength, with no age shown. Readiness can't be read offline. **Fix:** show `readiness-unknown` ("Couldn't read your account · Retry") and give stale numbers their age (look.md, #10).
7. **FAIL · medium · Functionality** (`1440-dark-03/04/05-pairing-*.png`): the code never appears. The spinner tile then shows "No answer · Show a new code" under "Open HashPack and scan", with nothing to scan. **Fix:** give "code didn't load" its own state ("Couldn't make a code · Try again"), separate from no answer.
8. **FAIL · medium · Acceptance l.29** (`390-*-29-button-reconnecting.png`): on phones the restoring button reads "Get started"; desktop correctly shows "Reconnecting your wallet…". **Fix:** show the short busy label at 390, or recapture if this was a timing miss.
9. **FAIL · medium · Acceptance l.29** (all 1440 account shots; `*-14-switch-wallet`): the wallet button and the Switch wallet row show `0x408b…9a70`, where the spec asks for avatar + `0.0.x`. **Fix:** show the `0.0.x` ID when the account exists, and the 0x address only when it doesn't (22).
10. **FAIL · medium · Copy** (`*-05-pairing-any-wallet`): the screen says "Open WalletConnect and scan", "Approve in WalletConnect" and "Open WalletConnect", but WalletConnect isn't an app. **Fix:** "Scan with your wallet" and "Open your wallet".
11. **FAIL · medium · Functionality** (`1024-light-04-…`, `390-light-04-…`): on desktop, the expired QR stays sharp and scannable. On phones, "Show a new code" sits above Open HashPack, two pink actions, and there is no code on a phone. **Fix:** dim or blur the old code under the button; on phones say "Try again".
12. **FAIL · medium · Acceptance l.31 / Design quality** (`*-08-test-offer`): the offer is a bare sentence with no legal line (decision: the test account's legal line links Terms and Privacy). The grant is prose rather than logos with amounts, and "· free." starts a line. It is weaker than the reference's "Create account" block. **Fix:** HBAR and USDC logos with 10 and 3, then one line, then the Terms and Privacy line.
13. **FAIL · medium · Clipped label** (`390-*-31/32`): the phone busy label reads "Setting ...". **Fix:** use a short whole word ("Creating…").
14. **FAIL · medium · Contrast** (light: `1440-light-01-connect` "Use a test account · No wallet needed", "Recent", "Is this you?", "Show a new code", "Get test HBAR", "Custom"): pink text on white or on its tint measures about 2.9–3.2:1, under 4.5:1. This is separate from the white-on-pink question already open (DESIGN.md), which stays the owner's call. **Fix:** use a darker accent for text in light, or `neutral1`.
15. **FAIL · medium · Can't says why + fix** (`*-26-send-checks`, `*-25-send`, `*-22-…`): "That account can't hold USDC yet" offers no way forward. The empty-form Review is greyed with no reason. Send stays live on an address with no account and 0 balance. **Fix:** say "Ask them to allow USDC, or send HBAR"; label the button "Enter an amount" (06 §7.4); disable Send with its reason.
16. **FAIL · medium · Design quality** (`*-25-send`, `*-28-send-review`): the token picker is text with no logos, which acceptance #2 requires. The review is a prose card, not the label/value rows of the reference review, with no From, network or "MetaMask will ask you" line. **Fix:** add logo tabs, and show review rows (Send, To, From, Network, Network fee).
17. **FAIL · low · Same words** (`*-16`, `*-18`, `*-19`): the same action is called "Log out" in Settings and "Disconnect" in the menu. Chips read "$20" while the button reads "Allow 20.00 USDC". **Fix:** pick one word, and one unit per screen.
18. **FAIL · low · Graph copy** (`*-24-wallet-other-chain`): the panel's wording differs from `wallet-wrong-network` ("· this page is Testnet", "Switch to Testnet"). The filled warning-yellow button adds a third primary colour (look.md: two). **Fix:** use the graph's copy, with a neutral button and the warning tint on the card only.
19. **FAIL · low · Consistency** (`*-11` "Ready", `*-24` "4/4", `390-light-20` "3/4" with a cut-off pink button): the same account's readiness header changes vocabulary between captures. 24 also reads 4/4 while not ready. **Fix:** use one header, and check for a flaky read in 390-light-20.
20. **FAIL · low · Craft** (`*-11`): Total value doesn't fade its decimals (look.md). 3.58 USDC shows as $3.59. **Fix:** fade the decimals and round both figures the same way.
21. **FAIL · low · Craft** (`*-14-switch-wallet`): the current-wallet row is 8 px wider on each side than the list below it. **Fix:** align both to the same inset.
22. **FAIL · low · Contrast** (`1440-light-15-receive`): "Send only on Hedera Testnet" is warning-coloured text on its tint (about 4.3:1), against DESIGN.md's own rule. **Fix:** `neutral1` text with a warning icon.
23. **FAIL · low · First-time tip** (`*-11`…`*-24`): "Is this you?" shows on every visit, in link pink. **Fix:** show it only right after connecting, in `neutral2`.
24. **FAIL · low · Craft** (`*-11`, `*-15`, `*-27`, `*-28`): account IDs are mono in the input fields but Inter in the header and the review. **Fix:** Geist Mono for IDs everywhere (acceptance #2).
25. **FAIL · low** (`*-03`): "Copy link" and "Get HashPack" are plain grey text and don't look clickable. **Fix:** make them ghost buttons or underline them.
26. **FAIL · low** (`*-01`): wallet icons are about 32 px; HashPack has a tile and the others don't. The reference uses 40 px icons with a 1 px border. **Fix:** give all four the same tile.
27. **FAIL · low** (`*-19-spending-custom-over`): a 250 USDC limit against 3.58 held gets no word. **Fix:** "More than you hold · the vault can only take what you call".
28. **FAIL · low** (`*-10`): five "Offline" badges. **Fix:** one line above the list.
29. **FAIL · low** (`*-09`): titled "Your own test account" when there isn't one. **Fix:** "Test accounts paused".
30. **FAIL · low** (`*-27`): "Hedera account found" doesn't confirm that it can hold USDC. On `*-25`, WHBAR is offered with none held. **Fix:** add a ✓ and "can receive USDC"; show WHBAR only when held.

## Per state

Connect: 01 FAIL (#14, #26) · 02 PASS · 03 FAIL (#5, #7, #25) · 04 FAIL (#7, #11) · 05 FAIL (#10) · 06 PASS · 07 FAIL (#2) · 08 FAIL (#12) · 09 FAIL (#29) · 10 FAIL (#3, #28) · 29 FAIL at 390 (#8), PASS at 1440 · 30 UNKNOWN (it shows Get started: either no session existed or the restore dropped it; capture it with a live session) · 31 PASS at 1440, FAIL at 390 (#13) · 32 FAIL (#13).
Account: 11 FAIL (#4, #9, #19, #20) · 12 PASS · 13 PASS · 14 FAIL (#9, #21) · 15 FAIL (#22) · 16 FAIL (#17) · 17 PASS · 18 FAIL (#17) · 19 FAIL (#27) · 20 FAIL (#1) · 21 FAIL (#6) · 22 FAIL (#5, #15) · 23 FAIL (#5) · 24 FAIL (#18) · 25 FAIL (#15, #16, #30) · 26 FAIL (#15) · 27 FAIL (#30) · 28 FAIL (#16).

## Rubric

| Line | Result |
|---|---|
| Design quality | FAIL (#12, #16, #18): the panel follows the reference drawer, but the test offer and the send review are clearly weaker than the reference's blocks |
| Originality | PASS: the reference layout, plus a readiness card in graph order that is this product's own |
| Craft | FAIL (#3, #4, #14, #20–#22, #24) |
| Functionality | FAIL (#1, #2, #7, #11) |
| Every state shot | FAIL (#2); see UNKNOWN below |
| Can't says why + fix | FAIL (#15) |
| Offline said before the wall | PASS (10, 21 mark Offline) |
| Result with a life after | UNKNOWN (Send done not shot) |
| Did-something toast | UNKNOWN (no connect or "Switched to 0.0.x" toast shot) |
| Waiting item on top | PASS (24, 22) |
| First-time tip | FAIL (#23) |
| Other person | PASS (15: the sender's warning line) |
| Reachable, mentions linked | PASS (HashScan, Terms, Privacy, faucets) |
| Same words | FAIL (#9, #17) |
| Too much text | FAIL (#5) |
| Other banned defaults | PASS (Inter is the locked look; pills only on chips, segments and badges) |

## Acceptance

- **l.29:** Get started PASS · avatar + `0.0.x` FAIL #9 · "1 pending" UNKNOWN · Reconnecting FAIL #8 · 368 px panel and phone sheet PASS · banner, avatar, Settings, Switch wallet · Disconnect, ID with copy and alias PASS · Get test funds UNKNOWN (out of stock, as briefed; but the entry is absent from a Testnet panel, and decision 15 says it should show `test-funds-out`) · Needs you UNKNOWN · three Activity rows and View portfolio UNKNOWN (the panel ends at the faucet links; tied to the later Activity and Portfolio to-dos) · Settings items PASS · Export key UNKNOWN.
- **l.31:** wallet list, QR and deeplink PASS · pending row spinner UNKNOWN · Is this you? PASS · error FAIL #2 · readiness in graph order PASS · $20 default with chips, Change and Revoke PASS · Receive PASS · Send FAIL #15, #16 · Disconnect keeping the network UNKNOWN · creating steps PASS (HashScan link per step UNKNOWN) · `test-funds-out` copy PASS · done, returning, Keep my work UNKNOWN.
- **l.57:** `readiness-unknown` FAIL #6, and its own capture UNKNOWN.

When the uncaptured states land, check:
- **Funded card:** shows for 8 s with logos, then the action continues.
- **Get test funds:** once a day, a transaction link per token, and `test-funds-wait` with its time.
- **Export:** "Take it to HashPack" first, "Show key once" second, and the warning line.
- **HashPack or Kabila connected:** `0.0.x`, the wallet badge, `ed25519-native` in the review, and `hashpack-reconnect`.
- **Keep my work:** Move · Keep separate.

**Overall: FAIL** (round 1: 6 high, 10 medium, 14 low).

## Round 2

**Date:** 5 Dec 2026. **Read:** all 66 shots in `shots/S02-connect-r2/` (01–10 and 04b at 390, 1024 and 1440, light and dark), all 72 in `shots/S02-account-r2/` (11–28 at 390 and 1440, light and dark), and `shots/S02-flow/` 01–10 with `flow-live.log`. The flow shots come from a build before the latest fixes: they still show the 0x wallet label, a pink "Is this you?" and IDs in Inter. They are judged for behaviour here; their colours and IDs need a recapture. White text on pink buttons stays the owner's open decision.

### Round 1, number by number

| # | Result |
|---|---|
| 1 | FIXED (20: every amount masked, readiness rows included) |
| 2 | FIXED (07: "Connection didn't finish", Close, Try again) |
| 3 | FIXED (10: real logos, dimmed) |
| 4 | FIXED (390 account shots: the avatar alone) |
| 5 | FIXED (22: $0.00; 03: the extra line is gone) |
| 6 | FIXED offline (21: readiness gives way to its own line, total carries its age). `readiness-unknown` while online: NOT CAPTURED |
| 7 | FIXED (04b) |
| 8 | NOT CAPTURED (no 29 in round 2) |
| 9 | FIXED (11: `0.0.x`; 22: 0x only with no account) |
| 10 | FIXED (05) |
| 11 | FIXED (04 blurred on desktop; 390-04 Try again) |
| 12 | FIXED (08: two tiles, one line, the legal line) |
| 13 | NOT CAPTURED (no 31 or 32 in round 2) |
| 14 | FIXED in every round-2 shot. Flow "1 pending", "View on HashScan" and "See all activity" are still brand pink, but those shots are older: recapture |
| 15 | STILL FAILS · low: "Enter an amount" is fixed, but 22 and 23 keep Send at full strength with no account and $0, and 26 gives the sender no way forward ("Send HBAR instead") |
| 16 | FIXED (25 logo tabs; 28 To, From, Network and Network fee rows; flow 03 "Confirm in MetaMask") |
| 17 | FIXED (16 Disconnect; 18 USDC throughout) |
| 18 | FIXED (24) |
| 19 | FIXED (11 Ready, 22 0 of 4, 24 4 of 5) |
| 20 | Decimal fade FIXED; the sum is N5 |
| 21 | FIXED (14) |
| 22 | FIXED (15) |
| 23 | Colour FIXED; "only right after connecting" NOT CAPTURED (every account shot shows it, 20 and 21 included: shoot a reload) |
| 24 | FIXED in the panel, nav, Switch wallet, Send and review; Portfolio (flow 10) still Inter, older shot: recapture |
| 25 | FIXED (03) |
| 26 | FIXED (01: four 40 px tiles) |
| 27 | FIXED (18, 19) |
| 28 | FIXED (10) |
| 29 | FIXED (09) |
| 30 | FIXED (27, 25) |

### New findings (no high)

N1. **FAIL · medium · Acceptance l.29/l.31** (`*-11`, `*-12`, `*-22`, `*-23`): a Testnet panel has no **Get test funds** entry, only two faucet links, and decision 15 says a faucet link alone can't meet R24. **Fix:** add the tile (web.md: Receive · Get test funds on Testnet). It shows `test-funds-out` now and `test-funds-wait` with its time after a top-up.

N2. **FAIL · medium · Craft** (`flow/09`, `flow/10`, `flow-live.log` l.12, l.64): /portfolio and /portfolio/activity fail hydration ("1 Issue"). The server renders the no-account card and the client swaps in the list, so the wrong state flashes. **Fix:** render the account part on the client behind a skeleton, or give the server the account so both match.

N3. **FAIL · low · Same words** (`flow/05` vs `flow/09`, `flow/10`): the review says "You declined in your wallet · nothing was sent"; Activity calls the same row "Send failed". **Fix:** "Declined · nothing was sent".

N4. **FAIL · low · Craft** (`390-*-11`, `12`, `13`, `20`–`24`): the full-height sheet starts about 48 px down and cuts the dimmed nav icons in half. **Fix:** start it under the 72 px nav, or cover the nav.

N5. **FAIL · low · Craft** (`*-11`, `*-13`, `*-21`, `*-24`): the parts don't add up ($0.18 + $3.58 = $3.76; total $3.77). Portfolio (`flow/10`, older) reads $3.78, $0.19 and $3.59. **Fix:** total the cut values shown, one rule everywhere.

N6. **FAIL · low · Craft** (`*-18`, `*-19`): with "USDC" in every chip, Custom wraps onto a row of its own. **Fix:** "5 · 20 · 100 · Custom" with one USDC label.

N7. **FAIL · low · Copy** (`*-21`): "Offline · last read now" reads as live. **Fix:** give the time ("last read 14:02").

N8. **FAIL · low · Result with a life after** (`flow/04`): the done view offers HashScan only. The toast covers the panel's banner and back control, and a green "Sent" sits beside "1 pending". **Fix:** add "See it in Activity" and Done; read "Sent · confirming" until settled; keep toasts clear of the open panel.

N9. **FAIL · low · Copy** (`*-04b`): "The pairing service didn't answer. Try again in a moment." repeats the button. **Fix:** "The pairing service didn't answer".

N10. **FAIL · low · Craft** (`1440-*-22`, `1440-*-23`): the Account active row squeezes the graph's copy into three small lines beside "Get test HBAR". **Fix:** put the action under the copy.

N11. **FAIL · low · Craft** (`1024-*-10`, `1440-*-10`): the offline line wraps early ("…when / you're back") with room to spare. **Fix:** let it run the list's width.

PASS: 04, 04b, 07, 08, 09, 20 and 24 at every width and theme. Flow 03 and 05–08 (wallet step, decline, "1 pending", "Checking your last send" with Send disabled, the 409) meet row 8.

### Rubric

Design quality PASS (08 and 28 now match the reference blocks) · Originality PASS · Craft FAIL (N2, N4–N6, N10, N11) · Functionality FAIL (N1) · Every state shot UNKNOWN (29–32, `readiness-unknown`, Export, Keep my work, test-account creating and done not in round 2) · Can't says why FAIL (#15) · Offline PASS · Result with a life after FAIL (N8) · Toast PASS (flow 04) · Waiting on top PASS (24) · First-time tip UNKNOWN (#23) · Other person PASS (15, 26) · Reachable PASS · Same words FAIL (N3) · Too much text PASS · Banned defaults PASS.

### Acceptance

- **Row 8:** PASS for decline, the wallet step, two tabs and the 409 (flow 03–08, log). UNKNOWN: "a tab closed mid-send shows Nothing was sent on reopening" (reconciler run only, no UI shot).
- **Row 9:** PASS for the Activity rows, the toast and the pending count (flow 04, 09). UNKNOWN: a pending row's own spinner (not visible in 09).
- **l.29/l.31:** Get test funds FAIL (N1). UNKNOWN: Reconnecting, Needs you, three Activity rows in the panel, Export key and Keep my work.

**Overall: FAIL (round 2).** No high. Still failing: 2 medium (N1, N2) and 10 low (#15, N3–N11). This was the second and last review round, so the builder keeps fixing these and lists the ones left in the stage report.

### Builder, after round 2 (5 Dec, `d3e568f`)

- **N1 fixed:** Get test funds is a tile for every Testnet account, wallets included (once a day per account, three a day per address; USDC only to an account that can hold it, HBAR always). It shows `test-funds-out` while the funder is empty and `test-funds-wait` with its time after a top-up.
- **N2 already fixed** before this round: `de10a86` (15:04) gated Overview and Activity on hydration; the flow shots were taken at 15:01. A clean load of /portfolio and /portfolio/activity logs no error.
- **N3–N7, N9–N11, #15 fixed:** "Declined · nothing was sent" in the review and Activity; the phone sheet starts under the 72 px nav; the total adds the values as each row shows them; presets "5 · 20 · 100 · Custom" on one row under "In USDC"; "Offline · last read at 14:02"; "The pairing service didn't answer"; the Account active row's action under its words; the offline line shortened to one row; Send dims with "Nothing to send yet", and "Send HBAR instead" appears when a token can't arrive.
- **N8 partly:** the done view now has See it in Activity and Done, and toasts sit beside the open panel. The "1 pending" next to "Sent" lasts until the server's own mirror check settles the row (seconds); the page never settles it on its word alone (shared flow rule), so that stays.
- **Left to capture** in the stage walk: states 29–32, `readiness-unknown` online, Export key, Keep my work, Reconnecting, a pending row's spinner, a reload showing "Is this you?" only after connecting.
