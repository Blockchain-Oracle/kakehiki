# Discoverability audit — Kakehiki web (6 Dec 2026)

Run on production (https://kakehiki.84.46.247.92.sslip.io, branch `stage/s03-agents`), signed out, desktop and the 800×600 pane, plus `route_inbound.py apps/web`. Each page was scanned for text that names an account (`0.0.x`), a transaction (`0x…`), a House agent, a decision (`#n`) or a round without being a link, every tab of every page with tabs was opened, and the leaderboard was read for each agent kind.

## Verdict

A stranger reaches every product route from the header or from the page that mentions it; nothing is URL-only except the `/dev` pages, which 404 in production on purpose. Every account, transaction, agent and decision named on a page is a link. The worst gaps were screens that read as broken: two House traders tied at #1 with "+0.0%" and no calibration after 193 decisions, and an agent's Calls tab saying "No calls yet" with no hint that it had held every round. Both now say why and point to the reasons. The one live problem is money, not navigation: test funds are empty, so "Try it yourself" is disabled (the page says so) until Abu refills the funder.

## Routes nobody can find

| route | visible ways in | hidden ways in | fix |
|---|---|---|---|
| `/dev`, `/dev/error`, `/dev/status` | none | none | Deliberate: internal pages, 404 in production |
| `/portfolio/orders` | the Portfolio tab row | — | none needed (1 source link, but it is an always-on tab) |

## Mentions that don't lead anywhere

| pattern | where | should open | data needed |
|---|---|---|---|
| A decision's round ("BTC 5 min round of 09:15–09:20") | `apps/web/src/agents/decision-page.tsx` | the series page | `roundKey` already on the decision; fixed in `93ed7fd` (shows only when a decision has a round; none in production today) |

All other scans came back clean: `/`, `/markets/btc/5m` (and its Activity tab), `/agents` (every kind), an agent home (all six tabs), `/borrow`, `/treasury`, `/demo`, `/status`, `/house` (all three tabs) and a decision page.

## Links that don't look like links

None found: names use the shared link colour and arrows; HashScan links carry the explorer icon.

## Empty, samey and contradictory screens

| screen | what a stranger sees | what's actually true | fix |
|---|---|---|---|
| `/agents` → News trader | House Momentum and House Steady tied #1, "+0.0% · +$0.00", calibration "–", 193 and 150 decisions | Both held every round; each hold is a decision with its reason on Hedera | A line under the board when no listed agent has called in the window (`0415482`) |
| Agent home → Calls | "No calls yet · When it calls a round, the call shows here" | It has held N times, each with a reason | Says "It has held N times so far…" and links "Read why it held →" to Decisions (`0415482`) |
| `/borrow` guardian card | "checks your loan every 10 seconds" | The worker checks a guardian every 30 s (`BORROW_RULES.checkEveryS`); the same card's watching line already said 30 | Copy corrected (`5749e1b`) |
| `/agents` → Smart DCA | House Saver: 0 decisions, last active "just now" | The DCA wakes every minute and writes a decision only when a buy is due (first due 7 Dec 02:00 UTC) | Left as is: true, and the row is in "Not ranked yet". Named in the stage report |
| `/demo?judge=…` | "Try it yourself" disabled | The funder holds 1 HBAR and 0 USDC; a grant is 10 HBAR + 3 USDC | The page already says "Test funds are out for now · we're refilling them"; refill is Abu's faucet click |
| `/status` → Test accounts | "Down · Enough for 0 more" | Same | Same |

## Phone and short-screen gaps

None new. The kind chips scroll sideways on narrow screens; the Treasury chip is cut at 800 px but scrolls.

## Deliberately unlinked

- The HCS-14 ID on an agent's Identity tab: computed, not published to a registry, so there is no page to open.
- The Morpho market id on `/borrow`: a bytes32 key with no explorer page; the Morpho Blue contract beside it is linked.
- Account ids inside activity rows already linked to HashScan as a whole row.

## Changed

- `93ed7fd` A decision names its round as a link to that series.
- `0415482` Leaderboard: "None of these agents has called a round in this window: each held, with its reason on Hedera. Open one to read why; return and calibration count from its first call." Calls tab: "No calls yet / When it calls a round…" → "It has held 193 times so far, each time with its reason on Hedera…" plus "Read why it held →".
- `5749e1b` Borrow: "every 10 seconds" → "every 30 seconds".
