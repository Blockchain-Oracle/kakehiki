# S07 · Voice panel · ui-critic, round 2

**Date:** 2026-12-06. **Round:** 2 of 2 (the last). Only the round-1 FAILs and what these changes broke are judged.
**Read (all 8, `shots/S07-voice-r2/`):** 1440-limit-borrow, 1440-offline-retry, 1440-retry-answered, 1440-card-figure-pinned, 1440-talk-to-agent-mic-blocked, 1440-light-guardian-fact-compact, 390-limit-series-sheet, 390-explain-link-and-call-card.
**Also read:** round 1 (`S07-voice-ui-critic.md`), the brief (`S07-voice-r2-brief.md`), `acceptance/S07.md`, `design/DESIGN.md`, the rubric. Code: `voice/voice-panel.tsx`, `voice/voice-root.tsx`, `voice/call.ts`, `voice/cards.ts`, `voice/store.ts`, `copy/voice.ts`, `server/voice/turn.ts`, `facts.ts`, `target.ts`, `borrow/borrow-page.tsx` (`useVoiceSeed`), `globals.css` (`.voice-orb`, `.voice-panel`), `packages/core/src/graph.ts` (voice conditions), `shell/page-notices.tsx`.
**Shots vs build:** the brief says every shot is `ac699a3`. But the compact limit line is cut after two lines ("…minutes are used ·…") in 1440-offline-retry, 1440-retry-answered, 1440-card-figure-pinned and 390-explain-link-and-call-card. The light shot shows it in three lines, which matches the code (`line-clamp-3`). Those four shots probably predate `ac699a3`. They are judged as shot (N2).

