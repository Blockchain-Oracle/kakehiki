# Judge access (Kakehiki, Hedera Testnet)

Written 6 Dec 2026, 09:15 UTC. Every code claim cites `file:line`.

## The path a judge takes

1. **Link:** `https://kakehiki.84.46.247.92.sslip.io/demo?judge=ethglobal-48fa35` (README "Try it" line, submission form, video cover). The app keeps the code for the tab (`apps/web/src/wallet/test-account.ts:97`, called from `apps/web/src/wallet/WalletProvider.tsx:18`).
2. **One press:** /demo's **Try it yourself** (or **Use a test account** in the connect panel) makes a real Hedera Testnet account in the browser: the key is made and kept in IndexedDB, the funder creates the account and sends **10 test HBAR and 3 test USDC** (`packages/core/src/accounts.ts:15`), then the account's own key adds USDC. No wallet, no seed phrase, no faucet, no sign-up.
3. **Core moment:** /demo's "Try first" goes to **Call Up or Down on BTC 5 min**; the first call asks for the spending limit ($20 chosen, `packages/core/src/accounts.ts:34-36`). The call, its round and its payout are real RoundBook transactions on HashScan.
4. **Make an agent** from /agents/new with the same account; its decisions land on its own Hedera topic before it acts.
5. **Keep it:** **Export key** and **Keep my work** in the account panel; the same browser resumes the same account (`apps/web/src/app/api/test-account/route.ts:39`).

Everything a judge touches is the real product on Hedera Testnet: real RoundBook, HouseVault, PriceGate, AgentPolicy contracts, real HCS topics, real Circle test USDC (`0.0.429274`). Nothing is mocked.

## Limits

| Limit | Value | Where |
|---|---|---|
| New test accounts per IP per rolling day | 3 | `packages/core/src/accounts.ts:20`, checked `apps/web/src/app/api/test-account/route.ts:51` |
| Judge code | lifts the per-IP limit only (a judging room shares one IP); never a shared account | `apps/web/src/server/requester.ts:17-24`, `route.ts:49-51` |
| Judge codes configured | `KAKEHIKI_JUDGE_CODES=ethglobal-48fa35` on the web app (Coolify `utibq4qmnfchadqkw6cwerut`, runtime) | set 6 Dec 09:12 UTC |
| One per browser | another key from the same browser is refused | `route.ts` (`test-account-limit`) |
| Top-up | 5 HBAR + 2 USDC once a day per account | `packages/core/src/accounts.ts:18` |
| Funder reserve | counts itself out below 1 grant held back; warns under 5 | `packages/core/src/accounts.ts:22-23`, `apps/worker/src/funder/funder.ts:151` |
| Funder status freshness | the page treats the funder as closed if its status is over 2 min old | `apps/web/src/server/test-accounts.ts:24-29` |
| When the funder is out | **Try it yourself** and **Use a test account** are greyed out with "Test funds are out for now · we're refilling them" before the press | `apps/web/src/wallet/test-offer.ts`, `connect-page.tsx`, `demo-page.tsx` |

## Budget

Testnet only: **$0 real money.** Each judge costs the funder 10 test HBAR + 3 test USDC plus account-creation fees. For 20 judges plus the reserve: about **230 test HBAR and 66 test USDC** in the funder.

## Breakers (checked 6 Dec 09:10 UTC, mirror node)

| Breaker | Now | Needed for judging | Fix |
|---|---|---|---|
| Funder `0.0.11759287` | 1.00 HBAR, no USDC | ≥ 230 HBAR, ≥ 66 USDC | **Abu's click:** Hedera faucet (portal.hedera.com/faucet) and Circle faucet (faucet.circle.com) to `0.0.11759287` |
| House `0.0.11736076` (fees, float) | 8.51 HBAR | float stays above 5 HBAR (`packages/core/src/house.ts`, `float.critical`) | faucet HBAR |
| Archiver `0.0.11736080` (proofs on HCS) | 3.76 HBAR | a few thousand messages through 10 Dec | faucet HBAR |
| Agents runner `0.0.11753481` | 2.02 HBAR, 3.5 USDC | agents' own fees | faucet HBAR |
| Shared IP in a judging room | 3 per IP per day | unlimited with the code | the `?judge=` link |
| Gates that bounce judges | none: no CAPTCHA, no allow-list, no region lock in the app | – | – |
| Expiry inside the judging window | test accounts don't expire | – | – |

## Still to do

- [ ] Abu: faucet HBAR and USDC to the funder (and the House, archiver, agents runner); then walk the link above as a stranger in a fresh browser (part of `e2e-walkthrough`).
- [ ] README "Try it" line and the submission form carry the `?judge=` link (S11 README).
