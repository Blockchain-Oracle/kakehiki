# Voice: talking to the app and to an agent

Pick and wiring: `../../10-build/research/05-voice-brain-stack-wallets.md` §1 (GPT-Live 1.1 does the talking; our own agent turn (OpenAI models through the AI SDK) does the thinking; speech never sends).

## Where it lives
A round orb in the nav (left of the wallet button) and on every agent's home ("Talk to {name}"). It opens the voice panel: the account panel's chrome (368 px, radius 20, under the nav; a bottom sheet on phones) and it stays open while the person moves between pages. Text chat sits in the same panel; typed and spoken turns share one conversation.

## States
| State | Panel shows | Says |
|---|---|---|
| Idle | Orb, "Ask anything about rounds, your agents or your money", three suggestion chips that change with the page ("How's my guardian?", "Call BTC up for a dollar", "Why did Kumo skip today?") | — |
| Mic permission | Browser prompt; if blocked, `voice-mic-blocked` with how to allow | — |
| Connecting | Orb pulses grey "Connecting…" | — |
| Listening | Orb follows the voice level; live transcript | — |
| Thinking | Orb breathes; "Checking your positions…" (the tool the agent is using, in words) | A short acknowledgment ("let me check") |
| Speaking | Orb and caption; numbers in the caption match the screen | The answer, with "on testnet" where it applies |
| Card on screen | A proposal card in the panel and as a toast if the panel is closed: the read-back of the action with **Confirm** and **Change** | "It's on screen · press Confirm" |
| After an action | Card turns into the result | "Done · it's in your activity · anything else?" |
| Silence 20 s | "Still there?" chip | "I'll hang up if you're done" → ends after 30 s more |
| Ended | Transcript stays; "Start again" | — |
| Limit reached | `voice-daily` | Speaks it once |
| Error | `voice-down`, `voice-unsupported` with "Type instead" | — |

## Rules
- **One brain.** Every spoken question runs the same agent turn, tools, memory and decision records as chat and the scheduled runs, so voice and screen never disagree.
- **Numbers come from live state,** not from the model's arithmetic: the server fills them into the reply; a readback guard corrects any spoken number that differs from the facts.
- **Choosing the target:** the one named ("Kumo"), then the one on screen, then the only one; otherwise it asks ("Which agent: Kumo or Sora?").
- **Writes become cards.** Trades, budgets, autonomy changes, deletes, network switch to Mainnet, treasury signatures: all are cards confirmed by a click and, where needed, a wallet signature. Voice may pause an agent, run a check, switch to Testnet and teach memory without a card, because none of these move money.
- **Refusals in the graph's words,** spoken, with the fix as a suggestion.
- **Hide amounts** (setting) makes it say "amounts hidden" instead of numbers.
- Transcripts are kept with the account (deleted by Forget me) and each voice-triggered decision records `surface: "voice"`.

## Interruptions
| While | This happens | Person sees |
|---|---|---|
| A card is waiting | They confirm on another tab | Card becomes "Confirmed on your other tab" |
| Speaking | A critical guardian alert | Voice stops, says "Your borrow position needs attention", the alert takes the screen |
| Listening | They switch page | The call continues; suggestions change to the new page |
| Any | Network switch | "Switched to {network} · nothing was sent"; drafts cancelled |
