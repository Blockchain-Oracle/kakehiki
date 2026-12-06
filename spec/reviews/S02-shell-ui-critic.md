# S02 Shell: ui-critic review, round 1

**Date:** 5 Dec 2026. **Read:** all 26 sheets in `sheets/S02-shell/` (156 captures). I also opened 54 single shots: every state at 1440 and 390, in light and dark across the set, plus 1024 for 02, 05, 09, 10 and 25.

## Findings, high first

1. **FAIL · high · Too much text / Originality / numbered labels** (`1440-light-23-agents.png`, `390-light-23-agents.png`, `1440-dark-24-borrow.png`, `1024-light-25-treasury.png`): each page is the stock "coming soon" template: an icon tile, an "Opening soon" chip, a lede, steps numbered 1-2-3 and a button. That is 6–8 lines of copy on a page whose job is to send you to Markets. **Fix:** keep the title, one line on what it will do, and Go to Markets. Drop the chip and the list.
2. **FAIL · high · Too much text** (`390-light-08-mainnet-confirm.png`): four lines of body at 390, repeating the Network card behind it. **Fix:** the spec's line, "Trades and agents use real money.", and at most one more short line.
3. **FAIL · medium · Functionality** (`1440-dark-10-palette-query.png`, and the 1024 and 390 dark shots): in dark theme, typing "dark" finds nothing, because the palette drops the current theme (`command-palette.tsx:194`). **Fix:** list all three themes and check the current one.
4. **FAIL · medium · Contrast** (`1440-light-13-bell-list.png` times, `1440-light-16-terms.png` "Updated", `1440-light-26-error.png` reference): this text is `neutral3`, about 2.3:1 in light and 3.6:1 in dark. **Fix:** use `neutral2`.
5. **FAIL · medium · Contrast** (every shot's Get started; the bell count in `390-light-12-bell-unread-nav.png`): the white 14 px label on `#ff37c7` is about 3.2:1. The pairing comes from the reference and the locked look, so this is Abu's call. **Fix:** a `neutral1` label (about 5.9:1), or a recorded exception in DESIGN.md.
6. **FAIL · medium · Offline** (`1440-light-20-offline.png`): offline, Get started and Switch to Mainnet stay live, although `page-notices.tsx` says actions read "Offline". **Fix:** label and disable them while offline.
7. **FAIL · medium · Craft** (`1440-dark-19-link-other-network.png`, `1440-dark-20-offline.png`): the dev overlay shows "1 Issue". **Fix:** open it and fix the cause. It may be hydration in `NetworkLinkNotice`, or a fetch that fails offline.
8. **FAIL · low · Contrast** (`1440-light-20-offline.png`, `1440-light-05-panel.png`): the warning text on its tint is about 4.3:1, and the testnet green on its tint about 4.4:1. **Fix:** measure both and darken one step if under 4.5.
9. **FAIL · low · Testnet mark** (`1024-light-01-home.png`): at 1024 the badge drops the word although the nav has room; look.md calls for dash + wrench + word. **Fix:** show the word from 640 px.
10. **FAIL · low · Clipped text** (`390-light-09-palette.png`): the descriptions are cut off with an ellipsis. **Fix:** hide the hint line on phones, or let it wrap.
11. **FAIL · low · Layout** (`1440-light-02-menu.png`): the product menu repeats the tabs beside it. **Fix:** show the App group only under 640 px.
12. **FAIL · low** (`390-dark-08-mainnet-confirm.png`): the confirm sheet stacks on the panel sheet, so two handles show. **Fix:** close or dim the panel.
13. **FAIL · low · Same words** (`1440-light-03-badge.png`, `1440-light-07-network.png`, `1440-light-16-terms.png`): "from the faucet" points to a faucet, but the product funds test accounts itself (decision 15). Agents says "DCA" where the spec says "Smart DCA". **Fix:** use one set of words.
14. **FAIL · low · Links** (`1440-dark-18-privacy.png`): "Forget me in Settings" points to something that arrives in S08, and House, HashScan and Export key are mentioned without links. **Fix:** link them, or reword until they exist.
15. **FAIL · low** (`1440-light-11-palette-empty.png`): "No results found." offers no next step. **Fix:** add a Markets row.
16. **FAIL · low** (`1440-light-06-settings.png`): a "Network" heading sits above a "Network" row. **Fix:** drop the heading.

## Rubric

| Line | Result |
|---|---|
| Design quality | PASS: one calm whole, built to the reference measures (72 px nav, 320×40 pill, ~366 px panel, 400 px menu), 01–07 |
| Originality | FAIL #1 |
| Craft | FAIL #4, #5, #7, #8, #10, #12 |
| Functionality | FAIL #3 |
| Every state shot | FAIL: maintenance, rate-limited, `/dev` and the switch toast are built but not captured |
| A "can't" says why and links the fix | PASS (07, 19) |
| Offline said before the wall | FAIL #6 |
| Did-something toast | UNKNOWN |
| Waiting item on top | PASS (19) |
| First-time tip | UNKNOWN (tour comes later) |
| Reachable, mentions linked | FAIL #14 |
| Same words | FAIL #13 |
| Too much text; template; numbered labels | FAIL #1, #2 |
| Hand-rolled, fake marks, type, colour, pills, centring, decoration, copy tells | PASS |
| Motion | UNKNOWN (stills only) |

## Acceptance (§Shell, #5 in part, #15)

| Item | Result |
|---|---|
| Nav: 72 px, transparent, then a border once scrolled | PASS (`1440-light-01`, `1440-light-17`) |
| Product menu | PASS for the pages that exist. X and GitHub are missing and not on `places.ts`'s "later" list: add them (low) |
| Tabs; Agents, Borrow, Treasury link to Markets | PASS on links; FAIL #1 on copy |
| Search pill "/"; icon at 1024 and 390 | PASS |
| Testnet badge | PASS, plus #9 |
| Bell: count, unread dot, pause | PASS (12–14) |
| Bell: each notification opens its thing | UNKNOWN: capture a click |
| Bell: See all in Activity | UNKNOWN: waits for `/portfolio/activity`; note it in that to-do |
| Under 640: tab sheet, search icon, no footer | PASS (`390-light-02`) |
| Under 640: bottom bar | UNKNOWN: no page action yet |
| Panel: 368 px or sheet, banner, Settings; Settings and Network sub-pages | PASS (05–07) |
| Settings: Theme, Hide amounts, Sounds, Network | PASS (06, 22) |
| Palette: places and settings | PASS (09) |
| Palette: series and rounds | UNKNOWN: Series page not built yet |
| Palette: switch network | UNKNOWN: in code, never on screen; capture a "mainnet" query |
| #5: switch from badge and Settings, asks before Mainnet, badge gone on Mainnet | PASS (03, 07, 08, 21) |
| #5: "Switched to … · nothing was sent" toast | UNKNOWN |
| #15: 404, 500, wrong-network link | PASS (15, 26, 19) |
| #15: offline | FAIL #6 |
| #15: maintenance, rate-limited, `/dev` | UNKNOWN: capture them |

**Overall: FAIL.** 2 high (#1, #2), 5 medium (#3–#7). Round 1.

## Round 2

**Date:** 5 Dec 2026. **Read:** all 32 sheets (192 captures). I also opened about 30 single shots, including every changed state and new states 27–32 at 1440 and 390.

**Earlier findings**

| # | Result | Shown in |
|---|---|---|
| 1 | Fixed: title, one line, Go to Markets | `1440-light-23-agents.png`, `390-dark-24-borrow.png` |
| 2 | Fixed: two lines at 390 | `390-light-08-mainnet-confirm.png` |
| 3 | Fixed: "dark" finds Dark theme, with a check | `1440-dark-10-palette-query.png` |
| 4 | Fixed | `1440-light-13-bell-list.png`, `1440-dark-26-error.png` |
| 5 | **Still failing, medium.** White on `#ff37c7` is about 3.2:1. The pink "HashScan" link on white in Privacy is the same pairing (`1440-light-18-privacy.png`). Abu's call; once he keeps the pink and the exception is in DESIGN.md, record it as closed | all shots |
| 6 | Fixed: every switch reads "Offline". Get started staying enabled is accepted (the panel's device settings work offline). The Connect to-do must make its wallet rows read "Offline" | `1440-light-32-offline-badge.png`, `390-light-20-offline.png` |
| 7 | **Still failing, medium.** "1 Issue" now shows on pages that don't follow `/dev/error`: `390-light-15-not-found.png` and `1440-light-25-treasury.png`. The cause given in round 1 doesn't explain these two. Open the overlay and fix it, or name the tooling message | — |
| 8 | Fixed: `neutral1` text with the icon in the tone colour | `390-light-20-offline.png`, `1024-light-05-panel.png` |
| 9 | Fixed: the word shows at 1024 | `1024-light-05-panel.png` |
| 10 | Fixed: lines wrap | `390-light-09-palette.png` |
| 11 | Fixed: App group only where the tabs fold | `1440-light-02-menu.png`, `390-light-02-menu.png` |
| 12 | Fixed: one sheet | `390-light-08-mainnet-confirm.png` |
| 13 | Fixed | `1440-light-32-offline-badge.png`, sheet 16 |
| 14 | Fixed: HashScan is a link; Forget me and Export key now describe what exists | `1440-light-18-privacy.png` |
| 15 | Fixed | `1440-light-11-palette-empty.png` |
| 16 | Fixed | `1440-light-06-settings.png` |
| X, GitHub | Accepted: now on the later list | — |

**New findings**

- **FAIL · low · Toast** (`1440-light-29-switched-toast.png`, `390-dark-29-switched-toast.png`): the toast is "Switched to Mainnet" as bare text, with no icon. Acceptance §Toasts says each toast carries its logo. **Fix:** add the network or globe icon on the left.
- **FAIL · low · Can't says what** (`390-light-20-offline.png`): the link notice's button is replaced by a bare "Offline", which reads like a status, not a disabled action. **Fix:** keep "Switch to Mainnet", disabled, with "Offline" next to it.

**Acceptance items settled this round**

- Now PASS:
  - maintenance (27), rate-limited (28) and `/dev` (27–28; returns 404 in production builds)
  - the switch toast (29)
  - palette switch network (30)
  - a notification opening its page (31)
  - offline (20, 32)
- Still UNKNOWN, each waiting on a later to-do:
  - palette series and rounds (Series page)
  - "See all in Activity" (Activity page)
  - phone bottom bar (needs a page action)
  - the "· nothing was sent" toast (needs a draft from the ticket)
  - motion (stills only)

**Overall: FAIL.** No high findings remain. Two mediums are still failing: #5 (Abu's call on the pink) and #7 (the dev "1 Issue"), plus two new lows. This was round 2 and FAILs remain, so the builder keeps fixing them and lists #5, #7 and the two lows in the stage report with these screenshots.

## Builder, after round 2 (5 Dec)

- **Toast (low): fixed** in `9d58e2b`. The switch toast carries the network's mark (Wrench in the success colour for Testnet, Globe for Mainnet); every other alert carries the bell unless it passes its own logo (`notify({ icon })`).
- **Can't says what (low): fixed** in `192b960`. Offline, the link notice and the badge keep "Switch to Mainnet", disabled, as "Switch to Mainnet · Offline" (`SYSTEM.offlineAction`).
- **#7 (medium): resolved.** The dev server's own collector: the dev log for the capture window (01:02:23–01:05:07) holds no browser error, and three repeat runs of those two pages (`issue2.mjs`) showed no badge. All shots were taken again from the production build (`next build`, `next start -p 3004`, 14 static routes), which has no overlay; a scan of the 192 shots for the overlay's red finds none. Only 26–28 (`/dev`, `/dev/error`) come from the dev server, by design: they return 404 in production.
- **#5 (medium): with Abu.** White on `#ff37c7` is 3.2:1; `#131313` would be 5.9:1. Written in `context/design/DESIGN.md` under "Proposed changes to the look". Closed once he decides.
- **Still UNKNOWN, each owned by a later to-do (PLAN S02 Shell sub-bullet):** palette rounds and series and the phone bottom bar (Markets), "See all in Activity" (Activity), the "· nothing was sent" toast (the ticket's drafts, Markets), motion (walked in the e2e pass, not stills). Connect makes its wallet rows read "Offline" (round 2, #6).
