ui-critic review of Kakehiki's voice panel (S07, PLAN "S07 · Voice"), round 1.

Judge against:
- the acceptance list `context/acceptance/S07.md` ("Must be true at the end", rows 1–3, 8, 10, 11, 13) and its Evidence lines (what ran on production),
- the flow `context/product-fidelity/flows/voice.md` (Where it lives, States, Rules, Interruptions),
- the approved look `context/product-fidelity/look.md` and `context/design/DESIGN.md`,
- the panel reference the build followed: a voice mode with one large orb, its state under it and round mic / hang-up controls (Refero screens `2df58c6a-3018-4698-8483-9c0e62b1ed4c` and `4e576ff5-5fc2-4932-aa4f-8c07983a9aa1`), fitted into the account panel's 368 px chrome with the conversation and a typed composer under it,
- the rubric `~/.claude/skills/plan-mode-brief/references/ui-rubric.md`.

Shots: `context/reviews/shots/S07-voice/` (dark only; the browser pane saves 1440-wide frames at 800 px, so small text in those is soft: read the copy file for exact words). Every shot is production (`kakehiki.84.46.247.92.sslip.io`), with real calls to GPT-Live over WebRTC and a test mic that played spoken questions.
- `1440-idle-borrow`: the panel opened from the nav orb on Borrow, before a call (chips are the Borrow set).
- `1440-connecting`: just after Start talking.
- `1440-speaking-refusal-fix`: speaking the visitor's refusal to "How's my guardian?", with the fix button (Get started) under the answer; the earlier turn ("What is a fifteen-minute round?") above it.
- `1440-ended`: after End call: the transcript stays, Start again.
- `1440-speaking-card`: "Repay three dollars of my loan" with the page's account set to the House's (a read-only claim): the capped card with Confirm / Change / Not now while GPT-Live speaks.
- `1440-listening-card-waiting`: the same card after the speech, back to Listening.
- `390-idle-markets`: the bottom sheet opened on Markets (chips are the Markets set).
- `390-typed-explain`: a typed question ("How does the guardian work?") answered in the Borrow screen's words.
- `390-card-waiting`: typed "Repay three dollars" (House's account as the page's): the capped card.
- `390-card-cancelled`: the same card after Not now.
- `390-limit-on-open`: the sheet opened after the visitor's day was used: "0 min left today", the limit line, Start disabled, Connect wallet for more; chips and typing still work.

Code for what the stills can't show: `apps/web/src/voice/voice-panel.tsx` (panel, orb, state line, controls, chips, bubbles, cards, composer), `apps/web/src/voice/voice-root.tsx` (nav orb, chips by page, autostart, alerts), `apps/web/src/voice/call.ts` (states), `apps/web/src/voice/cards.ts` (card results, other tabs), `apps/web/src/app/globals.css` (`.voice-orb`, `.voice-panel`), copy in `apps/web/src/copy/voice.ts`.

Not shot, so not judged: the mic-blocked and unsupported states (the pane grants the mic), Thinking during a slow agent question (fact answers land in 0.1 s), "Still there?" (needs 20 s of silence on a call; the visitor's daily minutes were used by the runs), a confirmed card's result (needs a wallet with a loan), Settings → Voice, "Talk to {name}" on an agent's home.

Write the verdict to `context/reviews/S07-voice-ui-critic.md`, in the S06 review's format (High / Medium / Low, each FAIL with the shots it is seen in and a concrete fix).
