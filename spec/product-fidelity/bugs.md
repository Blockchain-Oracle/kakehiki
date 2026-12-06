# Bugs found during the fidelity pass (money and safety first)

Nothing is built yet, so there are no code bugs. The spec risks below are tracked as research tasks in `integrations.md` ("Still unknown") and must be closed in the first spike before the code that depends on them.

| # | Where | Risk | What should happen | Severity |
|---|---|---|---|---|
| R1 | Rounds contract (D4) | Pulling USDC per trade may cost more gas than the internal ledger it replaces | Measure on testnet; if a trade's network fee exceeds 2% of the $0.25 minimum, return to deposit-once. **Measured 5 Dec (spike.md #20): the pull is 18% of an `enter`, so deposit-once would not get under 2%; settled by D52 (fee shown, $0.30 minimum kept)** | money |
| R2 | Settlement | A forged or stale Supra proof settles a round | Timestamp window `[T, T + few s]` plus Chainlink band; refund when neither passes | money |
| R3 | Live-round entries | A watcher who sees the price before the oracle trades against the house | Fill at the first oracle price after the request; close entries 60 s before the end; spread `2.5¢ + φ(d)√(2 s/τ)` | money |
| R4 | Agent accounts | Threshold-key agent accounts may not sign through HashPack | Test; fall back to a simple key plus "return all to my wallet" | safety |
| R5 | Morpho Blue | Unproven on Hedera's EVM; HTS token association for the market contract | Deploy and walk supply/borrow/repay/liquidate on testnet before building the Borrow UI | money |
| R6 | Testnet tokens | Tokens named "USDC" carry instructions aimed at AI agents | Allow-list by token id in the agent gate and in every picker | safety |
