Read-only. Do not edit, create or delete any file.

Pre-mortem for stage S06 (Treasury and the Treasury agent) of a Hedera hackathon build (Next.js web app + Node worker, @hiero-ledger/sdk 2.79/2.91, mirror node REST, WalletConnect HIP-820 for HashPack/Kabila).

Read these files yourself:
- context/acceptance/S06.md (what must be true at the end, and the facts that shape the build)
- context/product-fidelity/flows/defi-jobs.md (section "## 4. Treasury and the Treasury agent")
- context/10-build/research/03-hedera-defi-actions.md (section 4, lines ~267-320)
- apps/web/src/wallet/sign.ts (prepareNative: how a browser test key or a WalletConnect wallet signs a native transaction)
- apps/web/src/server/session.ts (owner session proven by a signed message)
- apps/worker/src/agents/jobs.ts (runGuardian and sendAs: how an agent decides, writes its HCS decision record, then sends from its own account)
- packages/hedera/src/saucerswap.ts (SaucerSwap V2 router ABI used for swaps)
- packages/core/src/flow.ts (money action names)

Planned design: a treasury is a native account whose key is a KeyList threshold of owners' single keys, created by the connected wallet with unlimited automatic token associations; proposals are ScheduleCreate (scheduled payer = the treasury, admin key = an app-held key or a Kabila owner's key, expiry 1h-7d) of CryptoTransfer, a ContractExecute to the SaucerSwap V2 router (multicall exactInputSingle + refundETH / unwrapWHBAR), or CryptoUpdate for owner/threshold changes; owners approve with ScheduleSign; the server indexes treasuries and proposals in Postgres after verifying them on the mirror and decoding transaction_body; the Treasury agent (its own account and HCS topic) writes a decision record then ScheduleCreate's a swap toward the owners' target USDC share.

Imagine it is 12 hours from now and S06 failed or shipped broken. List the most likely causes, ranked by likelihood x damage, each with the concrete check or design change that prevents it. Cover at least: signatures carried by ScheduleCreate, scheduled payer semantics, CryptoUpdate key change needing the new key, expiry and the mirror never marking expiry, mirror lag after create/sign, HashPack refusing ScheduleDelete, WalletConnect signing of AccountCreate and ScheduleSign (freeze, node account ids, transaction id payer), decoding transaction_body (SchedulableTransactionBody) safely so a proposer cannot mislead co-owners, HIP-755 signSchedule from an EOA via EVM, swap gas and payable amount inside a schedule, automatic token association for USDC, slippage/min-out going stale while owners sign, and HBAR cost on testnet (2.15 HBAR per contract-call schedule). Give file:line evidence where the existing code matters. At most 900 words.
