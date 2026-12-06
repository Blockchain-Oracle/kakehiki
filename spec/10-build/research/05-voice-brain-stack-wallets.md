---
title: Voice agent, agent brain, Abu's usual stack, and Hedera wallet connection
last_verified: 2026-12-04
sources:
  - https://developers.openai.com/api/docs/guides/live.md
  - https://developers.openai.com/api/docs/guides/live-delegation.md
  - https://developers.openai.com/api/docs/guides/voice-webrtc.md
  - https://developers.openai.com/api/docs/guides/voice-server-controls.md
  - https://developers.openai.com/api/docs/guides/voice-agents.md
  - https://developers.openai.com/api/docs/guides/live-conversations.md
  - https://developers.openai.com/api/docs/models/gpt-live-1.1.md
  - https://developers.openai.com/api/docs/models/gpt-live-1.md
  - https://developers.openai.com/api/docs/models/gpt-realtime-2.1.md
  - https://developers.openai.com/api/docs/guides/realtime.md
  - https://developers.openai.com/api/docs/pricing.md
  - https://developers.openai.com/api/docs/changelog.md
  - https://openai.com/index/introducing-gpt-live-1-in-the-api/
  - https://github.com/openai/openai-agents-js/blob/main/examples/live/README.md
  - https://elevenlabs.io/docs/eleven-agents/overview.md
  - https://elevenlabs.io/docs/eleven-agents/customization/llm.md
  - https://elevenlabs.io/docs/eleven-agents/customization/realtime-models.md
  - https://elevenlabs.io/docs/eleven-agents/customization/llm/custom-llm.md
  - https://elevenlabs.io/docs/eleven-agents/customization/tools/client-tools.md
  - https://elevenlabs.io/docs/eleven-agents/customization/tools/webhook-tools.md
  - https://elevenlabs.io/docs/eleven-agents/customization/tools/tool-configuration/tool-interruptions.md
  - https://elevenlabs.io/docs/eleven-agents/customization/personalization/dynamic-variables.md
  - https://elevenlabs.io/docs/eleven-agents/libraries/react.md
  - https://elevenlabs.io/docs/overview/capabilities/speech-engine.md
  - https://elevenlabs.io/docs/eleven-api/guides/cookbooks/speech-engine.md
  - https://elevenlabs.io/docs/eleven-api/resources/libraries/speech-engine/javascript-sdk-reference.md
  - https://elevenlabs.io/docs/help-center/product/eleven-agents/how-much-does-eleven-agents-cost.md
  - https://elevenlabs.io/pricing/agents
  - https://elevenlabs.io/docs/overview/models.md
  - https://platform.claude.com/docs/en/models/overview.md
  - https://code.claude.com/docs/en/agent-sdk/overview.md
  - https://ai-sdk.dev/docs/reference/ai-sdk-core/tool-loop-agent
  - https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling
  - https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data
  - https://ai-sdk.dev/providers/ai-sdk-providers/anthropic
  - https://github.com/taskforcesh/bullmq/blob/master/docs/gitbook/guide/job-schedulers/README.md
  - https://github.com/timgit/pg-boss/blob/master/docs/api/scheduling.md
  - https://www.inngest.com/docs/self-hosting
  - https://github.com/hashgraph/hedera-wallet-connect
  - https://registry.npmjs.org (npm view, 2026-12-04T14:20–14:24Z)
---

# Voice agent, agent brain, Abu's usual stack, Hedera wallet connection

**What this is.** Research for the build of the Hedera minute-scale prediction markets + AI trading
agents web app (testnet and mainnet, desktop and mobile web). Four questions: (1) which voice stack
lets a user talk to their agent with tools kept server-side, (2) how to run the Claude agent brain and
schedule proactive agents on a self-hosted (Coolify) server, (3) what Abu's past projects use and how
they let a visitor in without a wallet, (4) which Hedera wallet connection to use.
**When to read it.** Before writing the build plan's voice, agent-runtime, onboarding and wallet stages.
Facts are cited inline; opinions sit only under headings marked "Analysis (not from sources)".
Abu's repo paths are absolute; line numbers were read on 2026-12-04.

---

## 1. Voice agent

### 1.1 What "GPT Live" is today (OpenAI)

"GPT Live" is OpenAI's **GPT-Live** model family on the **Live API** (`v1/live/sessions`). It is a
separate product from the older Realtime API (`v1/realtime`).

