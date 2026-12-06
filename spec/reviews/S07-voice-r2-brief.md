Round 2 of the ui-critic review of Kakehiki's voice panel (S07). This is the last round: judge only the round-1 FAILs and anything these changes broke.

Read your round-1 verdict first: `context/reviews/S07-voice-ui-critic.md`. Then judge the new screenshots in `context/reviews/shots/S07-voice-r2/` against the same sources: `context/acceptance/S07.md`, `context/product-fidelity/flows/voice.md`, `context/product-fidelity/look.md`, `context/design/DESIGN.md`, the rubric `~/.claude/skills/plan-mode-brief/references/ui-rubric.md`.

Every shot is production (`kakehiki.84.46.247.92.sslip.io`, web at `ac699a3`) as a visitor whose 3 voice minutes for today were used by the round-1 runs, so no live call could be made today; typed turns still work. Where a shot has a card or a guardian answer, the page's account was set to the House's (`0.0.11736076`) for the turn requests only (a read-only claim, the same way round 1 shot its cards); the nav still reads Get started. 1440 frames are saved at 800 px, so small text is soft: read `apps/web/src/copy/voice.ts` and `packages/core/src/graph.ts` (`voice-daily`) for exact words.
- `1440-limit-borrow`: the panel opened on Borrow: limit line, its fix where Start was, the visitor's Borrow chips.
- `1440-retry-answered`: compact row after two typed turns: "How does the guardian work?" (answer + "Borrow and its guardian ›"), "What's HBAR doing?" (answer + "HBAR rounds ›"); the chips row leaves out what was asked.
- `1440-offline-retry`: the second question sent with the network failing: "No connection · it didn't send" with Retry (the shot before `1440-retry-answered`, whose Retry replaced it).
- `1440-card-figure-pinned`: typed "Repay three dollars" (House's loan is $0.44): the bubble says only what the card doesn't; the card shows "$0.44" with the USDC logo, the action under it, pink Confirm, Change, Not now, pinned above the chips; the nav orb carries its dot.
- `1440-talk-to-agent-mic-blocked`: "Talk to House Guardian" on the agent's home: title, the House agent's chips; the pane blocks the microphone, so it shows mic-blocked. (Since `ac699a3`, at the day's limit it shows the limit instead of asking for the mic.)
- `1440-light-guardian-fact-compact`: light theme; "How's my guardian?" answered with the table's numbers ("1.69", "20 HBAR") and "Your loan ›"; the compact row's limit line in three lines.
- `390-limit-series-sheet`: the sheet on BTC 5 min: handle, title, grey orb, limit line, fix, the series chips (BTC, 5-minute).
- `390-explain-link-and-call-card`: the same sheet after "What is a 5-minute round?" (two sentences + "How a round works ›") and "Call BTC up for a dollar" ($1.00 card pinned), top fade on the list.

What changed since round 1, by your finding number (check each against the shots and the code; don't take my word for it):
1. A card turn's bubble keeps only what the card doesn't say; "It's on screen · press Confirm" is spoken, never written (`server/voice/turn.ts` `withCard` → `show: ""`; capped repay shows only `repayCapped`).
2. Chips by page and by who is asking (`copy/voice.ts` `visitorChips`; `voice-root.tsx` `useChips`): a visitor gets questions voice answers without an account.
3. While speaking, the state line says "Speaking" and the newest assistant bubble carries an `accent1` rule (code: `voice-panel.tsx` `StateLine`, `Bubble`); not shot (no live call possible today).
4. Change has its own target: repay → `/borrow?do=repay&usd=…&edit=1` with the amount focused; call → the ticket without `review=1`; top-up, treasury, budget, delete each their own (`turn.ts`; `cards.ts` `hrefWithCard(card, "change")`).
5. At the limit the fix takes Start talking's place (`Controls`), and keeps it after a typed turn (`call.ts` `sendText`).
6. With turns, the orb block folds into one row (40 px orb, state line, controls); the idle prompt goes; a top fade on the list.
7. The sheet has the kit's handle, closes on a downward swipe (handle and header) and on Escape at every width, with a top shadow; still non-modal.
8. Fact and explain answers carry one quiet link to where their subject lives (`server/voice/facts.ts` `EXPLAIN_LINK` and each fact's link).
9. Explain answers lead with the answer in at most two sentences.
10. The page's chips stay as one row above the composer once turns exist (sideways scroll at 390), minus what was already asked.
11. A failed send adds "No connection · it didn't send" with Retry.
12. Newly shot: mic-blocked, offline, Talk to {name}, light theme, Hide-amounts path is in code (`useMoney` on the figure). Still not shot: unsupported, voice-down, Thinking, Listening, Still there?, a confirmed card's result, the closed-panel toast, other tab, network switch, critical alert, Settings → Voice, the tour step: say UNKNOWN.
13. HBAR in voice uses the Borrow format ("20 HBAR", see the light shot).
14. Minutes left round down, show m:ss under 5 minutes, hide at 0 (code `MinutesLeft`).
15. "You ended the call"; the header count hides at 0; the limit line is now "Today's 3 voice minutes are used · back in 18 h" (hours, not a UTC clock time; the agents' daily-budget lines got the same change); "Ended after 50 s of quiet".
16. Idle orb in brand pink without glow; ended, limit, error, mic-blocked and unsupported in grey without the pulse.
17. Money cards (call, repay, top-up, budget, treasury signature): pink Confirm; the amount as the card's figure with its token's logo, the action under it; the spoken read-back keeps the whole sentence.
18. A waiting card is pinned above the chips and composer until it settles; the nav orb shows its dot while one waits.
19. The panel's title is "Talk to Kakehiki" or "Talk to {name}". The limit's fix says "Connect a wallet" (not "Get started"): a test account doesn't lift the voice limit, only a wallet does, so the nav's "Get started" would promise the wrong thing; the refusal for an account question keeps the graph's `no-account` fix "Get started", which does lead to a test account.
20. The composer's placeholder is `neutral2`.
21. Limit, mic-blocked and voice-down lines use `text-warning-ink`.
22. A series page's chips come from its asset and cadence (`390-limit-series-sheet`: BTC, 5-minute).

Write the verdict to `context/reviews/S07-voice-ui-critic-r2.md`: for each round-1 finding PASS / FAIL / UNKNOWN with the shot or code that shows it, then any new FAIL these changes caused, in the round-1 format.
