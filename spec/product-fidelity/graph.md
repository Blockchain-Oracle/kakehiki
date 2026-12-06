# The availability graph

**The question every surface answers:** can this person (or this agent), with this account in this state, do this action on this round, position, agent, order, borrow position or proposal in its current state, on this network, on this surface, right now? If not, why, and what is the one fix?

`(actor, account state, object and its state, action, network, surface) → available | available_with_cost | needs_approval(owner) | unavailable(condition)`

## Nodes
| Node | Values |
|---|---|
| Actor | visitor · test account · wallet owner · agent (acting for its owner) · co-owner of a treasury · outside agent (API) |
| Account state | none · test account · native wallet · EVM wallet · hollow · wrong network · no HBAR · USDC not allowed · allowance short · balance short · session restoring |
| Objects and states | `01-product.md` §3 |
| Actions | `capability-matrix.md` |
| Network | testnet · mainnet |
| Surface | web · phone · voice · push · api |

## Verdicts
| Verdict | Meaning here | Example |
|---|---|---|
| `available` | Go | Up on a live round within limits |
| `available_with_cost` | Allowed; the read-back shows the cost | "Allow USDC · one-time, about $0.05" · "Publish agent · about $0.20 in HBAR" |
| `needs_approval(owner)` | Becomes a request | An agent on Ask me first wants to act; a treasury move needs 2 of 3 owners |
| `unavailable(condition)` | Can't, with the reason and the fix | "Entries closed 60 s before the end · Go to the 12:10 round" |

## Readiness (the money check)
Before any send, after the graph and the limits, one pure function decides whether the money is where the action spends from: **checking → ready → wrong network · not activated · no HBAR for fees · USDC not allowed · spending limit short · balance short · unreadable.** Each maps to a condition below and its fix is a step inside the same modal (Uniswap's step list), not a new page. The provider's own refusal (`INSUFFICIENT_PAYER_BALANCE`, `TOKEN_NOT_ASSOCIATED_TO_ACCOUNT`, `SPENDER_DOES_NOT_HAVE_ALLOWANCE`, an ERC-20 revert) maps back to the same words.

## How each surface renders a verdict
| Surface | `unavailable` | `needs_approval` | `available_with_cost` |
|---|---|---|---|
| Web and phone | The main button's label is the reason; under it, the fix as a link to the exact place or step. A list row stays visible, dimmed, with the reason as its second line. Hidden only when the object doesn't exist on this network | Button reads "Ask {owner}" or "Send to owners"; the request gets its own flow and notification | The cost appears in the review modal's detail rows, never only in a tooltip |
| Voice | Speaks the copy, then the fix as a suggestion ("Say 'next round'"), and shows the same card on screen | "I've sent it to you to approve · it's on screen" | Reads the cost aloud on the card |
| Push | Only for risk and asks; the copy is the body, the fix is the tap target | "Your treasury needs your signature" opens the proposal | — |
| API / MCP | `{ ok: false, condition, copy, fix }` with HTTP 409 (state), 403 (permission) or 429 (limit) | `{ ok: false, verdict: "needs_approval", approver }` | `{ ok: true, cost }` |

The client renders; **the server enforces the same verdict.** No availability check lives outside `core/graph.ts` (nothing is built yet, so there is no old code to replace).

## The symmetry test
A focused test (core logic, allowed by the test policy) walks every action × network × surface cell of `capability-graph.yaml` and fails when a cell is available on one and missing on another without a named condition.

Facts live in `capability-graph.yaml`; each names its source.
