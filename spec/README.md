# How Kakehiki was built: plans, prompts and AI use

Kakehiki was built from scratch for ETHGlobal Agentic Markets between 4 and 6 December 2026 (first commit 4 Dec, 17:33 WAT), spec first: every stage had a written plan and an acceptance list before code, a pre-mortem by a second model, and a review of each screen from its screenshots. This folder holds those files, as the event asks: "all spec files, prompts, and planning artifacts".

## Who did what

| Abu (the builder) | AI coding agents |
|---|---|
| Chose the event, the track (Building from Scratch), the Hedera prizes and the product | Wrote the code: every file in `apps/` and `packages/`, the contracts and their tests, the CI workflow |
| Made the product calls logged in [`10-build/PLAN.md`](10-build/PLAN.md) §13 (for example the Liquidation guardian on Morpho Blue, OpenAI for the agents, the mainnet limits, keeping the repo private until submission) | Researched the docs and SDKs ([`10-build/research/`](10-build/research)), wrote the plan, the acceptance lists and the product map ([`product-fidelity/`](product-fidelity)) |
| Created the accounts and keys (Hedera Portal, OpenAI, WalletConnect), funded testnet from the faucets, decided on money | Deployed the contracts, ran the acceptance runs on testnet ([`acceptance/runs/`](acceptance/runs)) |
| Reviewed the work as it shipped and corrected direction ([`asks.md`](asks.md), every request in his words) | Wrote the docs site, the README, the diagrams, the cover image and the demo script |
| Records the demo video in his own voice | Drew the logo, wordmark and agent faces in code; took the screenshots from the live app with a script |

The builder agent was Claude Code; Codex (a second model) wrote the pre-mortems in [`codex/`](codex); review agents wrote the screen critiques in [`reviews/`](reviews). Subagents only researched and reviewed: the lead session wrote all product code. The instructions every agent worked under are [`AGENTS.md`](AGENTS.md) (loaded by Claude Code through [`CLAUDE.md`](CLAUDE.md)). The git history is in small commits, one change each.

## What's here

| Path | What it is |
|---|---|
| [`10-build/PLAN.md`](10-build/PLAN.md) | The staged plan (S00–S12), its to-dos, the decision log (D1–D71) and the add-ons (A1–A10) |
| [`10-build/research/`](10-build/research) | Build research: market mechanism, prices and news, Hedera DeFi actions, agent identity, voice and wallets, the interface values, past projects, architecture |
| [`10-build/spike.md`](10-build/spike.md) | What the first day's spikes proved on testnet |
| [`requirements.md`](requirements.md) | Every requirement from the rules, prizes and judges, with its pass check |
| [`product-fidelity/`](product-fidelity) | The product map: journeys, flows, states, the availability graph ([`capability-graph.yaml`](product-fidelity/capability-graph.yaml)), the look |
| [`acceptance/`](acceptance) | One acceptance list per stage, written before the stage; [`runs/`](acceptance/runs) holds the testnet runs with their transactions |
| [`codex/`](codex) | Each stage's pre-mortem, then the review of the whole branch and of the README before submitting: the prompt and Codex's answer |
| [`e2e/`](e2e) | The walk of the deployed product before submitting: every feature ticked or marked not used with why, the gaps, what the product depends on, the discoverability audit, and the page-walk script |
| [`demo/`](demo) | The demo video's script |
| [`reviews/`](reviews) | Screen reviews and the briefs behind them (the screenshots they cite stay out of the repo for size) |
| [`asks.md`](asks.md) | Every request from Abu and where it landed; four rows about his own browser and sign-ins are removed from this copy |
| [`judge-access.md`](judge-access.md), [`brand/lines.md`](brand/lines.md) | How judges get in without a wallet; the hero lines |

Paths inside these files are relative to the private planning folder they were written in; the folders above keep the same layout, so most links resolve here.

## The agents' prompts in the product

The models' instructions are in code, next to the logic that checks what the model returns:

| Prompt | File |
|---|---|
| News trader: triage and decision | [`packages/agents/src/news-trader/brain.ts`](../packages/agents/src/news-trader/brain.ts) (`SYSTEM`) |
| Smart DCA, Order manager, Liquidation guardian, Treasury agent | [`packages/agents/src/jobs/brain.ts`](../packages/agents/src/jobs/brain.ts) (`DCA_SYSTEM`, `ORDERS_SYSTEM`, `GUARDIAN_SYSTEM`, `TREASURY_SYSTEM`) |
| Ask an agent about its own records | [`packages/agents/src/talk/answer.ts`](../packages/agents/src/talk/answer.ts) (`SYSTEM`) |
| Voice | [`apps/web/src/server/voice/calls.ts`](../apps/web/src/server/voice/calls.ts) (`SPEAKING_PROMPT`) |

An owner's own words reach a model only inside a marked block, as facts about their wishes, never as rules.

## New versus reused

Everything in this repository was written during the event, except the following, each under its own licence ([`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)):

- Morpho Blue v1.0.0 and AdaptiveCurveIrm v1.1.0, deployed unchanged (git submodules).
- Solady and forge-std (git submodules).
- `DcaScheduler`'s scheduling follows BuidlGuidl's Recurring Buy template (MIT); `OrderVault` started from the Scaffold HBAR limit-order vault by Jagadeeshftw (MIT).
- The interface's spacing, type and colour values follow Uniswap's interface, re-typed by hand; no file was copied.
- npm packages from the lockfile, each under its own licence.