| Fact | Value | Source |
|---|---|---|
| GPT-Live-1 general availability | Sep 10, 2026: "now generally available in the API. Build full-duplex voice conversations that can continue while a backend model or agent handles reasoning and tools." | changelog [1] |
| The "new update" Abu mentioned | **GPT-Live-1.1**, Nov 19, 2026: "improves pronunciation, accent consistency, and transcription in multilingual voice conversations" | changelog [1] |
| Model IDs | `gpt-live-1.1` (current). `gpt-live-1` has status "Deprecated" and "shuts down on June 1, 2027" | [2] [3] |
| What it does | "GPT-Live handles a spoken conversation while a backend agent looks up information, uses tools, and completes tasks. It can listen while speaking (**full duplex**). Sending work to the backend is called **delegation**." | [4] |
| Endpoint | Live `v1/live/sessions` only. Not Chat Completions, Responses or `v1/realtime` | [2] |
| Modalities | Input audio and text; output audio and text | [2] |
| Two delegation modes | **Responses delegation**: OpenAI runs a Responses backend model (docs start with `gpt-6-luna`, or `gpt-6-sol` for harder tasks). **Client delegation**: "connect any model, agent harness, or service your application runs" | [4] [5] |
| Client delegation event | `session.delegation.created` carries `offset_ms`, `delegation.id`, `delegation.target`; "It does **not** contain the user's utterance or task text. Use the transcript events and application state" | [5] |
| Returning results | `session.commentary.append` (said aloud, paraphrased), `session.thinking.append` (silent facts), `session.instructions.append` (redirect). Plain-string content, "limited to 500 tokens per append" | [5] |
| Covering backend latency | GPT-Live speaks an automatic acknowledgment while work runs; `delegation.acknowledgement_delay_ms` plus an empty `session.thinking.append` suppresses it | [5] |
| Interruptions | "Backend work can continue when the caller interrupts the assistant; your application decides whether to finish or cancel it." | [4] |
| Typed input | "With client delegation, send the typed value directly to the backend that handles the conversation." | [5] |
| Transports | WebRTC "recommended for audio connections in browser, mobile, and server applications"; WebSockets "a supported alternative"; SIP for phone calls | [4] |
| Browser connection | Browser makes an SDP offer; "Your application server exchanges it for an answer with `POST /v1/live/sessions`, using the project API key. Keep the key and session configuration on your trusted server." Node SDK call: `client.live.create({ session, transport: { type: "webrtc", sdp } })` | [6] |
| Server-side control ("sideband") | `wss://api.openai.com/v1/live/sessions/{session_id}/attach`: "Attach your application server to an existing GPT-Live WebRTC or SIP session when the server needs to receive conversation events, execute private tools, or update the conversation." Replays the last 3 s on attach. "Keep sensitive tool credentials and authorization decisions in your backend" | [7] |
| Pricing | $0.05 per active minute, $0.02 per standby minute, billed per second; "Backend model and tool usage is billed separately" | [2] [3] [8] |
| Rate limits | Concurrent sessions. GPT-Live-1: Build tier 50, Launch 300, Grow 500; "Unsupported usage tiers: Free" | [3] |
| Voices / languages | Voices listed for English (several accents), Portuguese, Spanish, German, French, Hindi, Japanese, Korean (e.g. `quartz`, `meridian`, `gleam`, `brise`, `nira`) | [9] |
| Latency figures | No millisecond figure published. OpenAI claims about 30 points better on Full Duplex Bench than GPT-Realtime-2.1 | [10] |
| Agents SDK | `@openai/agents` has a GPT-Live example (`gpt-live-1.1`) using **Responses** delegation; for client delegation the README says the app "must collect conversation context, construct backend requests, track delegated work, and send results back to Live" | [11] |
| Packages | `openai` 7.69.0; `@openai/agents` 0.23.1 (npm view, 2026-12-04T14:20Z) | npm |

### 1.2 OpenAI Realtime API (the older speech-to-speech path)

| Fact | Value | Source |
|---|---|---|
| Current model | `gpt-realtime-2.1` ("Reasoning model with tool use"), plus `gpt-realtime-2.1-mini` | [12] [8] |
| Architecture | One model hears, reasons, calls tools and speaks. Browser flow: server mints an ephemeral client secret, frontend creates `RealtimeSession` from `@openai/agents/realtime`, connects over WebRTC | [13] |
| Pricing per 1M tokens | `gpt-realtime-2.1` audio $32 in / $64 out; text $4 in / $24 out. `-mini` audio $10 / $20 | [8] |
| OpenAI's own split | GPT-Live: "Full-duplex conversations with a separate backend". Realtime API: "Speech, reasoning, and tool use in one session". Chained pipeline: "Control over each speech and text stage" | [14] |

### 1.3 ElevenLabs: three products

ElevenLabs now offers three ways to add voice ([15]):

| Product | What it is (quoted) |
|---|---|
| **ElevenAgents** (formerly Conversational AI) | "A full omnichannel agents platform. Runs on Realtime models, or on a fully cascaded, configurable pipeline with custom TTS, LLM, STT, workflows, evals, and monitoring." |
| **Realtime models** | "A standalone API exposing a series of speech-to-speech models". `eleven_realtime_v1_mini`, `eleven_realtime_v1_max`; "rolling out gradually" by workspace [16] |
| **Speech Engine** | "The speech orchestration layer on its own, for teams that have already built a text-based chat agent and want to add voice." |

**ElevenAgents facts**

| Fact | Value | Source |
|---|---|---|
| LLMs selectable natively | Includes **Claude Opus 5.5, Opus 5, Opus 4.8, 4.7, 4.6, Sonnet 5.5, Sonnet 5, Sonnet 4.6, 4.5, Haiku 4.5**, plus OpenAI GPT-6.x/5.x and Gemini | [17] |
| LLM billing | "ElevenLabs passes through third-party LLM costs at the provider's published rate, with no markup. Select Gemini and Claude models are aligned with Vertex AI regional (non-global) pricing … a 10% increase" | [17] |
| Custom LLM | Your own server implementing OpenAI-compatible `/v1/chat/completions` or `/v1/responses`, SSE streaming. "A custom LLM can't be used with a Realtime model" | [18] |
| Client tools | Run in the browser: "triggering browser events, such as alerts, modals". "To call server-side APIs, or for anything whose result must be trusted, use webhook tools instead" | [19] |
| Webhook (server) tools | HTTP calls from ElevenLabs to your API; auth via headers/secrets, OAuth2 client credentials, OAuth2 JWT, Basic, Bearer | [20] |
| Tool interruptions | `interruption_mode`: `allow` (default), `disable_during_tool`, `disable_during_tool_and_turn` | [21] |
| Dynamic variables | Inject per-user data into the system prompt, first message, tool parameters and headers. `secret__` prefix: "should only be used in dynamic variable headers and never sent to an LLM provider". `system__user_id` "Must not be trusted for authentication" | [22] |
| React SDK | `@elevenlabs/react` 1.25.0 (re-exports `@elevenlabs/client` 1.39.0). "Voice conversations use WebRTC and text-only conversations use WebSocket by default." Private agents: server fetches a signed URL (WebSocket) or a conversation token (WebRTC) with the API key. Methods include `sendContextualUpdate`, `sendUserMessage` | [23]; npm 2026-12-04 |
| Architecture | Fine-tuned ASR + chosen LLM + low-latency TTS ("10,000+ voices and 70+ languages") + "a proprietary turn-taking model" | [15] |
| Latency | TTS model figures only: Eleven v4 Turbo "median latency of ~100ms†", Flash v2.5 "~100ms†" (model only). End-to-end agent latency: NOT FOUND (searched: agents overview, models, realtime-models, help center) | [24] |
| Pricing (agents) | Free 15 min; Starter $6/mo 75 min; Creator $22/mo 275 min; Pro $99/mo 1,238 min; Scale $299/mo 3,738 min; Business $990/mo 12,375 min; overage $0.080/min; burst $0.160/min; text message $0.010; concurrency 4/6/10/20/30/40. Voice calls "charged based on the call duration, with a 95% discount for periods of silence longer than 10 seconds"; LLM costs on top | [25] [26] |
| Abu's plan | Abu says he pays for ElevenLabs; which plan: NOT FOUND (searched: this repo, memory). Ask him the plan name to know the included minutes | — |