## Round-1 findings, re-judged
| # | Verdict | Shot or code |
|---|---|---|
| 1 Card turn written three times | PASS | 1440-card-figure-pinned: the bubble keeps only "You owe $0.44, so that repays all of it."; the card holds the read-back. 390-explain-link-and-call-card: the call turn writes no bubble. Code: `withCard` → `show: ""`, and "press Confirm" is only in `say` |
| 2 Visitor chips all end in "Connect" | PASS | 1440-limit-borrow (guardian, HBAR, House), 390-limit-series-sheet (BTC, 5-minute, House). 1440-retry-answered: two chips answered with no account. Code: the House's agents answer anyone (`target.ts`) |
| 3 Caption against the screen's words | UNKNOWN (code done) | `StateLine` shows "Speaking" once the answer is in the conversation; `Bubble` gets the `accent1` rule. No live call could be shot |
| 4 Change equals Confirm | PASS (code) | Call: the ticket without `review`. Repay: `do=repay&usd=…&edit=1`, read by `useVoiceSeed`. Top-up, budget, treasury and delete each have their own target; `hrefWithCard(card, "change")` |
| 5 The limit's fix is out of place | PASS | 1440-limit-borrow, 390-limit-series-sheet: "Connect a wallet" sits where Start was, under the line. 1440-retry-answered: it stays there after typed turns. N7 covers the code path that loses it |
| 6 The orb block keeps 40 % of the sheet | PASS | 390-explain-link-and-call-card: one row (40 px orb, line, button), no idle prompt, and the top bubble fades under the row. 1440-retry-answered: the same row |
| 7 The sheet doesn't match the account sheet | PASS | 390 shots show the kit's handle. Code: swipe on the handle and header (80 px), Escape at every width, a top shadow, still non-modal |
| 8 No next action or links | PASS | "Borrow and its guardian ›", "HBAR rounds ›" (1440-retry-answered); "Your loan ›" (light); "How a round works ›" (390-explain…). N4 covers where two of them go |
| 9 Explain answers start off the question and run long | **FAIL · low** | Guardian: one sentence that answers (1440-retry-answered): PASS. Round: it leads with the answer, but the second sentence packs three more facts. That is 49 words, 5 lines at 390 and about 18 s of a visitor's 180 s (390-explain-link-and-call-card). **Fix:** keep the first sentence and "A right side pays $1 a share."; leave the tie rule and the oracle to "How a round works ›" |
| 10 Chips vanish after the first turn | PASS | 1440-retry-answered, 390-explain…: one row above the composer, without what was asked. N1 covers desktop |
| 11 A failed typed turn says nothing | PASS | 1440-offline-retry: "No connection · it didn't send" with Retry. 1440-retry-answered: Retry replaced it with the answer. N8 covers Start talking offline |
| 12 Every state has a screenshot | **FAIL · medium** | Now shot: mic-blocked, offline, Talk to {name}, light. Still UNKNOWN: unsupported (the dimmed nav orb and its tooltip), voice-down, Thinking, Listening, Speaking, Still there?, a confirmed card's result, the closed-panel toast, other tab, network switch, critical alert, Hide amounts, a typed and a spoken turn in one conversation, the call kept across pages, Settings → Voice, the tour step, idle (pink orb), and 1024 and 1280. **Fix:** shoot without a call: unsupported (delete `RTCPeerConnection` before load), voice-down (block `/api/voice`), Thinking (throttle `/api/voice/text`), Hide amounts and the network switch (the House-claim repay card), Settings → Voice, the tour step, idle (a new day or a wallet), and 1024 and 1280. Everything that needs a live call or a signature goes to the e2e walk with a connected wallet, which lifts the voice limit |
| 13 "20.00 HBAR" | PASS | 1440-light-guardian-fact-compact: "20 HBAR", the same as the table |
| 14 Minutes left round up | PASS (code) | `MinutesLeft`: rounds down, m:ss under 5 min, hidden at 0. Every shot hides it at 0 |
| 15 Copy repeats | PASS | Header count hidden at 0 (all shots); "Today's 3 voice minutes are used · back in 18 h" (1440-limit-borrow, 390-limit-series-sheet); "You ended the call" and "Ended after 50 s of quiet" (code, 20 + 30 s). N2 and N3 cover how the line breaks |
| 16 Idle orb's dusty mauve | PASS | Limit and mic-blocked: grey and still (1440-limit-borrow, 1440-talk-to-agent-mic-blocked, light). Idle: the brand gradient with no glow and no saturate filter (code); not shot |
| 17 Money card as a sentence, white Confirm | PASS | 1440-card-figure-pinned: "$0.44" with the USDC logo, "Repay your whole loan on testnet" under it, pink Confirm. 390-explain…: the same for "$1.00". The spoken title stays whole (`turn.ts`) |
| 18 A waiting card scrolls away; no dot | PASS | Both card shots: pinned above the chips, and the nav orb carries the pink dot with no live call |
| 19 Same words | PASS | Titles: "Talk to Kakehiki", "Talk to House Guardian". The limit's "Connect a wallet" is the graph's own `voice-daily` fix (`graph.ts:372`), pink like Get started. The reason holds: only a wallet lifts the limit. N6 and N7 cover the leftovers |
| 20 Placeholder contrast | PASS (code) | `placeholder:text-neutral2`; it reads lighter in every shot |
| 21 `warning` for warning words | PASS | `text-warning-ink` on the limit, mic-blocked, unsupported and voice-down lines. The light shot's line is the dark amber |
| 22 Series chips don't follow the series | PASS | 390-limit-series-sheet: "What's BTC doing?", "What is a 5-minute round?" |
| 23 Typed turns say "Thinking…" | PASS (code) | `sendText` sets `voiceLabel(parseUtterance(text))`, and the list shows it. Not shot |
| 24 "Still there?" has no question | PASS (code) | `StillThere`: "Still there? · ends in {s} s" beside I'm here. Not shot |
| 25 A done card's link reads "Open" | PASS (code) | A HashScan result uses the kit's `HashscanLink` ("Transaction"); other links use `accent1-ink`. Not shot |
| 26 References not recorded | **FAIL · low** | DESIGN.md still has no Voice panel row, and no sheet of the two Refero screens is under `context/design/sheets/`. **Fix:** add the row (the pick, its URL, what was taken) and save both screens as a sheet |

## New FAILs from these changes

### Medium
- **N7. FAIL · medium · Must-have: a "can't" links its fix; Acceptance 10** (code: `call.ts` `sendText`, `voice-panel.tsx` `useRunFix` and `Controls`).
  - At the limit, a typed question that is refused replaces the limit's button with its own fix. A visitor who types "What's my balance?" turns "Connect a wallet" into "Get started", the label #19 says is wrong at the limit. `FixButton` is hidden at the limit, so the refusal gets no button under it.
  - Pressing the fix clears `fix`. Someone who opens Connect a wallet and closes the account panel without connecting comes back to a disabled Start talking with no fix. That is round-1 #5 again; the day is read again only when the panel reopens.
  - **Fix:** keep the limit's fix apart from a turn's fix. Show a turn's fix under its answer, even at the limit. Never clear the limit's fix on run; a connected wallet clears it by reading the day again.

### Low
- **N1. FAIL · low · Craft; Functionality: the chips row hides its third chip at desktop** (1440-card-figure-pinned, 1440-light-guardian-fact-compact).
  - "How does the guardian work?" and "What's HBAR doing?" fill the 336 px row. "What is the House?" sits past the right edge.
  - The scrollbar is hidden and nothing fades, so with a mouse that chip can't be seen or reached.
  - **Fix:** let the row wrap at `md` and up (`md:flex-wrap`), and keep the sideways scroll for the phone. Or fade the right edge whenever the row overflows.
