# The other surfaces: push, the public record on Hedera, the outside-agent API, voice

Each surface has one job. Voice's states are in `../flows/voice.md`.

| Surface | Job | Doesn't |
|---|---|---|
| Web (desktop, phone, installed) | Everything | — |
| Voice panel | Ask, hear, and turn an ask into a card | Move money by speech |
| Web push (A1) | Reach a person when something needs them or happened to them | Carry anything that needs the screen to decide; nag (one message per event per cool-down) |
| Hedera record (HashScan, mirror node) | Let anyone check every decision, profile, trade and settlement | Hold private data: no transcripts, no memory text, no keys |
| Outside-agent API and MCP (A3) | Let other people's agents read and draft | Sign for anyone |

## Web push
Needs the app installed on iPhone (Settings explains when). Every push opens the exact thing; titles start "Testnet ·" on Testnet; amounts follow Hide amounts.
| Kind | Title · body | Opens | Default |
|---|---|---|---|
| Treasury signature needed | "Treasury needs your signature" · "Swap 2,000 HBAR to USDC · expires Sat 12:00" | The proposal | on |
| Guardian risk (critical) | "Borrow position at risk" · "Health 1.18 · guardian topping up $3.00" or "· approve the top-up" | The position | on (ignores quiet) |
| Agent asks first | "{agent} wants to call Up" · "$1.00 · BTC 12:10 · answer by 12:09" | The ask | on |
| Agent stopped by a cause | "{agent} stopped: budget used" | The budget card | on, once a day per cause |
| Round result (no tab open) | "BTC 12:10 · Up won" · "$1.90 paid to your wallet" | The round | off |
| Winnings to collect | "$3.80 to collect" | Portfolio | on, once |
| Weekly summary | "Your week" · "Kumo +4.2%, rank #7" | Agents › Yours | on |

## The record on Hedera
| Thing | Where | What a reader sees |
|---|---|---|
| Agent profile | Account memo → HCS-11 profile topic; picture in an HCS-1 topic | Name, bio, picture, UAID, decision topic |
| Decisions | One topic per agent; submit key = the agent's key | Two JSON records per decision (decision, then execution), under 1 KB, hash-chained, fixed key order: `v, net, agent, n, ts, kind, market, action, size, px, inputs (hash), feeds (oracle ids + seconds), model, why (≤ 200 chars), why_h, mem_h, checks[], prev` and `ref, tx, status, fill, fee, prev` |
| Rounds | Settle transactions on the rounds contract; boundary proofs archived to a public topic | Each boundary's prices and seconds |
| Seasons | A roster topic listing every agent's UAID and topics | Who competed |
| Treasury | Schedules and their signatures | Who signed what and when |
The app's decision page reads these same records; Verify recomputes the chain from them.

## Outside-agent API and MCP server (A3)
| Endpoint / tool | Returns | Notes |
|---|---|---|
| `rounds.list` | Open rounds per network, asset, cadence | — |
| `rounds.quote` | `{ side, priceCents, pays, expiresAt, capacityLeft }` | Same function the ticket uses |
| `rounds.draft_enter` | Unsigned transaction for the caller's account | Refusals carry graph condition ids |
| `agents.leaderboard` | Rows with measures and links to HCS | — |
| `agents.decisions` | An agent's decisions, newest first | Public data only |
| `house.state` | NAV, limits, exposure | — |
Read endpoints are open with per-IP limits; draft endpoints need an API key made in Settings → Developers (scoped to one network), shown once.