**Speech Engine facts** ([27] [28] [29])

- Flow: browser audio → ElevenLabs transcribes → **your server** gets the transcript over a WebSocket →
  your LLM streams text back → ElevenLabs speaks it. "The SDK handles connection management,
  turn-taking, and interruption detection."
- "Any LLM - use OpenAI, Anthropic, Google Gemini … The SDK auto-extracts text from OpenAI, Anthropic,
  and Gemini stream formats." `session.sendResponse()` takes a string, async iterable or provider stream.
- Interruption: "the SDK cancels the in-flight LLM request automatically via an `AbortSignal`".
- Server: `@elevenlabs/elevenlabs-js` (2.81.0 on npm) `elevenlabs.speechEngine.create({ speechEngine: { wsUrl } })`,
  then `speechEngine.attach(id, httpServer, "/ws", { onTranscript(transcript, signal, session) … })`.
  Incoming connections are verified against the ElevenLabs API key.
- Browser: `@elevenlabs/react` `startSession({ conversationToken })`; token from your server via
  `conversationalAi.conversations.getWebrtcToken({ agentId: speechEngineId })`.
- Conversations default to 600 s, up to 7,200 s.
- Pricing for Speech Engine: NOT FOUND (searched: Speech Engine overview, quickstart, JS reference, /pricing/agents).
- Passing an app user ID into a Speech Engine session: NOT FOUND (searched: quickstart, JS SDK reference).

### 1.4 A Claude / Anthropic native voice API

NOT FOUND as a developer API. The Claude models overview says "All current models support text and
image input, text output" ([30]); `platform.claude.com/docs/llms.txt` lists no audio, voice or realtime
page (searched 2026-12-04). Claude's consumer **voice mode** exists in the Claude apps (TechCrunch,
2026-07-23: https://techcrunch.com/2026/07/23/anthropic-updates-claude-voice-mode-with-more-capable-models/),
but that is not an API. Claude can still be the **brain** behind GPT-Live (client delegation),
ElevenAgents (native Claude models) or Speech Engine.

### 1.5 What Abu already learned (his own repos)

| Project | Voice stack | Result | Source |
|---|---|---|---|
| Kawase (`~/dev/hackathon/tamion`, GitHub Blockchain-Oracle/Kawase) | LiveKit room over WebRTC; a LiveKit Agents worker runs **GPT-Live** (`gpt-live-1`, `delegation: "client"`); every request goes to `POST /voice/turn`, the same AI SDK agent turn and thread as chat; cards reach the phone over LiveKit RPC; a readback guard corrects wrong spoken amounts; fallback pipeline ElevenLabs Scribe v2 realtime → agent → ElevenLabs Flash v2.5 | Pipeline: end of speech → first audio 6–9 s, cut to **~1.2 s** by loading the wallet facts up front. GPT-Live: "first sound, an acknowledgement, 5–14 s", answer 12–21 s (the api turn itself took 5–13 s). The worker was OOM-killed on the VPS and moved to LiveKit Cloud's free plan (1,000 min, 5 concurrent, 10–20 s cold start). "GPT-Live can't answer typed requests without audio." The shared OpenAI key ran out of credit and took chat and voice down | `plan/stages/10-voice.md` progress log (2026-10-01/02); `apps/voice-agent/src/gpt-live.ts:1-5,131-134`; `plan/STATUS.md:442-447,529` |
| KeeperHub v2 (`~/dev/hackathon/keeperhubv2`) | OpenAI Realtime (`@openai/agents` ^0.18.0 `RealtimeSession`, WebRTC); server mints a 120 s key at `/v1/realtime/client_secrets`; "every tool call comes back through /api/voice/tool"; ten-minute sessions; voice never confirms | Shipped | `app/api/voice/session/route.ts:11-27`; `docs/DECISIONS.md:17,39`; `package.json:30` |
| Design taste | Abu wanted a glowing, moving orb; KeeperHub: "Voice should feel like ChatGPT's: glowing, in place. It is a live conversation with the copilot, not dictation." | — | `~/dev/hackathon/keeperhubv2/docs/DECISIONS.md:37` |

### 1.6 Comparison

