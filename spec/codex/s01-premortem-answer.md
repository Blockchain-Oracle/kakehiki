## 1. Vault loss and manipulation

- **Blocker — [S01.md:30](context/acceptance/S01.md:30).** A live request reserves at `maxPrice`, but a lower fill price creates a *larger* payout. A $1 request allowed at 95¢ could fill at the 5¢ floor and owe $20, far beyond the $2 position cap. Reserve at the lowest executable price, or require a minimum price and reject requests that cannot be fully reserved before taking USDC.

- **Blocker — [S01.md:32](context/acceptance/S01.md:32), [research/01-market-mechanism.md:329](context/10-build/research/01-market-mechanism.md:329).** Sell-back does not always free risk. Selling a losing-side position removes stake that was offsetting the house’s winning-side payout; the surviving exposure can rise above its cap. Recompute both outcomes and global exposure atomically before paying proceeds; reserve enough for a permitted exit even when other caps are full.

- **Blocker — [S01.md:36](context/acceptance/S01.md:36), [S01.md:42](context/acceptance/S01.md:42).** `settle` releases the round reservation before later payout batches. A vault withdrawal, new trade, or House fee can consume money still owed to winners or failed-transfer claimants. Convert exposure into a protected payout liability; release it only as each payment succeeds, and calculate withdrawable capital after all escrow, refunds, claims, and fees.

- **Blocker — [S01.md:30](context/acceptance/S01.md:30), [S01.md:34](context/acceptance/S01.md:34).** Live fills start five seconds after `T0`, while the opening strike can be replaced for 120 seconds. A trader can take odds against a provisional strike and later submit an earlier proof that changes it. Specify one enforceable rule before implementation: finalize the strike before live fills, or make the strike used for fills immutable and reconcile that choice with the canonical-price promise.

- **Serious — [PLAN.md:93](context/10-build/PLAN.md:93), [spike.md:9](context/10-build/spike.md:9).** Neither a Supra proof nor an HCS archive proves that a fill used the *first* observation after a request. A keeper can omit an unfavorable proof; `block.timestamp` also has only second precision against Supra’s millisecond timestamps. Define an on-chain enforceable sequencing rule or explicitly bound keeper discretion, and test requests on both sides of a second boundary.

- **Serious — [S01.md:34](context/acceptance/S01.md:34), [S01.md:38](context/acceptance/S01.md:38).** Finality runs from the *first submission*, while void eligibility runs from `T1`. A late valid submission can remain nonfinal at the void deadline, letting proof submission and void compete. Set an absolute submission cutoff and finality deadline per boundary, with an unambiguous precedence rule.

- **Serious — [S01.md:28](context/acceptance/S01.md:28), [research/01-market-mechanism.md:303](context/10-build/research/01-market-mechanism.md:303).** “The side the house is long” can invert the intended skew: price must rise on the side whose victory increases the house’s liability. Ties also always pay Up, yet both next-lane sides start at 52.5¢; repeated-price ties, particularly after HBAR normalization, can make Up underpriced. Define skew from outcome liabilities and measure tie frequency before fixing odds; round payouts down and liabilities up in USDC’s six-decimal units.

- **Serious — [PLAN.md:331](context/10-build/PLAN.md:331).** A settlement fee paid for *every* settled round can be farmed with minimum-size entries even when the vault earned less than the fee. Pay the House account only from realized, unencumbered round surplus, with a per-round ceiling after proof and payout costs.

## 2. Wrong payment or stranded trader funds

- **Blocker — [S01.md:36](context/acceptance/S01.md:36), [spike/SpikeBook.sol:139](packages/contracts/spike/SpikeBook.sol:139).** The vault holds USDC, but the plan says `RoundBook` calls HTS `transferToken` for payouts. That call needs authority over the vault’s tokens; a successful spike transfer from a contract holding its *own* tokens does not establish it. Make the vault execute guarded transfers itself, then prove entry, payout, refund, fee, and claim with Circle test USDC.

- **Serious — [S01.md:36](context/acceptance/S01.md:36), [flows/trade.md:39](context/product-fidelity/flows/trade.md:39).** `settle` and `payout` are separate, but the acceptance run promises winners paid in settlement. A stopped keeper can leave winners unpaid indefinitely. Give each winner a permissionless, position-specific collection path; mark a position paid or claimable exactly once before external transfer, and retain its liability on failure.

- **Serious — [S01.md:38](context/acceptance/S01.md:38), [S01.md:40](context/acceptance/S01.md:40).** “Owner can always refund after the deadline” is not guaranteed if `refund` first requires another call to `void`. A failed `claim(to)` must likewise leave the debt intact. Make owner refund trigger void when eligible, and preserve the balance on every non-success HTS code; specify whether “an address they choose” truly means any associated address, as D31 says “their own.”

- **Serious — [S01.md:44](context/acceptance/S01.md:44), [S01.md:59](context/acceptance/S01.md:59).** Revocation mid-request is promised to honor already escrowed money, but the plan does not say when a request consumes an agent’s daily cap or whether fill repulls the owner’s wallet. Reserve policy budget at request, never repull at fill, release budget on expiry, and test revoke, allowance removal, and fill in both transaction orders.

