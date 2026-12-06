# S07 · Voice panel · ui-critic, round 1

**Date:** 2026-12-06. **Round:** 1 of 2.
**Read (all 11, `shots/S07-voice/`, dark only):** 1440-idle-borrow, 1440-connecting, 1440-speaking-refusal-fix, 1440-ended, 1440-speaking-card, 1440-listening-card-waiting, 390-idle-markets, 390-typed-explain, 390-card-waiting, 390-card-cancelled, 390-limit-on-open.
**Also read:** `context/acceptance/S07.md` (rows and Evidence); `product-fidelity/flows/voice.md`; `product-fidelity/look.md`; `design/DESIGN.md`; the rubric; `reviews/S06-treasury-ui-critic.md` for the format; `reviews/sheets/S02-shell/05-panel.png` (the account panel's sheet). Code: `voice/voice-panel.tsx`, `voice/voice-root.tsx`, `voice/call.ts`, `voice/cards.ts`, `voice/store.ts`, `copy/voice.ts`, `copy/borrow.ts`, `globals.css` (`.voice-orb`, `.voice-panel`), `kit/sheet.tsx`, `shell/account-panel/account-panel.tsx`, `packages/core/src/graph.ts` (voice conditions), `server/voice/facts.ts` and `turn.ts` (refusals, formats).
**References:** the brief names two Refero screens (`2df58c6a…`, `4e576ff5…`): one large orb, its state under it, round mic and hang-up controls. Neither image is saved under `context/design/`, and DESIGN.md has no Voice panel row. So the comparison rests on that description (#26). Against it, the panel follows its reference: orb, state line, a round mic and a red hang-up, fitted into the 368 px chrome with the conversation and composer below.
**Not shot, so not judged (brief):** mic-blocked, unsupported, Thinking, "Still there?", a confirmed card's result, Settings → Voice, "Talk to {name}". Each is UNKNOWN below. Where the code shows something about them, the finding says "(code)".
**Shots vs build:** the idle shots show no minutes left, and the guardian line says "20.00 HBAR". Both probably predate later commits: b5a3b1d reads the minutes on open, and 7c0dfdb uses the Borrow formats. They are judged as shot; a re-shoot settles them (#13, #14).

## High
1. **FAIL · high · Banned: too much text** (1440-speaking-card, 1440-listening-card-waiting, 390-card-waiting, 390-card-cancelled).
   - One repay is written three times in view:
     - the caption: "…Repay your whole loan, forty four cents, on testnet…";
     - the bubble: "You owe $0.44, so that repays all of it. Repay your whole loan, $0.44, on testnet. It's on screen · press Confirm.";
     - the card title: "Repay your whole loan, $0.44, on testnet".
   - "It's on screen · press Confirm" is a spoken line (the "Says" column in flows/voice.md), written above the card it describes. After Not now, the bubble still says "press Confirm" above a card that says "Cancelled" (390-card-cancelled).
   - **Fix:** when a turn yields a card, its bubble keeps only what the card doesn't say ("You owe $0.44, so that repays all of it."). The read-back lives on the card. "It's on screen · press Confirm" is spoken, never written.
2. **FAIL · high · Functionality: every suggestion a visitor gets on Borrow ends in "Connect a wallet"** (1440-idle-borrow, 1440-speaking-refusal-fix).
   - The Borrow chips are "How's my guardian?", "Repay three dollars" and "What's my balance?". For a visitor, each one returns `no-account` (`server/voice/facts.ts:122`, `:172`; `turn.ts:201`). The shot shows the first one refused.
   - Other pages do the same (code, `copy/voice.ts:54–60`):
     - home/Markets: 2 of 3 ("Call BTC up for a dollar", "What are my calls?");
     - Treasury: 2 of 3;
     - Portfolio and Agents: 3 of 3.
   - A judge is a visitor, so the panel's first three offers lead to "Connect a wallet or use a test account".
   - **Fix:** choose chips by who is asking as well as by the page. A visitor gets questions voice can answer without an account: prices and the `explain` topics. On Borrow: "How does the guardian work?", "What's HBAR doing?", "What is the House?". On Markets: "What's BTC doing?", "What is a 5-minute round?", "How are records kept?". Keep the account chips for a connected person.

## Medium
3. **FAIL · medium · Acceptance 3 (Speaking): the caption doesn't use the screen's numbers or words** (1440-speaking-card, 1440-speaking-refusal-fix).
   - The caption says "forty four cents", while the bubble and the Borrow table say "$0.44".
   - The refusal's caption says "…to check your Guardian.", while the bubble under it says "Connect a wallet or use a test account". That is two versions of one answer.
   - (code) The caption is GPT-Live's own transcript, clamped to three lines (`line-clamp-3`). On a long answer, such as the 8-line round explanation, it stops following the speech after three lines.
   - **Fix:** while speaking, set the state line to "Speaking" and mark the newest assistant bubble as the one being said (an `accent1` rule at its left). The panel then shows the answer once, in the server's words and the screen's formats. The alternative is to fill the caption from the `said` event's text instead of the output transcript.
4. **FAIL · medium · Functionality; Acceptance 8: Change does exactly what Confirm does** (1440-speaking-card, 390-card-waiting; code `voice-panel.tsx:264–266`, `:294–303`).
   - On a hand-off card, both buttons push `hrefWithCard(card)`, which is `/borrow?do=repay&all=true&card=…`.
   - Someone who presses Change to repay a different amount lands on the same whole-loan review as Confirm.
   - **Fix:** make Change open Borrow's repay with the amount field focused and editable (drop `all=true`). Confirm keeps going to the review and the wallet step.
5. **FAIL · medium · Must-have: a "can't" links its fix** (390-limit-on-open).
   - The limit line sits under the orb. Its fix, "Connect wallet for more", is an xsmall grey button about 300 px lower, after the three chips, and it looks like a fourth chip.
   - The main action's place holds a disabled "Start talking".
   - **Fix:** in the limit state, put "Connect wallet for more" where Start talking was, directly under the line.
6. **FAIL · medium · Design quality; Craft at 390: the orb block keeps 40 % of the sheet once a conversation starts** (390-typed-explain, 390-card-waiting, 390-card-cancelled).
   - The header, orb, idle prompt and Start talking take about 320 px of the sheet. The conversation gets about 270 px.
   - The idle prompt "Ask anything about rounds, your agents or your money" stays above a running conversation.
   - At the list's top edge, text is cut mid-line with no fade: the "Repay three dollars" bubble (390-card-waiting) and "you give it." (390-card-cancelled).
   - **Fix:**
     - Once turns exist, collapse the block into one row of about 56 px: a 40 px orb, the state line, then Start talking or the mic and hang-up.
     - Drop the idle prompt there.
     - Keep the large orb for the empty panel, and for a live call at desktop.
     - Add a 16 px fade at the list's top edge.
7. **FAIL · medium · Acceptance 2: the phone sheet doesn't match the account panel's sheet** (390-idle-markets, 390-typed-explain, 390-card-waiting).
   - The account panel's sheet (kit `Sheet`; S02 `05-panel.png`) has a grab handle and closes on a downward swipe, on Escape, or on a tap outside. The voice sheet is a fixed `section` with none of these. There is no Escape handler anywhere in `voice/`, so desktop has no Escape either.
   - There is no scrim, so the sheet's top edge cuts the page mid-line: "$43,917.93 / $43,833.43" (390-typed-explain), "Live · ends in 3:15" (390-card-waiting).
   - The sheet is non-modal on purpose: it stays open across pages. **Fix:**
     - keep it non-modal;
     - add the kit sheet's handle (`h-1 w-8 rounded-full bg-neutral3`);
     - close it on a downward swipe and on Escape, at every width;
     - add a top shadow so its edge reads as a layer.
8. **FAIL · medium · Must-haves: a result offers its next action; every mention links** (1440-speaking-card, 1440-listening-card-waiting, 1440-speaking-refusal-fix, 390-typed-explain).
   - "Your loan's health is 1.70 … House Guardian guards it … $0.94 of its budget left" gives no way to the loan or to House Guardian.
   - The round and guardian explanations mention the House, Supra prices and the guardian, with no link to any of them.
   - Cards carry a link; fact answers don't.
   - **Fix:** give each fact or explain turn one quiet link under it, to where its subject lives:
     - "Your loan ›" to the borrow position;
     - "House Guardian ›" to the agent's page;
     - "How a round works ›" to the series page's section.
9. **FAIL · medium · Functionality: explain answers start off the question, and run long for speech** (390-typed-explain, 1440-speaking-refusal-fix).
   - "How does the guardian work?" opens with the Borrow page's subtitle: "Post HBAR as collateral, borrow USDC against it…". The guardian comes second, because `explain.guardian` is `BORROW_COPY.sub` followed by `guardian.noneBody`.
   - "What is a fifteen-minute round?" gets 8 lines, about 60 words. Spoken, that is roughly 20 s of a visitor's 180 s day.
   - **Fix:** lead with the sentence that answers: "A guardian agent watches every price change and repays or adds collateral before liquidation, within the budget you give it." Speak at most two sentences, and let the link from #8 carry the rest.
10. **FAIL · medium · Acceptance 3 and 11: the page's chips vanish after the first turn** (code `voice-panel.tsx:75`; seen in 390-typed-explain, 1440-speaking-refusal-fix).
    - Chips show only while the conversation is empty.
    - So "page changes … change the chips" can only be seen before anything is asked, and a conversation never suggests anything again.
    - **Fix:** once turns exist, keep the page's three chips as one row above the composer. At 390 the row scrolls sideways.
11. **FAIL · medium · Must-have: error and offline states (code)** (`call.ts:330–373`).
    - `sendText` has `try … finally` with no `catch`. A typed question or a chip tap that fails on the network (offline, a dropped connection) gets no answer and no error: the person's bubble just sits there.
    - **Fix:** catch the failure and add the line "No connection · it didn't send", with Retry.
12. **FAIL · medium · Must-have: every state has a screenshot; Acceptance 14** (all shots).
    - The shots are dark only. Light theme, 1280 and 1024 are UNKNOWN.
    - Missing states:
      - mic-blocked;
      - unsupported (the dimmed nav orb with its tooltip, and the panel);
      - voice-down with Type;
      - Thinking, with the tool in words;
      - Listening, with the live transcript (the pending italic bubble);
      - "Still there?";
      - a confirmed card's result;
      - the toast for a card that arrives with the panel closed;
      - "Confirmed on your other tab";
      - a network switch with a waiting card;
      - the critical alert;
      - Hide amounts;
      - a typed and a spoken turn in one conversation;
      - the panel kept across a page change;
      - "Talk to {name}";
      - Settings → Voice;
      - the first-run tour's step on the orb;
      - offline (#11).
    - **Fix:** most of these can be shot in the pane without a wallet:
      - mic-blocked: make the injected `getUserMedia` reject with `NotAllowedError`, the same way the test mic was injected;
      - unsupported: remove `RTCPeerConnection` before load;
      - voice-down and offline: block `/api/voice`;
      - Hide amounts, the network switch (use the House-account repay card as the waiting card), Settings → Voice and "Talk to {name}": shoot them directly;
      - Thinking: ask an agent question.
      - The confirmed result goes to the e2e walk, with a wallet that holds a loan.

## Low
13. **FAIL · low · Acceptance 3: number format** (1440-speaking-card, 1440-listening-card-waiting). The voice line says "against 20.00 HBAR", while the Borrow table beside it says "20 HBAR". The code now uses `BORROW_FMT.hbar` (`facts.ts:181`), so this shot probably predates 7c0dfdb. **Fix:** re-shoot to confirm.
14. **FAIL · low · Functionality: minutes left** (1440-idle-borrow, 390-idle-markets, 1440-ended).
    - The idle shots show no minutes left. b5a3b1d reads them on open, so re-shoot idle.
    - `Math.ceil` (`voice-panel.tsx:47`) rounds up: 2 min 5 s left reads "3 min left today", so a call can end before the header said it would.
    - **Fix:** round down, and under 5 minutes show minutes and seconds: "2:05 left today".
15. **FAIL · low · Copy repeats** (1440-ended, 390-limit-on-open).
    - "Call ended · You ended the call".
    - The header's "0 min left today" sits over "Voice: today's 3 minutes are used · back at 00:00 UTC", inside a panel titled Voice. "00:00 UTC" is also the only zoned time on a page that shows local times ("06:15–06:20").
    - (code) "Ended after a quiet minute" is shown for a call that ends after 20 + 30 s of silence.
    - **Fix:**
      - "You ended the call".
      - Hide the header count at 0.
      - Reword the graph's `voice-daily` line as "Today's 3 voice minutes are used · back in {hours} h". It stays one line on every surface.
      - "Ended after 50 s of quiet".
16. **FAIL · low · Design quality: the idle orb** (1440-idle-borrow, 1440-ended, 390-idle-markets, 390-limit-on-open). `saturate(0.35)` turns the brand pink into a dusty mauve that matches no token, and idle, ended and limit all look the same. **Fix:** show idle in the brand pink without the glow, since it invites a call. Show ended, limit and error in neutral grey without the pulse, so they differ from Connecting.
17. **FAIL · low · Look: the money card** (1440-speaking-card, 390-card-waiting).
    - Confirm is the white neutral button. look.md keeps pink for the money action, as Review uses it.
    - The card is one sentence: the amount isn't shown as a figure, and there is no USDC logo.
    - **Fix:** make Confirm pink on money cards (call, repay, top-up, budget, treasury signature) and white on the rest. Show "$0.44" with the USDC logo as the card's figure, with the action as its line.
18. **FAIL · low · Must-have: what waits on the person sits on top** (code; the card is in view in every shot).
    - A waiting card is an ordinary turn, so later turns push it out of view. 1440-speaking-card already has earlier turns scrolled off.
    - Once the call ends and the panel is closed, the nav orb shows nothing: its dot appears only during a live call.
    - **Fix:** pin a waiting card above the composer until it settles, and show the dot on the nav orb while a card waits.
19. **FAIL · low · Same words** (1440-speaking-refusal-fix, 390-limit-on-open, 1440-idle-borrow).
    - The refusal's fix, "Get started", is a grey xsmall button, while the nav's "Get started" is pink.
    - The limit's "Connect wallet for more" opens the same connect panel under different words.
    - The nav button's label is "Talk to Kakehiki"; the panel's title is "Voice".
    - **Fix:** use one word and one weight for the connect gate. Title the panel "Talk to Kakehiki", or the agent's name when "Talk to {name}" opened it.
20. **FAIL · low · Craft: contrast** (all shots). The composer placeholder "Type a question" is `neutral3` on `surface2`, about 3.2:1. **Fix:** use `neutral2`.
21. **FAIL · low · Craft (code; light theme UNKNOWN):** the limit, mic-blocked and voice-down lines use `text-warning`. DESIGN.md asks for `warning-ink` where the warning itself is the words. **Fix:** use `text-warning-ink`.
22. **FAIL · low · Acceptance 3 (code): chips on a series page don't follow the series.**
    - `chips.markets` is fixed to "What's BTC doing?" and "Call ETH down for a dollar", so `/markets/hbar/15m` offers questions about BTC and ETH.
    - 390-idle-markets shows the home set, because the nav's Markets is `/`. The "Markets set" the brief names never appears in a shot.
    - **Fix:** build a series page's chips from its asset and cadence.
23. **FAIL · low · Acceptance 3, Thinking (code):** a typed turn shows the generic "Thinking…" (`voice-panel.tsx:87`). The label naming the tool in words comes only on a call. **Fix:** return the label for typed turns too, and show it in place of "Thinking…".
24. **FAIL · low · "Still there?" (code; `voice-panel.tsx:88–102`).** Only an "I'm here" button appears; the question and the time left are never written. With the sound low, the person sees a button and no question. **Fix:** show "Still there? · ends in 30 s" beside I'm here.
25. **FAIL · low · Link style (code):** a done card's link reads "Open", underlined in `neutral1`. It isn't the explorer-link style with HashScan's mark (S06 #5). **Fix:** "Repay on HashScan", with the mark, in `accent1-ink`.
26. **FAIL · low · References not recorded.** DESIGN.md has no Voice panel row, and the two Refero screens aren't saved, so this review could compare only against their description. **Fix:** add the row (the pick, its URL, what was taken) and save both screens as a sheet under `context/design/sheets/`.

## Rubric lines
**§1 The four criteria**
| Criterion | Verdict | Shots | Findings |
|---|---|---|---|
| Design quality (x2) | **FAIL**, medium | 1440-speaking-card, 390-card-waiting, 390-typed-explain | Holds the look: surface1 panel, 368 px, radius 20, Inter, one pink, round controls under the orb, as the reference has them. Fails on: the card's action written three times (1); the phone layout once a conversation starts (6); the off-palette idle orb (16); the card as a sentence (17) |
| Originality (x2) | PASS, judged against the brief's description of the reference | 1440-idle-borrow, 1440-connecting, 390-idle-markets | A voice mode (large orb, its state, round mic and hang-up) fitted into the account panel's chrome, with the conversation and composer below. Talking comes first. Not a template. The reference images couldn't be compared (26) |
| Craft | **FAIL**, medium | 390-card-waiting, 390-typed-explain, 1440-speaking-card | Cut lines at the list's edge and behind the sheet (6, 7); "20.00 HBAR" against "20 HBAR" (13); placeholder contrast (20); `warning` used for warning words (21). At 1440, nothing inside the panel is clipped or overlapping. Light theme, 1024 and 1280: UNKNOWN |
| Functionality | **FAIL**, high | 1440-idle-borrow, 1440-speaking-card, 390-limit-on-open | It passes the five-second test: "Voice · Ask anything · Start talking · three suggestions · Type a question". But: a visitor's chips all lead to a refusal (2); Change equals Confirm (4); the limit's fix is out of place (5); answers start off the question (9); chips vanish after the first turn (10); a failed typed turn says nothing (11) |

**§2 Product must-haves**
| Line | Verdict | Shots / finding |
|---|---|---|
| Every state has a screenshot and a design | **FAIL**, medium | 12, 11 |
| Every "can't" says why and links the fix | **FAIL**, medium | 5 (390-limit-on-open). PASS on 1440-speaking-refusal-fix: the graph's line, with Get started under it. Mic-blocked: UNKNOWN |
| Says so before offline | UNKNOWN | No offline shot. (code) A typed turn fails silently (11) |
| A result with a life after it offers the next action | **FAIL**, medium | 8 |
| Says what it did, where, what's next; its toast opens it | UNKNOWN | No confirmed card or toast shot. The cancelled card says "Cancelled" (390-card-cancelled). (code) The done card's link is "Open" (25) |
| What waits on the person sits on top | **FAIL**, low | 18. The waiting card is in view with its pink tint in 1440-listening-card-waiting and 390-card-waiting, but nothing keeps it there |
| First-time tip, once | UNKNOWN | The first-run tour has a `talk` step (code); not shot |
| Anyone else understands who is talking | PASS as shown | The person's bubbles sit right, Kakehiki's answers left, with one speaker. An agent answering under "Talk to {name}": UNKNOWN (19 on the title) |
| Reachable by clicking; every mention links | **FAIL**, medium | 8 |
| Same words on every surface | **FAIL**, low | 19, 15 |

**§3 Banned defaults**
| Line | Verdict | Shots / finding |
|---|---|---|
| Too much text | **FAIL**, high | 1 (1440-speaking-card, 1440-listening-card-waiting, 390-card-waiting, 390-card-cancelled). The long explain answers are 9 (medium) |
| Same components every time | PASS | The reference's voice-mode layout, fitted into the panel |
| Hand-rolled UI where a finished component exists | PASS | The kit's `Sheet` is modal, and the panel must stay open over the page across pages, so a fixed panel is justified. It should still take the sheet's handle, swipe and Escape (7) |
| Fake or placeholder brand marks | PASS | None in the panel; the page's BTC logo is real |
| Default type | PASS | Inter 485/535, as look.md chose |
| Default colour | PASS | The orb's gradient is the brand pink on one element. 16 covers its idle tone |
| Pills everywhere | PASS | Chips and bubbles are radius-16 rectangles and buttons are rounded rectangles. The only circles are the mic and hang-up, the reference's controls |
| Everything centred | PASS | The orb block is centred, as in the reference; the conversation is aligned left and right |
| Decoration in place of content | PASS | The orb carries the call's state: grey pulse while connecting, the voice level while listening, breathing while thinking, a glow while speaking. 16 covers its idle tone |
| Motion with no job | PASS (code) | Every orb animation maps to a state, and reduced motion is honoured by the global rule. The motion itself is UNKNOWN in stills |
| Copy tells | PASS | All shots |

## Acceptance list (S07)
| # | Verdict | Shots / finding |
|---|---|---|
| 1 Orb in the nav; Talk to {name}; unsupported | PASS as far as shown, otherwise UNKNOWN | The nav orb sits left of the bell at 1440 and 390, with a live dot during a call (1440-connecting). "Talk to {name}" and the unsupported tooltip: not shot |
| 2 Voice panel: chrome, phone sheet, open across pages, one conversation | **FAIL** (7) | 1440 shots: 368 px, radius 20, under the nav. PASS. 390: a bottom sheet, but without the account sheet's handle, swipe and Escape. Open across pages, and typed and spoken turns mixed: UNKNOWN |
| 3 States | **FAIL** (3, 6, 10, 13, 14, 22, 23) | Idle with three page chips (1440-idle-borrow, 390-idle-markets): PASS (2 covers the visitor's chips). Connecting (grey orb, "Connecting…"): PASS. Listening: the still passes; the level and live transcript are UNKNOWN. Speaking: FAIL (3). Card on screen: PASS in shape (1). Ended, with the transcript kept and Start again: PASS (15). Limit: PASS, with 5 on its fix. Mic permission, Thinking, After an action, Silence and Error: UNKNOWN |
| 4 Session route | PASS as shown | Between 1440-connecting and 1440-listening-card-waiting a call connected and reached Listening. The server side isn't visible in stills |
| 5 Fact fast path | UNKNOWN | Timing doesn't show in stills; Evidence reports the answer sent 0.1 s after the question |
| 6 Agent turn | UNKNOWN | Not shot |
| 7 Choosing the target | UNKNOWN | Not shot |
| 8 Writes become cards | **FAIL** (4, 1, 17) | Card with the read-back, Confirm, Change and Not now, capped to $0.44: PASS (1440-speaking-card, 390-card-waiting). Cancelled: PASS (390-card-cancelled). Confirm → wallet → result, the toast, and the actions that need no card: UNKNOWN |
| 9 Readback guard | UNKNOWN | A test, not UI |
| 10 Refusals in the graph's words; Hide amounts | PASS as far as shown, otherwise UNKNOWN | 1440-speaking-refusal-fix: "Connect a wallet or use a test account", with Get started under it. The spoken version adds words (3). Hide amounts: not shot |
| 11 Interruptions | **FAIL** (10), otherwise UNKNOWN | (code) Chips can't change on a page switch once anything has been asked. Other tab, critical alert, network switch, and the call kept across pages: not shot |
| 12 Transcripts, surface, daily minutes | PASS as far as shown, otherwise UNKNOWN | The daily limit on open (390-limit-on-open) and the minutes in the header: PASS (14 is low). The DB rows and `surface: "voice"`: not shown in UI |
| 13 Settings → Voice | UNKNOWN | Not shot |
| 14 Screens at 390 and 1440; reviews | **FAIL** (12) | Dark only. Most states unshot |

## Overall
**FAIL.** 2 high, 10 medium and 14 low FAILs. This is round 1 of 2. Fix the FAILs, shoot the states in item 12 (most can be shot in the pane by stubbing the mic, WebRTC and the route; the confirmed card goes to the e2e walk with a wallet that holds a loan), and send only those for round 2. No change to look.md is proposed.
