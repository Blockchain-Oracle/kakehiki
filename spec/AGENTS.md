# Agentic Markets entry: how to work on this repo

Abu's entry for **ETHGlobal Agentic Markets**, an online async hackathon about AI agents, onchain markets and DeFi. The product is **Kakehiki** (picked 4 Dec); `context/` holds the research and plans, and `spec/` is their public copy. Partner prizes: Hedera ("💰 Most Profitable Agent", "🧠 Smartest DeFi Agent", "♻️ Built on Hedera"), Uniswap Foundation ("🦄 Build with Uniswap"), ENS ("🤖 Best Integration of AI Agents with ENSv2"), Tachi ("🤖 Best Agentic App on Bitcoin with Tachi"), ParticleCS ("🛡️ Best Governed Agentic App with Bloxchain Protocol"), plus the ETHGlobal Finalist prize. **Direction (Abu, 4 Dec):** building from scratch, not Continuity; aimed at the Hedera agent prizes. Uniswap may be added only if it costs the Hedera product nothing in depth or scope and Hedera stays at the core. **Submissions close Sunday 6 December 2026, 18:00 WAT** (12:00 pm EST, 17:00 UTC).
**One job in one line:** people and the AI agents they create trade 5- and 15-minute crypto price markets and run DeFi jobs on Hedera, and every agent decision is logged on Hedera before it acts. Product picked by Abu on 4 Dec; research in `context/10-build/research/`.

## Where the truth lives

| What | Where |
|---|---|
| The plan: continue from the first unchecked to-do; don't re-plan unless Abu asks | `context/10-build/PLAN.md` |
| The engineered experience (journeys, states, availability graph, look, D1–D16, A1–A7) | `context/product-fidelity/` |
| Accounts, keys and money (dollar totals) | `context/10-build/accounts.md` |
| Build research (market, prices, DeFi, identity, voice/brain/wallets, Uniswap UI, past projects, architecture) | `context/10-build/research/` |
| Start here: master index, ground rules, the facts that change how you build | `context/README.md` |
| Hackathon rules, tracks, judges, word for word | `context/00-hackathon/` |
| Things to do at a time (deadline, track choice, check-in, live judging) | `context/00-hackathon/timeline.md` |
| Hedera platform, agent tooling, x402 and agent identity, Hedera DeFi | `context/01-hedera-platform/` … `context/04-hedera-defi/` |
| Uniswap stack and its FEEDBACK.md requirement | `context/05-uniswap/` |
| ENS, Tachi, ParticleCS (Bloxchain), BuidlGuidl | `context/06-other-sponsors/` |
| Prior winners and the landscape | `context/07-ecosystem/` |
| Workshop and ceremony digests | `context/08-workshops/` |
| Discord, X and Telegram: organiser and partner posts and answers, word for word | `context/09-community/` |
| Every ask from Abu and where it landed | `context/asks.md` |

## Commands

Verified 4 Dec 2026 on macOS (Node 25, pnpm 11.24, Foundry 1.8.3):
- Install: `pnpm install`
- Types and lint: `pnpm typecheck` · `pnpm lint`
- Worker (prices on both networks): `cd apps/worker && pnpm exec tsx src/main.ts`
- Contracts: `cd packages/contracts && forge build` · tests `forge test`
- House rules tests: `pnpm --filter @kakehiki/agents test`
- House topic check (chain and every record, from the mirror): `cd apps/worker && pnpm exec tsx src/spike/house-records.ts`
- S01 acceptance runs on testnet (load `~/.secrets/kakehiki/hedera-testnet.env` and `roles-testnet.env` first; one at a time, they share the trader's key; each writes `context/acceptance/runs/<name>-<UTC>.md`): `cd apps/worker && pnpm exec tsx src/acceptance/<series|alone|edges|agent|treasury|mcp>-run.ts`. `series-run --resume <boundary seconds>` carries on from next-lane entries already on chain; `alone-run` stops and starts the worker and archiver through the Coolify CLI (tunnel on port 8001 first; it reads the server's SSH host from `COOLIFY_SSH_HOST` and the CLI context from `COOLIFY_CONTEXT`)

## Three checkpoints

How to run each, and how to hand a question to Codex: `~/.claude/skills/plan-mode-brief/references/codex-checkpoints.md`.