## 3. Settlement and refund liveness

- **Blocker — [S01.md:50](context/acceptance/S01.md:50), [PLAN.md:325](context/10-build/PLAN.md:325).** The acceptance list describes one worker and an HCS message containing a proof *hash*, while D21 requires a separate archiver. Supra serves latest-only proofs: after a worker or database loss, a hash cannot recover the missed proof. Run the independent archiver and retain the complete signed bytes in redundant durable storage; archive valid observations per pair, since their timestamps differ.

- **Serious — [S01.md:52](context/acceptance/S01.md:52), [PLAN.md:328](context/10-build/PLAN.md:328).** `voidOverdue(roundIds[])` needs a list, but rounds are virtual and an hourly schedule is created when the first position appears. Later rounds cannot enter fixed scheduled calldata, and an unbounded list can exceed scheduled gas. Define an on-chain bounded overdue queue and cursor, schedule its continuation, and prove a trader can void and refund their own position if every schedule fails.

- **Serious — [S01.md:34](context/acceptance/S01.md:34), [research/08-prediction-market-architecture.md:465](context/10-build/research/08-prediction-market-architecture.md:465).** A 37-minute-old Chainlink value may reject an honest boundary proof after a real move, turning an otherwise winning round into a void. Define the settlement band numerically and test prolonged Chainlink staleness and large legitimate moves; the band also cannot establish that a small, outcome-flipping Supra deviation is genuine.

- **Serious — [PLAN.md:336](context/10-build/PLAN.md:336), [spike.md:23](context/10-build/spike.md:23).** “Estimate plus margin” is insufficient for payout batches whose recipient may incur a first association charge, and Hashio prechecks gas-limit affordability. Use measured worst-case per-recipient gas, bounded batches and a single-position fallback; test a bad recipient and a low-HBAR keeper without blocking other claims.

## 4. Hedera-specific implementation traps

- **Blocker — [S01.md:44](context/acceptance/S01.md:44), [spike.md:17](context/10-build/spike.md:17).** Spike row 9 proves a native HBAR allowance from owner to agent, not an HTS USDC allowance from owner to the *contract* calling `transferFrom`. `enterFor` can fail after the agent has made a valid decision. Test the exact Circle USDC owner→spender approval and agent `ContractExecute` path; identify the approved spender in the wallet flow.

- **Serious — [spike/SpikeBook.sol:113](packages/contracts/spike/SpikeBook.sol:113), [spike/SpikeBook.sol:144](packages/contracts/spike/SpikeBook.sol:144).** The spike’s own-feed loop overwrites duplicate pairs, and its payout casts amounts through `uint64` to HTS `int64`. Production code needs deterministic duplicate-feed rejection or selection, exact pair/decimal/positive-value checks, checked `int64` conversion, and handling of failed or short system-contract returns. Supra’s returned values cannot substitute for decoded verified feeds, as row 1 measured.

- **Serious — [S01.md:11](context/acceptance/S01.md:11), [smart-contracts-and-evm.md:72](context/01-hedera-platform/smart-contracts-and-evm.md:72).** One forge script can compile four contracts yet fail at deployment because Hedera’s creation payload limit is 24 KB and limits are network configurable. Add bytecode and proof-calldata size checks to deployment preflight, alongside gas limits and a live deploy rehearsal; never publish addresses from a partial run.

## 5. Acceptance gaps and conflicts

- **Serious — [PLAN.md:220](context/10-build/PLAN.md:220), [S01.md:13](context/acceptance/S01.md:13).** PLAN requires live **and** next lanes on all six series; acceptance proves live on only three. Add all six live runs, coincident 5/15-minute boundaries, and the testnet WHBAR/USDC pool from [PLAN.md:217](context/10-build/PLAN.md:217) to the completion evidence.

- **Serious — [S01.md:61](context/acceptance/S01.md:61).** The proposed adversarial tests omit the failures above. Add focused stateful checks for solvency after every entry, exit, fee, void and partial payout; proof replacement after live fills; duplicate feeds; second-boundary timing; pending agent requests; and self-service recovery with the keeper stopped.

## 6. Mainnet economics

- **Blocker — [spike.md:10](context/10-build/spike.md:10), [research/01-market-mechanism.md:323](context/10-build/research/01-market-mechanism.md:323).** A lone $1 next-lane trade yields roughly **$0.05 expected gross edge**, while its isolated opening and closing proofs cost about **$0.12** at the measured three-pair rate, before payout, HCS, schedules, swaps, inference, and the House fee. At the $0.25 minimum the edge is about $0.012. The specified $50 seed and $1 cap therefore do not support positive books at sparse volume. Set an explicit per-round cost and margin rule and reprice or recapitalize before mainnet; verify profitability using outside-account volume, including losing runs.

- **Serious — [S01.md:23](context/acceptance/S01.md:23), [spike.md:23](context/10-build/spike.md:23).** A measured $0.006 entry fee exceeds 2% of the $0.25 minimum, so R1 already forces a minimum of at least $0.30 on those runs; first approval adds about $0.061. Record the real entry and first-use costs separately, then update the minimum and review figures from mainnet measurements before claiming the House can fund itself.