| | GPT-Live-1.1, client delegation | OpenAI Realtime `gpt-realtime-2.1` | ElevenAgents (Claude selected) | ElevenLabs Speech Engine + our Claude |
|---|---|---|---|---|
| Duplex | Full duplex [4] | Speech-to-speech turns with barge-in [13] | Cascaded + turn-taking model [15] | Cascaded; SDK handles turns [27] |
| Who reasons | **Our Claude agent** (any backend) [5] | OpenAI model | Claude hosted by ElevenLabs, separate prompt and config | **Our Claude agent** |
| Where tools run | Our server, via sideband [7] | Browser forwards tool calls to our API (KeeperHub pattern) | ElevenLabs calls our webhooks [20] | Our server (the LLM is ours) |
| Keys in browser | None: server creates the session [6] | Ephemeral key | Conversation token | Conversation token |
| Price | $0.05/min active + Claude tokens [8] | Audio tokens $32/$64 per 1M [8] | Plan minutes, then $0.08/min + LLM [25] | NOT FOUND |
| Abu's account | Needs an OpenAI key with credit (not Free tier) [3] | Same | Existing ElevenLabs plan | Existing ElevenLabs plan |
| Abu has built it | Yes (Kawase, via LiveKit) | Yes (KeeperHub v2) | No | No (Kawase's fallback used the same ElevenLabs STT/TTS models) |

### Analysis (not from sources): voice pick

**Pick: GPT-Live-1.1 with client delegation to our own Claude agent, browser on WebRTC straight to
OpenAI, our server on the sideband. No LiveKit worker.**

Why:
- It is what Abu asked about. 1.1 is the Nov 19 update. Full duplex plus automatic "let me check"
  acknowledgments is the closest thing to talking to a person. The acknowledgment also covers Claude's
  thinking time.
- **One brain.** The voice model only talks. Every question goes to the same Claude agent turn,
  memory and tools as the chat and the scheduled runs. So what the agent says matches its decision log.
- **Fixes what hurt in Kawase.** The pain there was the LiveKit worker (OOM on the VPS, 10–20 s cold
  starts on LiveKit Cloud) and a slow backend turn. Here the browser connects to OpenAI directly. The
  server only creates the session and keeps one sideband WebSocket per call.
- Cheap: $0.05/min.

**How tool calls stay server-side** (each step is in the cited docs; the wiring is ours):
1. The user taps the orb. The browser sends its SDP offer to our authenticated route
   (guest session or wallet session).
2. The server calls `client.live.create` with `model: "gpt-live-1.1"`, `delegation: { type: "client" }`,
   a short speaking prompt and the voice. It saves `session.id` against the user and agent, returns
   the SDP answer, and attaches the sideband with the server key.
3. On `session.delegation.created` (sideband), the server builds the request from the transcript events
   and the agent's state. It runs the AI SDK Claude turn. Read tools (positions, P&L, prices, memory,
   news) execute in our process.