- **N2. FAIL · low · Craft; Acceptance 3 (Limit): the compact limit line loses "back in 18 h"** (1440-offline-retry, 1440-retry-answered, 1440-card-figure-pinned, 390-explain-link-and-call-card).
  - The line ends "Today's 3 voice minutes are used ·…", so it says why but not when.
  - The light shot and the code (`line-clamp-3`) show all three lines, so these shots probably predate `ac699a3`.
  - **Fix:** re-shoot the compact limit at 390 and 1440 dark to confirm.
- **N3. FAIL · low · Craft: an orphan on the large limit line** (1440-limit-borrow, 390-limit-series-sheet). "…used · back in" / "18 h": the time is alone on the second line. **Fix:** `text-wrap: balance` on the state line, or a no-break space in "in {hours} h".
- **N4. FAIL · low · Functionality: answer links that go nowhere or to the wrong series.**
  - On Borrow, "Borrow and its guardian ›" (1440-retry-answered) and "Your loan ›" (light) both link to `/borrow`, the page already open. The click does nothing visible.
  - "How a round works ›" always opens BTC's series (`EXPLAIN_LINK.round`), even when the question was asked on ETH or HBAR.
  - **Fix:**
    - "Your loan ›" → `/portfolio/borrow`;
    - the guardian link → an anchor on Borrow's guardian card;
    - the round link → the series on screen when there is one.
- **N5. FAIL · low · Acceptance 11; Same words: "Talk to {name}" sticks** (code: `store.ts` `agentId` is never cleared; `voice-root.tsx` `usePageContext`, `useChips`).
  - After "Talk to House Guardian", every page and every later open from the nav orb keep the title "Talk to House Guardian" and the House agent's chips. That applies on Borrow too, so "page changes change the chips" stops being true.
  - **Fix:** clear `agentId` when the nav orb opens the panel, and when the call ends away from that agent's page.
- **N6. FAIL · low · Same words: "Talk to House Guardian" over chips that speak about it** (1440-talk-to-agent-mic-blocked).
  - The title addresses the agent, but the chips name it in the third person: "What did House Guardian do last?", "Why did House Guardian skip today?".
  - Beside them, the page's own Ask box asks the agent directly: "Why did you act last time?".
  - **Fix:** under "Talk to {name}", word the chips to the agent, the way the Ask box does ("What did you do last?"). Check that the parser reads "you" as the agent on screen.
- **N8. FAIL · low · Must-have: says so before offline** (code: `call.ts` `startVoice`; `shell/page-notices.tsx`).
  - Offline, the shell shows its notice and the ticket's actions read "Offline", but the panel's Start talking and send stay live.
  - Start goes on to "Voice isn't answering right now · type instead", and typing can't work either.
  - **Fix:** read `useOnline` in the panel. While offline, Start talking and send read "Offline" and are disabled, as the ticket's are.

## Rubric lines
**§1 The four criteria**
| Criterion | Verdict | Shots | Findings |
|---|---|---|---|
| Design quality (x2) | PASS | 1440-card-figure-pinned, 390-explain-link-and-call-card, 1440-light-guardian-fact-compact | The answer is written once, and the card is a figure with its logo and a pink Confirm. The orb folds into a row during a conversation and is grey for every "can't". It holds together in light and dark |
| Originality (x2) | PASS, judged against the brief's description of the reference | 1440-limit-borrow, 390-limit-series-sheet | The reference's voice mode (large orb, its state, round controls) in the account panel's chrome, folding into a row once talking starts. Images still unsaved (26) |
| Craft | **FAIL**, low | 1440-card-figure-pinned, 390-explain…, 1440-limit-borrow | N1, N2, N3. Nothing else is clipped or overlapping; light reads well. 1024 and 1280: UNKNOWN |
| Functionality | **FAIL**, medium | 1440-limit-borrow, 1440-retry-answered | Five-second test passes: a visitor's chips answer, the limit's fix sits where Start was, and a failed send retries. Fails on N7 (medium), and on 9, N4 and N5 (low) |

