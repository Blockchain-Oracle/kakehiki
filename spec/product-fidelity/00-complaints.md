# The owner's asks and dislikes (4 Dec 2026), and the pattern behind each

Nothing is built, so there is no walk yet. Rows are the owner's own words (**owner**, with the file and line), his standing rules from his past products (**owner, earlier product**, cited to `../10-build/research/07-past-projects-ui.md` §6, which quotes his memory files and code), or **hypothesis** (seeded from the Hedera brief, Uniswap's interface and reference products, until a walk confirms it).

## From the product pick (asks.md:16–18)
| # | What he said | Source | Pattern behind it | What fixes the class |
|---|---|---|---|---|
| C1 | "Everything here is exactly what we should build"; "I don't want you to go and be truncating the features or like reducing the scope" | owner, asks.md:16 | Scope drift: one feature of five gets depth, the rest become stubs | Every agent kind gets the same depth: create, budget, decide, act, log, stop, delete, leaderboard (rule 5, `capability-matrix.md`) |
| C2 | Prediction markets "on minutes", with "limits to like the amount you can trade at the time" | owner, asks.md:16 | A house that can be drained by one trade or one round | Vault caps checked as you type, the same numbers in the ticket, the API and the agent's gate (conditions `over-per-trade`, `vault-side-full`, `vault-open-cap`) |
| C3 | "How are we going to get our price that's decentralized?" | owner, asks.md:16 | A result nobody can check | Every round shows the oracle print, its second and the settle transaction; Verify rebuilds the proof (rule 13, A4) |
| C4 | Works on "testnet and mainnet too" | owner, asks.md:16 | Features that exist on one network only, silently | Every capability has a cell per network; a gap names its reason (`capability-matrix.md`, `modes.md`) |
| C5 | Agents "proactive and reactive" to live data | owner, asks.md:16 | Agents that only run when poked, or stop silently | Each agent shows its next check and its last pass in words; "why it didn't act" is always written (rule 14, `flows/agents.md`) |
| C6 | Guardrails; decisions logged on Hedera Consensus Service | owner, asks.md:16 | Limits that live only in prose; logs written after the fact | Every limit names who enforces it (network, contract, agent); the decision is written before acting, blocked ones too (rule 12) |
| C7 | A leaderboard "whereby you can create your agent… compete with other agent" | owner, asks.md:16 | Leaderboards that are empty or rank by volume | Boards per network and kind, house agents from day one, ranked net of deposits (D12) |
| C8 | On-chain agent identity "alongside its own profile picture" | owner, asks.md:16 | Agents shown as a letter or a stock icon | Every agent has a picture stored on Hedera and shown everywhere it appears (rule 1, identity lens 10) |
| C9 | A view of the agent's memories | owner, asks.md:16 | Black-box agents | A Memory tab: what it knows, what it saw, what it learned; each item can be edited or forgotten (`flows/agents.md`) |
| C10 | A voice agent that "feels more like a human" | owner, asks.md:16 | Voice that answers differently from the screen, or acts on a misheard word | One brain for chat, voice and scheduled runs; speech proposes, a click confirms (D10, rule 11) |
| C11 | "You already have an account created for you" for people without a wallet; a first-time onboarding | owner, asks.md:16 | A wallet wall before any value; a shared demo wallet nobody uses | A per-browser test account at the first real action, funded by us; wallet only for mainnet (D6) |
| C12 | No x402 ("strike that"); don't use Prism | owner, asks.md:16 | — | Out of scope; nothing in the spec depends on either |
| C13 | Strict product fidelity from the Uniswap interface: "components, colors, modals, footer, header, sidebar, connection flow, logos" | owner, asks.md:16 | A look invented per screen | `look.md` locks tokens and patterns from the Uniswap code; `components.md` maps each pattern |
| C14 | Chart and layout ideas only from Masayume, Owarine, Agari, Mitoshi, Kakure; other repos are not his | owner, asks.md:17 | Borrowing from products that are not his | `07-past-projects-ui.md` is the only past-product source; no code is copied |
| C15 | Morpho Blue deployed on Hedera for the guardian; Uniswap pink; $50 seed with limits, testnet with more | owner, asks.md:18 | — | D13, `look.md`, D16 |

