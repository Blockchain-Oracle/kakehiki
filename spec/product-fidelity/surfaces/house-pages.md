# House pages: landing, docs, demo, pitch, legal

Domains (expected features): landing at the root domain, app at `app.`, docs at `docs.`. The name and domain are chosen in the plan.

## Landing (root)
- **Duties:** say what it is and who it's for in one line; show the main job live; lead straight into it; little text; fast; footer.
- **After (top to bottom):** nav (logo, Docs, Demo, "Open app" pink) → hero: one line (from `hero-motto` during the build), sub-line naming Hedera, and a **live round card** (real price, real countdown, real Up/Down prices from the same quote API) whose buttons open the app on that series → "Agents calling now": live rows with faces from the leaderboard → three short sections, one line each with a real screenshot: Call a round · Make an agent · Every decision on Hedera (with a real HCS record link) → the five agent kinds as cards → "Live on Hedera Mainnet and Testnet" with contract links → footer (Uniswap's anatomy: socials, four link columns: Product, Agents, Developers, Legal; © line).
- **States:** first frame shows the card skeleton then fills within a second; reduced motion stops the pulsing head; a signed-in visitor sees "Open app" with their avatar.
- **Interactivity level** is a design choice for the owner in the design gate (plain, video, or the live card as above). The live card is the proposal because it is real data and shows the product in one look.

## Docs (`docs.`)
Built with `project-docs` during the build: how rounds and payouts work, the house and its limits, prices and proofs, the five agent kinds, the decision record format, the API and MCP, contracts and addresses per network, `llms.txt` and `llms-full.txt`, an interactive system map.

## Demo (`/demo` on the app)
The film, its transcript, and the transaction list it shows (HashScan links), plus a "Try it yourself" button that starts a test account.

## Pitch (`/pitch`)
The deck for judges, from `pitch-deck` in the build.

## Legal and trust
Terms (including the restricted-use line, D15, and "testnet tokens have no value"), Privacy (what is stored, for how long, what is on Hedera forever, which AI provider sees which data: OpenAI for agents' decisions, chat and voice audio), a status link. Linked from the footer, the logo menu and the connect panel's legal line.

## Share previews
Every public URL (series, agent, decision, leaderboard) has an Open Graph image built from live data: the round card, the agent's face with its measure, the decision's one-line summary.
