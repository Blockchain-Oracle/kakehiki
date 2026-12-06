# S06 treasury · mechanics · 2026-12-06T03:19:46.647Z

- treasury 0.0.11755854 created by the trader: SUCCESS · fee 1.36382233 ℏ · https://hashscan.io/testnet/transaction/0.0.11737744@1796527076.589896232
- mirror key: 2 of 3 (03caa07a, 035772ad, 032885d9) · automatic associations -1
- schedule 0.0.11755856 proposed by the trader: SUCCESS · fee 0.38966351 ℏ · https://hashscan.io/testnet/transaction/0.0.11737744@1796527079.718187666
- decoded from its body: {"kind":"hbar","to":"0.0.6257546","tinybars":"10000000"} · payer 0.0.11755854 · signers 1
- expires 2026-12-06T04:18:03.000Z · executed not yet
- HIP-755 signSchedule() failed to send: TransactionExecutionError: The total cost (gas * gas fee + value) of executing this transaction exceeds the balance of the account.

This error could arise when the account does not have enough funds to:
 - pay for the total gas fee,
 - pay for the value to send.
 
The cost of the transaction is cal
- after HIP-755: no second signature on the schedule after 90 s