4. The server sends `session.thinking.append` with the facts and `session.commentary.append` with one
   short line to say. Write actions are **never executed from speech**: the turn only creates a
   proposal card. The card reaches the page over our own SSE stream, and the action runs after the
   click, the guardrail checks and the wallet signature (or the agent's spending policy). This is the
   rule both Kawase and KeeperHub used.
5. A readback guard (Kawase's pattern) compares what was said with the facts and corrects it with
   `session.instructions.append`. Typed messages go straight to the backend (docs line above).

**Runner-up, and why not:** ElevenLabs Speech Engine with the same Claude brain. It has the same
"tools on our server" property and uses Abu's existing plan. But it is cascaded rather than full duplex,
its pricing and user-binding are not documented, and it needs a public `wss://` endpoint that ElevenLabs
calls. ElevenAgents with Claude was set aside because it would be a second brain with its own prompt.
The Realtime API was set aside because GPT would do the reasoning, not Claude.

**Risks to check in the first spike:**
- time to first useful answer with Claude at `effort: "low"`;
- the 500-token append cap;
- that GPT-Live never claims an action ran before the server confirms it;
- the concurrent-session limit on Abu's OpenAI tier.

---

## 2. The agent brain

### 2.1 Current Claude models (Claude API)

From https://platform.claude.com/docs/en/models/overview.md (read 2026-12-04) [30]:

| Model | API ID | Price per MTok (in / out) |
|---|---|---|
| Claude Fable 5.2 | `claude-fable-5-2` | $8 / $40 |
| **Claude Opus 5.5** (the docs' default suggestion: "start with Claude Opus 5.5 for most workloads") | `claude-opus-5-5` | $4 / $20 |
| Claude Sonnet 5.5 | `claude-sonnet-5-5` | $2 / $10 |
| Claude Haiku 5.5 | `claude-haiku-5-5` | from $0.10 / from $0.50 |

- "Batch API requests are 50% off; prompt cache reads cost 10% of the base input price (2.5% on Claude
  Fable 5.2 and Claude Fable 5.1, 5% on Claude Opus 5.5 and Claude Sonnet 5.5)" [30].
- Opus 5.5 thinking is always adaptive. Effort is the control, and "The API default effort for
  `claude-opus-5-5` is `medium`" [31].
- Anthropic's API reference (bundled `claude-api` skill, cached 2026-11-03) adds:
  - `claude-opus-5-5` returns 400 on forced `tool_choice` `any`/`tool`, so use `auto` + `strict: true`;
  - the beta `fallbacks` parameter handles refusals;
  - the beta `task_budget` sets a token ceiling for an agent loop.

### 2.2 Ways to run tool-using Claude agents

| Option | What it is | Tool calling | Streaming to UI | Structured output | Cost control | Headless worker |
|---|---|---|---|---|---|---|
| **Vercel AI SDK 7** (`ai` 7.1.0, `@ai-sdk/anthropic` 4.0.114, `@ai-sdk/react` 4.0.195; npm 2026-12-04) | Provider-neutral TS toolkit | `tool()` with Zod; `ToolLoopAgent`; **`toolApproval`** per tool or a function on `generateText`/`streamText`/`ToolLoopAgent` (the older `needsApproval` "is deprecated") [32] [33] | UI message streams + `useChat` (Abu's repos use `createUIMessageStreamResponse`, see §3) | `generateText` with `Output.object({ schema })`; it "counts as a step", so set `stopWhen` [34] | `providerOptions.anthropic.effort`; `cacheControl: { type: 'ephemeral' }` breakpoints [31] [35] | Plain Node; runs anywhere |
| **Anthropic TS SDK** (`@anthropic-ai/sdk` 1.17.0) | First-party Messages API client | Tool Runner (`client.beta.messages.toolRunner` + `betaZodTool`) or a manual loop; `strict: true` | Raw SSE events | `output_config.format` / `messages.parse()` | Every Claude feature first: caching, effort, task budgets (beta), server-side refusal fallbacks (beta), Batch 50% | Plain Node |
| **Claude Agent SDK** (`@anthropic-ai/claude-agent-sdk` 0.3.336) | "A library that runs the Claude Code binary, with Claude Code's capabilities, such as built-in tools, permissions, sessions, and hooks"; built-in tools read and write files and run commands [36] | Built-in + MCP | Its own message stream | Via prompts and hooks | Claude Code harness overhead | Spawns the Claude Code binary per agent |
| **Claude Managed Agents** (beta) | Anthropic hosts the loop and a per-session sandbox; **scheduled deployments** fire sessions on cron, and "Minute-level granularity is the maximum" | Custom tools + MCP | SSE events | — | Session runtime billed on top of tokens | Hosted by Anthropic, not Coolify |

Abu's own note on the trade-off (`~/dev/hackathon/refs/masayume/packages/brain/src/model.ts:34-37`):
"The Anthropic SDK exposes things no portable interface can: server-side refusal fallbacks, explicit
`cache_control` breakpoints, adaptive thinking's `display`." **Conflict:** the AI SDK docs show
`providerOptions.anthropic.cacheControl` breakpoints [35], so caching is not lost. Refusal fallbacks
and task budgets through the AI SDK: NOT FOUND (searched: ai-sdk.dev Anthropic provider page via Context7).

### 2.3 Scheduling proactive agents on a self-hosted server

| Tool | Version (npm, 2026-12-04) | Infra | Fit facts | Source |
|---|---|---|---|---|
| **pg-boss** | 12.41.0 | Postgres only | `boss.schedule(name, cron, data, { key })` gives several schedules per queue; "schedules are checked every 30 seconds … at most one job a minute" unless `precision: 'second'` | [37] |
| BullMQ | 6.7.12 | Redis | `queue.upsertJobScheduler(id, { every: 1000 })`: per-id schedulers down to milliseconds | [38] |
| Inngest (self-hosted) | 4.27.0 | `inngest start` + Postgres + Redis containers | Durable steps; event keys and signing keys | [39] |
| Trigger.dev | `@trigger.dev/sdk` 4.9.2 | Self-host stack | Not researched further | npm |
| DBOS | `@dbos-inc/dbos-sdk` 5.7.0 | Postgres | Abu used it in Kawase's executor (`~/dev/hackathon/tamion/apps/executor/src/main.ts:1`) | npm, repo |
| Plain timers | — | the worker process | Masayume's ops process runs actors on `setInterval` ticks (`~/dev/hackathon/refs/masayume/services/ops/src/strategy-runner/index.ts:176`) | repo |

### Analysis (not from sources): brain and scheduler pick

**Brain: Vercel AI SDK 7 + `@ai-sdk/anthropic`, model `claude-opus-5-5`, effort set per route.**
- This is Abu's current pattern: Masayume's brain and Kawase's agent are both `ai` 7. That means
  `toolApproval`, `useChat` streaming and `Output.object` decisions all come free.
- The env-selectable model resolver (Masayume `model.ts`) can be copied as a pattern, not as code.
- Suggested effort:
  - `low` for voice turns and high-frequency ticks;
  - `medium` (Opus 5.5's default) for chat;
  - `high` for the treasury or news-trader decision that commits money.
- Whether some routes run a cheaper model (Sonnet 5.5, Haiku 5.5) is Abu's call; prices are in §2.1.
- Use the Anthropic SDK directly only if a beta-only feature becomes necessary (refusal fallbacks,
  task budgets).
- The Claude Agent SDK is the wrong shape: it brings a coding harness with filesystem and shell tools
  to a trading agent. Managed Agents is the wrong shape too: minute-level cron at most, hosted
  sandboxes, beta, and outside Coolify.

**Runtime shape:**
- One long-running **worker** on Coolify, separate from the Next.js web app (Abu's consistent
  pattern; §3). It holds the agent keys, subscribes to prices and on-chain events, and evaluates each
  agent's rules **in code** every tick.
- Claude is called only when a rule needs judgment, for example a news item or a DCA amount. Code
  checks the limits before and after the model (Shijima's "code refuses first";
  `~/dev/hackathon/shijima/README.md:62-69`).
- **Scheduler: pg-boss** on the same Postgres. There is no Redis service to run. One keyed schedule
  per agent (`key: agentId`) covers cron-style agents such as DCA and treasury rebalancing.
  `boss.send` from the price and event listeners covers reactive agents. Second precision is there
  if a minute-scale market needs it.

---

## 3. Abu's usual stack (from his repos; read-only)

Repos read: Masayume (`~/dev/hackathon/refs/masayume`), Shijima (`~/dev/hackathon/shijima`),
Hashi (`~/dev/hackathon/hashi`), KeeperHub v2 (`~/dev/hackathon/keeperhubv2`),
Tsuneni (`~/dev/hackathon/reactive-omni`), Owarine (`~/dev/hackathon/owarine`),
Kawase (`~/dev/hackathon/tamion`). Paths below are relative to each repo root.

| Repo | Framework | UI | Data / state | DB / auth | Workers, realtime | Wallet / charts | AI | Deploy |
|---|---|---|---|---|---|---|---|---|
| Masayume | Next 16.3.4 App Router, pnpm 11 catalog | Tailwind 4, shadcn `base-nova` + @base-ui, motion 12 (`web/components.json`) | TanStack Query 5 | `postgres` (no ORM) (`packages/db/src/index.ts:1-6`); wallet only | One ops process with actors on `setInterval` (`services/ops/src/main.ts`) | RainbowKit 2.2 + wagmi 2 (`web/src/providers/wagmi.ts`); lightweight-charts 5 | `ai` ^7.0.87, default `anthropic/claude-opus-5` (`packages/brain/src/model.ts:42`) | Web on Vercel, ops on Fly (`services/ops/fly.toml`) |
| Shijima | Next 16.3.5 + worker app | Tailwind 4.3, base-ui, motion | Server actions, React Query, `router.refresh()` every 30 s | Drizzle 0.45 + pg; Privy email OTP + embedded wallet + SIWE, iron-session | Worker 5-min timer, hourly cron, grammy Telegram bot (`README.md:62,106`) | wagmi 3.7; lightweight-charts | `openai` SDK, `gpt-5.4-mini`, strict schema | Coolify (`README.md:223`) |
| Hashi | Next 16.4.5 + MCP server app | shadcn, base-ui, motion | React Query | none | — | **Reown AppKit 1.8 + wagmi 2.19** (`apps/web/package.json`) | none | Docker on Coolify (`apps/web/Dockerfile`) |
| KeeperHub v2 | Next 16.3.0 | shadcn, base-ui, next-intl | AI SDK `useChat` | Neon + Drizzle; KeeperHub OAuth | — | org Turnkey wallet | `ai` 7 + OpenAI; one `routeToolCall`, writes need approval (`docs/FINDINGS.md:48`) | Vercel |
| Tsuneni | Next 16.4.6 + Ponder 0.18 indexer + bot + Fumadocs | shadcn, sonner, cmdk | React Query `refetchInterval` | postgres.js | Ponder; Telegram bot | RainbowKit 2.2.11 + wagmi 2.19.5; lightweight-charts 5.3 | MCP server only | Coolify (`AGENTS.md:40-55`) |
| Owarine | Same shape as Masayume + Expo mobile | same | same | postgres.js; seat key in IndexedDB | ops actors | Canton guest seat | `ai` 7 | Coolify (`docs/plan/00-plan.md:45,215`) |
| Kawase | turbo + pnpm; Expo + react-native-web; landing Next 16.3.8; Fumadocs | Tailwind 4 via uniwind | typed api client + `useSyncExternalStore`; `useChat` | Hono API + Drizzle + pg; Privy + anonymous guest users (`apps/api/src/auth/service.ts`) | DBOS executor; SSE via `createUIMessageStreamResponse` | Privy embedded wallet + MetaMask smart accounts | `ai` 7.0.122, `gpt-5.6-luna` for every role (`packages/config/src/models.ts:5-19`); `toolApproval` with a weekly budget (`packages/agent/src/approval.ts:1-11`) | Coolify (`deploy/coolify.md`) |

No zustand or jotai in any of these `package.json` files. Client state lives in React context,
`useSyncExternalStore`, idb-keyval and localStorage.

### How past projects let a visitor in without a wallet

| Project | Pattern | Copy / code |
|---|---|---|
| **Tsuneni** (strongest) | "Try on Testnet": a test wallet made **in the visitor's browser** (key in browser storage, wagmi connector). The server funds it through a queued `TestnetFunder` with daily per-wallet and per-IP limits. The judge link `?judge=<code>` skips the IP limit and draws on a reserved floor | `apps/web/src/lib/test-wallet.ts:1-3`; `apps/web/src/server/try/funding.ts:1-3`; `apps/web/src/lib/judge.ts:1-3`; buttons "Try it on Testnet", "Watch the demo wallet", then "No wallet needed" (`apps/web/src/features/home/ways-in.tsx:59-83`). Abu's rule: "**One test wallet per visitor, never a shared one**" (`context/10-build/PLAN.md:235`) |
| Kawase | "Look around": a guest session straight to Home, no account; `POST /auth/guest`; the anonymous user is upgraded in place at sign-in; "+ → Add money → Get test money" | `README.md:84-87`; `apps/mobile/src/onboarding/story-screen.tsx:7-9` ("Value first, sign last"); `apps/api/src/auth/routes.ts:53` |
| Owarine | A pooled guest seat leased by the server ("Take a seat"), 15-min TTL, `FOR UPDATE SKIP LOCKED`, waitlist | `web/src/lib/copy.ts:44`; `docs/plan/00-plan.md:200` |
| Shijima | A public showcase agent to browse, then email OTP; Privy makes a wallet; "Free $1 to try" from a gift wallet | `README.md:37-41`; `packages/shared/src/copy/gift.ts` |
| Masayume | Browse and play Practice without connecting; "Get test funds"; a browser session key removes per-tap prompts; 5-step onboarding tour | `README.md:28,132`; `web/src/features/onboarding/steps.ts` |
| KeeperHub v2, Hashi | No guest path (OAuth only / pay from an exchange) | `app/api/chat/route.ts:136`; `README.md:197` |

### Analysis (not from sources): stack row per layer for this product

| Layer | Abu's usual choice |
|---|---|
| Framework | Next.js 16 App Router, React 19, TypeScript, pnpm workspaces with catalogs |
| UI | Tailwind 4, shadcn on @base-ui, motion, number-flow |
| Server state | TanStack Query 5 + route handlers/server actions |
| DB | Postgres + Drizzle 0.45 (pg) |
| Background | One long-running Node worker, separate from the keyless web app |
| Realtime | SSE (AI SDK UI streams); React Query polling for slower data |
| Wallet | wagmi + viem with RainbowKit, or Reown AppKit (Hashi) |
| Charts | lightweight-charts 5 |
| AI | AI SDK 7, env-selectable model, code gates before and after the model |
| Deploy | Coolify Dockerfile apps on his VPS; docs at `docs.<domain>` |
| No-wallet entry | Tsuneni's per-browser funded testnet wallet + `?judge=` link, plus Kawase's guest-that-upgrades account |

---

## 4. Hedera wallet connection (testnet + mainnet)

| Fact | Value | Source |
|---|---|---|
| Package | `@hashgraph/hedera-wallet-connect` **2.1.3** (released 2026-04-06; canary 2.1.4-canary.9798423.0 on 2026-04-14) | npm view 2026-12-04T14:24Z |
| Peer deps | `@reown/appkit` **^1.8.10**, `@reown/appkit-controllers` ^1.8.10, `@reown/walletkit` ^1.2.8, `@hiero-ledger/sdk` **2.79.0 (exact)**, `@hiero-ledger/proto` ^2.25.0, `@walletconnect/modal` ^2.7.0, `ethers` ^6.13.5 | npm view |
| Reown AppKit | `@reown/appkit` latest **2.0.0** (2026-11-16 GitHub release); last 1.x is **1.8.24**. 2.0.0 is outside the wallet-connect peer range | npm; https://github.com/reown-com/appkit/releases |
| Hedera SDK | `@hiero-ledger/sdk` 2.91.0 (2026-11-09); `@hashgraph/sdk` stopped at 2.81.0 | npm; also `../../00-hackathon/unknowns-and-conflicts.md` P6 |
| Repo activity | Last push 2026-07-13; 18 open issues + PRs | `gh api repos/hashgraph/hedera-wallet-connect` |
| Recommended path | "Using Reown's AppKit (Recommended)": `WagmiAdapter` (EVM, `HederaChainDefinition.EVM.Mainnet/Testnet`) + `HederaAdapter` (native `hederaNamespace`, `HederaChainDefinition.Native.*`) + `HederaProvider.init(...)` passed to `createAppKit` as `universalProvider` | README [40] |
| Deprecated | "The `HederaAdapter` with `namespace: 'eip155'` is deprecated. Use `WagmiAdapter`" | README [40] |
| Legacy | `DAppConnector` "is maintained for backwards compatibility. For new projects, use Reown's AppKit". It supports HIP-820 extension connect (`connectExtension`, `findExtensions`) and `DAppSigner` | README [40]; `src/lib/dapp/index.ts:110,261` |
| Native methods | `hedera_getNodeAddresses`, `hedera_executeTransaction`, `hedera_signMessage`, `hedera_signAndExecuteQuery`, `hedera_signAndExecuteTransaction`, `hedera_signTransaction` | `src/lib/shared/methods.ts` |
| Native tx signing | `universalProvider.hedera_signAndExecuteTransaction({ signerAccountId: 'hedera:testnet:<id>', transactionList: transactionToBase64String(tx) })`; `hedera_signTransaction` returns a signature map for multi-sig (wallet + backend co-sign) | README [40] |
| Wallets named | HashPack, Kabila, Dropp | README [40] |
| EVM chain IDs | Hedera mainnet 295, testnet 296 (Hashio RPC); viem ships `hederaTestnet` (id 296) | `../../01-hedera-platform/networks-and-endpoints.md`; viem `src/chains/definitions/hederaTestnet.ts` |
| What EVM wallets cannot do | Ed25519 accounts can't sign EVM transactions; native HTS/HCS only through system contracts and token facades | `../../01-hedera-platform/accounts-keys-and-evm-addresses.md` §"What MetaMask … can and cannot do" |
| EVM routes for native actions | Allowances: HAS `hbarApprove` (HIP-906); token association via token facade/HTS system contract; schedules: `signSchedule(address, bytes)` / `authorizeSchedule(address)` (HIP-755) | `../../01-hedera-platform/accounts-keys-and-evm-addresses.md`; `../../01-hedera-platform/scheduled-transactions-and-multisig.md:158-171` |

**Open issues that matter** (`gh issue view`, 2026-12-04):
- **#670** "HashPack direct button does not create a WalletConnect session". Via the direct (EIP-6963)
  button in the Reown modal, `hederaProvider.session` stays undefined: HashPack connects as an EVM
  provider. "the only way to establish a proper native connection is via the WalletConnect flow (QR code
  or deeplink)."
- **#676** "Kabila desktop extension does not implement hedera-extension-connect" (HIP-820 pairing step).
- **#694** `DAppSigner.signTransaction` rebuilds the TransactionBody. This breaks multi-sig signature
  aggregation for `ContractExecuteTransaction`. Most apps don't hit it because "`executeWithSigner` is
  the dominant pattern".

### Analysis (not from sources): wallet pick

**Pick: Reown AppKit 1.8.24 (pinned below 2.0 to satisfy the peer range) with the two-adapter setup
from the hedera-wallet-connect README:**
- `WagmiAdapter` (MetaMask and other EVM wallets on 296/295, plain wagmi/viem calls);
- `HederaAdapter` (`hedera` namespace: HashPack, Kabila over WalletConnect);
- `HederaProvider` for native signing;
- `@hiero-ledger/sdk` pinned at 2.79.0.

Why this pick:
- It is the library's own recommended path.
- It gives one Connect modal for both native and EVM wallets.
- It is the same AppKit + wagmi shape Abu shipped in Hashi.

How it handles the hard cases:
- **Native actions** (ScheduleSign, AccountAllowanceApprove, TokenAssociate) go through
  `hedera_signAndExecuteTransaction`. Avoid `hedera_signTransaction` for `ContractExecute`
  multi-sig (#694).
- **HashPack users must pair through WalletConnect** (QR or deeplink), not the direct button, to get a
  native session (#670). The connect screen should say this, or hide the direct button for the
  native namespace.
- **EVM-only users (MetaMask)** need EVM routes for the same actions: system contracts and token
  facades.
- The judge / no-wallet path stays Tsuneni's per-browser test wallet (§3). It does not go through
  AppKit at all.
- Not verified yet: whether AppKit 1.8.24 + the Hedera adapter build cleanly with Next 16 / React 19.
  Check it in the first spike.

---

## Accounts and keys Abu must provide

| What | Why | Notes |
|---|---|---|
| Anthropic API key (Console) with credit | The Claude agent brain | Server and worker only |
| OpenAI API project key on a **paid tier** with credit | GPT-Live-1.1 voice ($0.05/min active) | GPT-Live is not on the Free tier [3]. Use a separate key or budget from other work: Kawase's shared key ran dry (`plan/STATUS.md:529`) |
| Reown Dashboard project ID, with the app's domains allowed | AppKit + WalletConnect | Origin must match ("origin must match your domain & subdomain", README [40]) |
| Hedera testnet operator account(s) | Server/agent operations and the test-wallet funder | Free from portal.hedera.com |
| Hedera **mainnet** account funded with HBAR | Mainnet deployment and agent operations | Money: Abu decides the amount |
| HashPack and/or Kabila + MetaMask (ECDSA account) installed | Walking both wallet paths, testnet and mainnet | — |
| ElevenLabs plan name (optional) | Only if the voice runner-up is chosen | Included minutes depend on the plan [25] |

## Sources

1. OpenAI API changelog, https://developers.openai.com/api/docs/changelog.md (Nov 19 and Sep 10, 2026 entries)
2. https://developers.openai.com/api/docs/models/gpt-live-1.1.md
3. https://developers.openai.com/api/docs/models/gpt-live-1.md
4. https://developers.openai.com/api/docs/guides/live.md
5. https://developers.openai.com/api/docs/guides/live-delegation.md
6. https://developers.openai.com/api/docs/guides/voice-webrtc.md
7. https://developers.openai.com/api/docs/guides/voice-server-controls.md
8. https://developers.openai.com/api/docs/pricing.md (GPT-Live and Realtime & Audio tables)
9. https://developers.openai.com/api/docs/guides/live-conversations.md (Voice options)
10. https://openai.com/index/introducing-gpt-live-1-in-the-api/ (dated Sep 10, 2026)
11. https://github.com/openai/openai-agents-js/blob/main/examples/live/README.md (via Context7 `/openai/openai-agents-js`)
12. https://developers.openai.com/api/docs/models/gpt-realtime-2.1.md
13. https://developers.openai.com/api/docs/guides/realtime.md
14. https://developers.openai.com/api/docs/guides/voice-agents.md
15. https://elevenlabs.io/docs/eleven-agents/overview.md
16. https://elevenlabs.io/docs/eleven-agents/customization/realtime-models.md
17. https://elevenlabs.io/docs/eleven-agents/customization/llm.md
18. https://elevenlabs.io/docs/eleven-agents/customization/llm/custom-llm.md
19. https://elevenlabs.io/docs/eleven-agents/customization/tools/client-tools.md
20. https://elevenlabs.io/docs/eleven-agents/customization/tools/webhook-tools.md
21. https://elevenlabs.io/docs/eleven-agents/customization/tools/tool-configuration/tool-interruptions.md
22. https://elevenlabs.io/docs/eleven-agents/customization/personalization/dynamic-variables.md
23. https://elevenlabs.io/docs/eleven-agents/libraries/react.md
24. https://elevenlabs.io/docs/overview/models.md
25. https://elevenlabs.io/pricing/agents (read via WebFetch 2026-12-04; the page's table headers are misaligned, rates mapped from its FAQ text)
26. https://elevenlabs.io/docs/help-center/product/eleven-agents/how-much-does-eleven-agents-cost.md
27. https://elevenlabs.io/docs/overview/capabilities/speech-engine.md
28. https://elevenlabs.io/docs/eleven-api/guides/cookbooks/speech-engine.md
29. https://elevenlabs.io/docs/eleven-api/resources/libraries/speech-engine/javascript-sdk-reference.md
30. https://platform.claude.com/docs/en/models/overview.md
31. https://ai-sdk.dev/providers/ai-sdk-providers/anthropic (via Context7 `/websites/ai-sdk_dev`)
32. https://ai-sdk.dev/docs/reference/ai-sdk-core/tool-loop-agent
33. https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling
34. https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data
35. https://ai-sdk.dev/providers/ai-sdk-providers/amazon-bedrock (Anthropic `cacheControl` via providerOptions)
36. https://code.claude.com/docs/en/agent-sdk/overview.md
37. https://github.com/timgit/pg-boss/blob/master/docs/api/scheduling.md (via Context7 `/timgit/pg-boss`)
38. https://github.com/taskforcesh/bullmq/blob/master/docs/gitbook/guide/job-schedulers/README.md
39. https://www.inngest.com/docs/self-hosting
40. https://github.com/hashgraph/hedera-wallet-connect README (main, fetched with `gh api` 2026-12-04)

npm versions were read with `npm view <pkg> version time.modified` between 2026-12-04T14:20Z and 14:24Z.