## From his earlier products (standing rules)
| # | What he said before | Source | Pattern | What fixes the class |
|---|---|---|---|---|
| C16 | Show the product first; ask for the wallet at the end; a judge tries it in 30 s | owner, earlier product (`07` §6.1) | A gate before value | Markets are live and readable with nothing connected; the test account appears only at the first action (lens 4, 18) |
| C17 | Placing a trade never needs a scroll; the amount is a big centred number with Max | owner, earlier product (`07` §6.2) | The main action below the fold | Ticket fits one screen at 390×700; on phones it is a bottom sheet with side, amount, readout and button (`surfaces/web.md`) |
| C18 | Minimal text; no explainer paragraphs | owner, earlier product (`07` §6.3) | Copy as a substitute for design | One line per card or dialog; details behind a disclosure (rule 8) |
| C19 | A disabled control says why, or carries its fix | owner, earlier product (`07` §6.4) | Silent refusals | The button's label is the reason (Uniswap's ladder); the graph owns every reason (rule 2) |
| C20 | Never empty: no empty lanes, no "0 decisions" agents, no "0:00" timers, no "coming soon" | owner, earlier product (`07` §6.5) | Pretend or dead states a judge sees | Real house agents; real countdowns from one clock; next-round cards always present (rule 15) |
| C21 | Charts open on 1-minute history, never a blank live line, with hover | owner, earlier product (`07` §6.6) | Blank first frames | Chart seeded from 1-minute candles before the live line; crosshair readout (`components.md`) |
| C22 | Real logos for every asset, drawn faces for every agent, never a letter | owner, earlier product (`07` §6.7) | Unidentifiable rows | Identity lens 10; agent pictures (C8) |
| C23 | Test money is never called "Live" or real; no demo/live picker | owner, earlier product (`07` §6.8) | Confusing which money is at risk | Testnet is a real network mode with its own mark on every screen; no paper money exists anywhere (`modes.md`) |
| C24 | Phone first: checked at 390 and 320 px; ticket and Add funds as bottom drawers on phones | owner, earlier product (`07` §6.9) | Desktop-only layouts | Uniswap's sheet-on-phone rule for every modal and menu (`look.md`) |
| C25 | Finish or remove; no half-built features | owner, earlier product (`07` §6.10) | Stubs | No "coming soon"; every control has a verified outcome (rule 10) |
| C26 | No UI click sounds, no sparkle icons | owner, earlier product (`07` §6.11) | Gimmicks | Sound only for a won round and a critical guardian alert, switchable; no sparkle icon for AI |
| C27 | Sweep the class, not the instance | owner, earlier product (`07` §6.12) | One-off fixes | This folder: rules and the graph, not per-screen patches |

## Hypotheses (from the brief, Uniswap and reference products)
| # | Expected failure | Source | Pattern | What fixes the class |
|---|---|---|---|---|
| C28 | A judge can't tell what the agent decided, why, or whether it was allowed | hypothesis: Hedera brief "judging how smart and useful your agent is"; "Useful decision audit trail on HCS" | Decisions hidden in logs | A page per decision: what it saw, options weighed, checks with limits and values, action, cost, outcome, proof on HashScan, next-day grade (`flows/agents.md`) |
| C29 | A trade fails on a Hedera-only snag (token not associated, no HBAR for fees, HashPack paired the wrong way) and the person sees a raw error | hypothesis: `integrations.md` (association, hollow accounts, issue #670) | Provider errors leaking through | Every Hedera snag is a named condition with its one-click fix inside the same flow (`graph.md`) |
| C30 | An agent spends more than its owner meant | hypothesis: Agent Kit spend-cap policy unmerged (#1190), HIP-336 caps a total only | Limits enforced only in prompts | Budget = allowance (network), per-trade and daily caps (contract and agent gate), large moves need the owner (D8, `flows/agents.md`) |

## Follow-ups
| # | What he said | What it binds |
|---|---|---|
| F1 | "$50 seed plus $100 per trade… testnet… more than $50 worth of tokens" (asks.md:18) | D16; to confirm in the next message: $1.00 per trade on mainnet |

## Beyond what he said (same patterns, found in this audit)
- C2's limits must also apply to agents and to the outside-agent API (A3): one gate, every surface.
- C3's proof also applies to agent actions: each DCA buy, order move, guardian top-up and treasury execution links to its transaction and its decision record.
- C8's picture also appears in the leaderboard, the decision log, toasts, push notifications, the voice panel and HashScan's profile link.
- C11's test account must reach every feature on testnet, voice and agents included ("a trial gets every feature").
- C19's reasons apply to agents too: an agent that did not act writes why (market closed, cap reached, out of HBAR, brain budget spent).
- C21's history-first rule applies to agent value charts and the vault's NAV chart.
