Read-only. Do not edit, create or delete any file.

You are reviewing the plan for stage S01 of a hackathon product before any of its code is written: a pre-mortem. Imagine S01 shipped on Hedera testnet and then failed (lost the house's money, paid the wrong person, got stuck, couldn't settle, was gamed by a trader or an agent, or was cheaper to attack than to use). Find what in the plan causes that, and what is missing.

Read these files yourself:
- context/acceptance/S01.md (the stage's acceptance list: the thing under review)
- context/10-build/PLAN.md §2 "Contracts" table, the S01 stage under §11, and the decision log §13 (D21, D24, D25, D27, D31, D32)
- context/10-build/research/01-market-mechanism.md §6 (pricing, caps, settlement)
- context/10-build/research/08-prediction-market-architecture.md §8.3–8.6 and §10
- context/10-build/spike.md (rows 1–16 are live testnet measurements: gas, fees, Supra behaviour, HTS response codes, Schedule Service costs)
- context/product-fidelity/flows/trade.md and context/product-fidelity/capability-graph.yaml (the "Rounds" conditions)
- context/requirements.md rows R27, R44, R50, R55
- packages/contracts/spike/SpikeBook.sol and packages/contracts/src/HbarUsdOracle.sol (existing code style)

Find, in this order:
1. Ways the house vault can lose more than its caps say, or be drained (pricing, skew, reservations, sell-back, the live lane's commit-then-price window, the canonical price rule with replacement until final, ties, rounding).
2. Ways a trader or an agent can be paid wrongly or lose funds for no fault of theirs (payout batches, claimable, void and refund ordering, an agent revoked mid-request, frozen or unassociated accounts, Hedera's response codes).
3. Liveness: what stops rounds settling or refunds happening (keeper down, Supra gaps, proof timing, Hashio limits, the hourly void sweep, gas sizing), and whether the void and refund paths can always be reached by the person alone.
4. Hedera-specific traps the plan misses (HTS system contract behaviour, association, allowances owner→contract for agents, Supra pull contract quirks in spike.md rows 1–3, contract size limits, block timestamp granularity, gas estimation).
5. Missing states, features or tests a senior team would expect in this stage; anything in the acceptance list that contradicts PLAN, the decisions or the measurements.
6. Economics on mainnet as specified ($50 seed, $1 per trade): whether the House agent (R50, R55) can have positive books given the measured fees, and what the plan should change.

For each finding give: severity (blocker / serious / minor), the file:line it comes from, what goes wrong concretely, and the fix in one or two sentences. No praise, no restating the plan. At most 1,600 words.