**§2 Product must-haves**
| Line | Verdict | Shots / finding |
|---|---|---|
| Every state has a screenshot and a design | **FAIL**, medium | 12 |
| Every "can't" says why and links the fix | **FAIL**, medium | As shot PASS: the limit with Connect a wallet (1440-limit-borrow, 390-limit-series-sheet), and mic-blocked with how to allow (1440-talk-to-agent-mic-blocked). Code: N7 |
| Says so before offline | **FAIL**, low | N8. A failed send says so with Retry (1440-offline-retry) |
| A result with a life after it offers the next action | PASS | 8 (1440-retry-answered, light, 390-explain…); N4 covers the targets |
| Says what it did, where, what's next; its toast opens it | UNKNOWN | No confirmed card or toast shot. Code: the toast has Open, and a HashScan result has a Transaction link |
| What waits on the person sits on top | PASS | 18 (1440-card-figure-pinned, 390-explain…) |
| First-time tip, once | UNKNOWN | The tour's `talk` step isn't shot |
| Anyone else understands who is talking | PASS as shown | The person's bubbles sit right and the answers left, under one title |
| Reachable by clicking; every mention links | PASS | 8 |
| Same words on every surface | **FAIL**, low | N6; N7 relabels the limit's fix |

**§3 Banned defaults**
| Line | Verdict | Shots / finding |
|---|---|---|
| Too much text | PASS | 1 is fixed (1440-card-figure-pinned). The round answer's length is 9 (low) |
| Same components every time | PASS | Unchanged |
| Hand-rolled UI where a finished component exists | PASS | The sheet now takes the kit's handle, swipe and Escape (7) |
| Fake or placeholder brand marks | PASS | The real USDC logo on the cards |
| Default type | PASS | Inter 485/535 |
| Default colour | PASS | The pink is on one element at a time; grey for every "can't" |
| Pills everywhere | PASS | The chips row's pills match the agent page's Ask chips; buttons and cards are rounded rectangles |
| Everything centred | PASS | Only the empty panel is centred; the compact row and the conversation are aligned to the sides |
| Decoration in place of content | PASS | The orb's colour and motion carry the state (16) |
| Motion with no job | PASS (code) | Unchanged |
| Copy tells | PASS | All shots |

## Acceptance list (S07)
| # | Verdict | Shots / finding |
|---|---|---|
| 1 Orb in the nav; Talk to {name}; unsupported | PASS as far as shown | Nav orb with its dot (1440-card-figure-pinned, 390-explain…); "Talk to House Guardian" (1440-talk-to-agent-mic-blocked). Unsupported tooltip: UNKNOWN |
| 2 Panel: chrome, phone sheet, open across pages, one conversation | PASS as far as shown | 368 px at 1440; at 390 a sheet with the handle (7). Open across pages, and typed and spoken turns in one list: UNKNOWN |
| 3 States | **FAIL**, low (N2) | Mic permission: PASS (1440-talk-to-agent-mic-blocked). Card on screen: PASS. Limit: PASS large, compact cut as shot (N2). Idle, Listening, Thinking, Speaking, After an action, Silence and Error: UNKNOWN |
| 4 Session route | PASS (round 1) | No call possible today |
| 5 Fact fast path | UNKNOWN | Timing doesn't show in stills |
| 6 Agent turn | UNKNOWN | Not shot |
| 7 Choosing the target | UNKNOWN | Not shot |
| 8 Writes become cards | PASS as far as shown | Read-back, figure, Confirm, Change and Not now (1440-card-figure-pinned, 390-explain…); Change by code (4). Confirm → wallet → result, and the toast: UNKNOWN |
| 9 Readback guard | UNKNOWN | A test, not UI |
| 10 Refusals in the graph's words; Hide amounts | **FAIL**, medium (N7) | The limit line and its fix are the graph's (1440-limit-borrow). Hide amounts: UNKNOWN (code: `useMoney` on the figure) |
| 11 Interruptions | **FAIL**, low (N5) | Chips change with the page until "Talk to {name}" is used. Other tab, critical alert, network switch, and the call kept across pages: UNKNOWN |
| 12 Transcripts, surface, daily minutes | PASS as far as shown | The limit on open with its fix. DB rows and `surface: "voice"`: UNKNOWN |
| 13 Settings → Voice | UNKNOWN | Not shot |
| 14 Screens at 390 and 1440; reviews | **FAIL**, medium (12) | Both reviews are done; many states are still unshot |

## Counts
Round-1 findings: 22 PASS, 3 FAIL (9, 12, 26), 1 UNKNOWN (3). New: 8 FAIL (N1–N8). Rubric §1: 2 PASS, 2 FAIL. §2: 4 PASS, 4 FAIL, 2 UNKNOWN. §3: 11 PASS. Acceptance: 5 PASS, 4 FAIL, 5 UNKNOWN. **Total: 44 PASS, 21 FAIL, 8 UNKNOWN.**

## Overall
**FAIL.** No high FAILs remain. 2 medium (12, N7) and 9 low (9, 26, N1–N6, N8). This was round 2, the last: the FAILs remain, so the builder keeps fixing them, lists each in the S07 stage report with its screenshot, and sends no third round. The live-call states and the confirmed card go to the e2e walk with a connected wallet, which lifts the voice limit.
