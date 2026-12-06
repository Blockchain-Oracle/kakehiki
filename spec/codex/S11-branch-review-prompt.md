Read-only. Do not edit, create or delete any file.

You are the last reviewer before an ETHGlobal Agentic Markets submission (Building from Scratch; Hedera prizes "Smartest DeFi Agent" and "Most Profitable Agent"). Judges and their AI tools will read this repository at the current commit of branch `stage/s03-agents` and try the live app on Hedera Testnet. Review the repository as it stands.

Read:
- `context/requirements.md` (every requirement, R-ids) and `context/00-hackathon/submission-and-requirements.md`
- `README.md` and `.github/submission/fields.md` (what we claim)
- The code they link to, above all: `apps/worker/src/agents/runner.ts`, `apps/worker/src/agents/jobs.ts`, `apps/worker/src/agents/journal.ts`, `apps/worker/src/agents/treasury-job.ts`, `apps/worker/src/house/`, `apps/worker/src/keeper/`, `apps/worker/src/funder/funder.ts`, `packages/agents/src/news-trader/gate.ts`, `packages/core/src/records.ts`, `packages/core/src/ledger.ts`, `packages/contracts/src/*.sol`, `apps/web/src/agents/verify-decision.ts`, `apps/web/src/app/api/`
- `.gitignore`, `spec/README.md`, `LICENSE`, `THIRD_PARTY_NOTICES.md`

Find, ranked by how much each would cost us with a judge, with `file:line` evidence for each:
1. Anything that could disqualify or embarrass the entry: secrets or private keys in tracked files (check `git ls-files` content, `.env*` examples), personal details, code copied without its licence notice, names of reference products in shipped files, a README claim the code contradicts.
2. Bugs on money paths a judge could hit on testnet: calls, sell-backs, settlement and payouts, the test-account funder, agent spending under `AgentPolicy` and the DeFi grants, the House's refill, treasury schedules. Only real defects you can point to in code, not style.
3. Requirements in `context/requirements.md` that the code or README does not meet, by R-id.
4. Any place an agent could act before its decision record reached consensus, or a record whose hash chain Verify would reject.

Under 900 words. No praise, no summary of what works. If something is fine, leave it out.
