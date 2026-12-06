# End-to-end walk: 6 Dec 2026, production, web at `661e1ef` → `ad0b764`

- **Walked:** the deployed web app on Hedera Testnet in the built-in browser pane, signed out (desktop 1024 and 1440; phone 390 × 844 and light/dark through `scripts/walk_pages.py`); the docs site (32 routes × 4 views); the API and MCP server; production data read from the database and the mirror node.
- **Features used:** 26 of 34 (`features.md`). Not used: sell back, readiness, pay with HBAR, account actions (F9), push, Smart DCA's first buy (7 Dec 02:00 UTC), grades and Copy, and every signed-in step (calling a round, publishing an agent, borrowing, a treasury move), because the test-account funder and the operator are out of HBAR and USDC. Those journeys ran on the S01–S06 acceptance runs (`context/acceptance/runs/`).
- **Stranger check:** the landing page shows a live round with Up/Down in one screen; trying it takes one click to the Connect panel, which today says test funds are out. 112 page views had no sideways scroll, broken images or console errors.
- **Fixed on this walk:**
  - "What is the House?" in voice answered with the House agent's status, not the explainer · `661e1ef` (verified live)
  - the greyed test read now says why it needs a wallet or test account · `d424f1d`
  - an agent's Rules tab said "your" to visitors · `ad0b764` (verified live)
  - a publish waiting on our operator's HBAR showed a raw Hedera code · `6438202` (deploys with the next web build)
- **Still true, not a fault:** both House News traders have held 364 times since 00:21 UTC: six feeds published 8 headlines in 12 hours and one named BTC, ETH or HBAR, and each round's share costs 53¢, so a call needs a 57% chance. Leaderboard and Calls tab say so.
- **Needs Abu:**
  1. Faucet: about 300 test HBAR to the operator `0.0.6257546` (portal.hedera.com) and about 30 test USDC (faucet.circle.com, Hedera Testnet) to it too; I then share it with `apps/worker/src/setup/top-up.ts`: the House (≈ 100 HBAR, ≈ 10 USDC), the funder (≈ 100 HBAR, ≈ 20 USDC), the pool. Without it the House stops taking new calls around 19:00–20:00 UTC today, the judge link can't make test accounts, and no new agent can publish.
  2. Choose: let House Momentum also call on clear price momentum at its smallest stake ($0.30), or keep the News traders news-only (honest, but 0 calls on a quiet day).
- **Watched during judging:** Status page (Test accounts, House, Agents), the House page's float line, the funder's stock.
