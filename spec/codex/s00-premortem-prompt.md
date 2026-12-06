Read-only. Do not edit, create or delete any file.

You are reviewing a build plan before any code exists. It is an entry for ETHGlobal Agentic Markets aimed at Hedera's "Smartest DeFi Agent" prize. Read these files yourself (do not rely on any summary):

- context/10-build/PLAN.md (the staged plan)
- context/acceptance/S00.md (the first stage's acceptance list)
- context/10-build/accounts.md
- context/product-fidelity/README.md, integrations.md, bugs.md, capability-graph.yaml, flows/00-shared-money-flow.md, flows/trade.md, flows/agents.md
- context/10-build/research/01-market-mechanism.md §6 and 08-prediction-market-architecture.md §8–§10
- context/00-hackathon/tracks-and-prizes-verbatim.md (Hedera section) and submission-and-requirements.md

Run a pre-mortem: assume the entry failed. Find, with file:line evidence:
1. Money and safety holes in the market design (house vault, oracle settlement, live-lane fills, caps, payouts pushed to wallets, voids) that would let someone drain the vault or lock funds.
2. Hedera-specific traps the plan has not accounted for (HTS association for contracts, ERC-20 facade quirks, gas estimation, schedule service limits, threshold keys, hollow accounts, mirror node lag).
3. Missing states or features a senior team would expect in S00 and in the stages it unblocks.
4. Stage-order mistakes: anything a later stage needs that an earlier stage does not build.
5. Requirements of the Hedera prize or ETHGlobal that no stage clearly delivers.

Rank by severity. At most 900 words. No praise, no restating the plan.