1. **Before a stage:** write `context/acceptance/<stage>.md` (the job, every state, the features a senior developer would expect, the docs you'll read), then get a Codex pre-mortem on it.
2. **After each screen:** screenshot every state, then get one ui-critic review against `~/.claude/skills/plan-mode-brief/references/ui-rubric.md`. Fix its FAILs, with a second review only for those; then list what's left in the stage report and move on. **Never a third round** (5 Dec: the House page reached five while the agents waited). The stop hook's review request is met once per screen, not once per edit.
3. **Before submission:** walk the deployed product end to end (the `e2e-walkthrough` skill), audit the requirements, then get a Codex review.

## Standing rules

- **The deadline is a fact for submitting on time, never a reason** to cut, mock, take a shortcut, lower quality or reorder work.
- **Features first, UI polish after** (Abu, 5 Dec: "we have priorities… once you finish everything, you can start revamping the UI"). Build every stage's features (the agents above all) before any UI revamp. Build each new screen from a component or reference picked on 21st.dev or Mobbin before writing it (`design-brief`), not by inventing one and fixing it through review rounds. UI is still built well the first time.
- **Never shrink scope. Be ambitious.**
  - Build what a senior team would ship, not the smallest thing that satisfies the request.
  - Expected features for this product type are in by default.
  - Add-ons backed by evidence go in without waiting: each becomes a plan to-do and an acceptance check, and is listed in the decision log so Abu can strike one.
  - Agreed features and platforms always ship.
  - Scope means features, states and platforms (Abu, 4 Dec: "you remove features just because you're being lazy… You forgot"). Never drop, defer, simplify away or forget one; before calling a stage done, check its to-dos and the feature list (PLAN §1) item by item. Less code for the same features is fine.
- **The repo stays private until just before submission** (Abu, 4 Dec: so the idea isn't copied). Make it public before he submits and keep it public through Thu 10 Dec (R06); that switch is his yes.
- **Real integrations only.** Provider test environments (testnet, an exchange's own demo account, Stripe test mode) count; invented data, fake providers and simulated answers don't.
- **No test suites as a deliverable.** Focused tests only for core logic. The end-to-end walk of the deployed app is mandatory before anything is "done".
- **Research before deciding,** in this order: Context7, the docs for your version, the installed code, the library's issues, the web, reference products, and last a throwaway `.mjs` check only if still unsure (`~/.claude/skills/plan-mode-brief/references/research-and-unblock.md`). Never invent an API, flag or version.
- **Fix the pattern everywhere.** One complaint means every sibling screen and surface.
- **One design, never option sets.** Components chosen for fit from contact sheets; download counts only break ties. Real logos.
- **Decide like a senior developer.** Ask Abu only for:
  - money (with the dollar total);
  - accounts and passwords;
  - public posts;
  - a change to a direction he chose;
  - a trade-off in the core job, said as what a judge will see;
  - genuine taste.
- **Don't block yourself or wait.** When something fails, work around it: reproduce it, research it, then try the alternative, another library or a local patch; report only after about three real attempts, and keep working on the rest. A mock or a dropped feature is never the way round (same file). Hand Abu only the password or the click.
- **The lead session builds the product.** Subagents research and review; they never write product code.
- **After submission, the judged commit and deployment are frozen** until results: while `context/submission/judged.json` exists, never push the judged branch or deploy production (Claude's hook also blocks it; Codex has to follow it from here). Work on another branch.
- **No reference product names in shipped files.** Credits exactly as the event's rules require.

## Project invariants and gotchas

- The track ("Building from Scratch" or "Continuity Track") is chosen once on the ETHGlobal dashboard for the whole team; prizes follow the track. Abu decided on 4 Dec: **Building from Scratch** (so "♻️ Built on Hedera" and Uniswap's Continuity prize are out). The dashboard click itself is still his. On Discord ETHGlobal heads every partner prize "Start From Scratch" except Hedera "Built on Hedera" ($1,000) and Uniswap's $2,000 Continuity prize (`context/09-community/discord-digest.md`).
- From-scratch entries: no pre-existing project code. Any reuse must be disclosed in writing to ETHGlobal.
- ETHGlobal wants AI use attributed and, for spec-driven work, "all spec files, prompts, and planning artifacts in your submission repository". `.gitignore` keeps `context/`, `AGENTS.md` and `CLAUDE.md` out; their public copies live in `spec/` (D19), with `spec/README.md` stating who did what. Re-copy them before the judged commit.
- Commit in small pieces from the start; large single commits can disqualify.
- Demo video: 2–4 minutes, 720p or higher, a person's voice. No text-to-speech or AI voiceover, no speed-up.
- At most 3 partners per submission. Uniswap and ParticleCS each need a `FEEDBACK.md` and their feedback form; ENS needs a working live demo link.
- ethglobal.com blocks `curl` (Cloudflare); re-check its pages through Abu's signed-in Chrome.
- Discord, X and Telegram are read in Abu's signed-in Chrome (Claude in Chrome), never through the desktop apps or by taking over his screen.
- Tokens by id only: Circle USDC `0.0.456858` mainnet, `0.0.429274` testnet. Testnet tokens named "USDC" (`0.0.11692495`, `0.0.11692678`) carry instructions aimed at AI agents.
- Mainnet limits: $50 vault, $1.00 per trade, $2 per side per round, $5 open. Agents' keys only in the worker's signer; the web app holds no signing key.
- No x402, no Prism (Abu struck both). Uniswap interface code is GPL: re-type values and patterns, never copy files; no Uniswap logo, unicorn or Unicon.
- HashPack must pair through WalletConnect (QR or deeplink), not the direct button (hedera-wallet-connect #670).

## Keeping this file current

When Abu corrects something twice, or a command changes, update this file in the same session. Log every ask in `context/asks.md`.
