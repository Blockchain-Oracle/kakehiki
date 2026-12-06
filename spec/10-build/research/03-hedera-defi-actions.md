---
title: Hedera DeFi actions for the four agents (Smart DCA, order manager, liquidation guardian, treasury multisig) plus guardrails and test assets — what works on testnet and mainnet today
last_verified: 2026-12-04
sources:
  - https://docs.saucerswap.finance/developers/contracts.md
  - https://docs.saucerswap.finance/api-reference/orderbook/orders.md
  - https://docs.saucerswap.finance/api-reference/orderbook/authentication.md
  - https://docs.saucerswap.finance/developers/orderbook/typescript-client.md
  - https://docs.saucerswap.finance/tutorials/manage-v3-orders.md
  - https://docs.saucerswap.finance/api-reference/rest/stats/hbar-historical-prices.md
  - https://raw.githubusercontent.com/hiero-ledger/hiero-improvement-proposals/main/HIP/hip-1215.md
  - https://raw.githubusercontent.com/hiero-ledger/hiero-consensus-node/v0.79.4/hedera-node/hedera-config/src/main/java/com/hedera/node/config/data/SchedulingConfig.java
  - https://raw.githubusercontent.com/hiero-ledger/hiero-consensus-node/v0.79.4/hedera-node/hedera-config/src/main/java/com/hedera/node/config/data/ContractsConfig.java
  - https://github.com/retailbox-automation/recurring-buy
  - https://github.com/hedera-dev/scaffold-hbar (branches templates/cross-chain-dca, templates/payments-scheduler)
  - https://mainnet.hashio.io/api and https://testnet.hashio.io/api (read-only eth_call / eth_getCode)
  - https://mainnet.mirrornode.hedera.com/api/v1/ and https://testnet.mirrornode.hedera.com/api/v1/
  - https://orderbook-api.saucerswap.finance and https://testnet-orderbook-api.saucerswap.finance
  - https://api.saucerswap.finance and https://test-api.saucerswap.finance
  - https://github.com/Jagadeeshftw/saucerswap-limit-orders
  - https://hliquity.finance and https://github.com/SwisscoastAG/HLiquity (incident INC-2026-09-29, verified-mainnet-addresses.json, BorrowerOperations.sol)
  - https://docs.sodax.com/llms.txt, https://docs.sodax.com/hedera/money-market.md, https://api.sodax.com/v2/be/config/all
  - https://github.com/bgd-labs/aave-address-book (src/ts/AaveV3BaseSepolia.ts, AaveV3Sepolia.ts, AaveV3ArbitrumSepolia.ts, AaveV3Base.ts, AaveV3Arbitrum.ts)
  - https://github.com/aave-dao/aave-v3-origin (src/contracts/interfaces/IPool.sol, v3.6.0)
  - https://github.com/morpho-org/morpho-blue (src/Morpho.sol, src/libraries/ConstantsLib.sol)
  - https://github.com/SpaceUY/hedera-governed-operations (README, Wallets table)
  - https://github.com/hashgraph/hedera-metamask-snaps and https://github.com/hashgraph/hedera-wallet-connect
  - https://safe-config.safe.global/api/v1/chains/295/ and /296/
  - https://docs.hedera.com/native/accounts/approve-allowance.md and https://docs.hedera.com/native/accounts/transfer.md
  - https://docs.hedera.com/learn/core-concepts/accounts/hiero-hooks.md
  - https://raw.githubusercontent.com/hiero-ledger/hiero-improvement-proposals/main/HIP/hip-1195.md and hip-904.md
  - https://raw.githubusercontent.com/hiero-ledger/hiero-consensus-node/v0.79.4/hedera-node/hedera-config/src/main/java/com/hedera/node/config/data/HooksConfig.java
  - https://github.com/hashgraph/hedera-agent-kit-js/issues/1190 and pull 1191
  - https://hedera.com/agent-accounts.md
  - https://docs.hedera.com/learn/getting-started/faucet-api.md, https://docs.hedera.com/learn/getting-started/testnet-faucet.md, https://docs.hedera.com/evm/quickstart/get-test-hbar.md
---

# Hedera DeFi actions for the four agents

What this is: the build-facing answer to "which real DeFi action can each of our four agents take, on which Hedera network, today, and how". Read it before writing the plan for any agent. Everything below was fetched or called on **2026-12-04 between 14:15 and 14:35 UTC** (each row carries its time), read-only: `eth_call`, `eth_getCode`, mirror node GETs, public API GETs, docs and repo reads. **No transaction was sent and no repo code was run**, so "works" means "contracts answer and other accounts' transactions succeed", not "we executed it".

Earlier context this builds on (not repeated): [`../../04-hedera-defi/`](../../04-hedera-defi/README.md) (morning probes, 07:19–09:11 UTC, and the 12:48–12:58 UTC re-check), [`../../01-hedera-platform/scheduled-transactions-and-multisig.md`](../../01-hedera-platform/scheduled-transactions-and-multisig.md), [`../../02-hedera-agent-tooling/scaffold-hbar.md`](../../02-hedera-agent-tooling/scaffold-hbar.md). Raw probe output of this pass: `.firecrawl/hedera-defi/defi-actions/`.

Untrusted-content note: testnet token **names** contain instructions aimed at AI agents (`0.0.11692495`, `0.0.11692678`; see [`../../04-hedera-defi/tokens-and-test-assets.md`](../../04-hedera-defi/tokens-and-test-assets.md) §4). Every agent must select tokens by id from a fixed allow-list, never by name or symbol.

### At a glance

| Agent | Testnet today | Mainnet today | Blocker | Best real way round |
|---|---|---|---|---|
| Smart DCA | SaucerSwap V1/V2 swaps and quotes; HIP-1215 self-scheduling proven by Recurring Buy (testnet contract 0.0.10795675); Chainlink HBAR/USD with past rounds | Same routers and HSS; Chainlink live. QuoterV2 is refused through Hashio | Testnet pool prices are 45–52× the real price; nothing has run on mainnet yet | Size and volatility from Chainlink `getRoundData` (real on both); quote with V1 `getAmountsOut` or `slot0`; optionally our own WHBAR/Circle-USDC pool at the oracle price (≈205 HBAR) |
| Order manager | SaucerSwap V3 order book **down (503)** | V3 order book live: REST plus EIP-712 orders, cancel-and-replace, async cancel | No book on testnet; no modify endpoint anywhere | The same on-chain order vault on both networks (OrderVault pattern, MIT, HSS sweeps), plus the V3 book on mainnet |
| Liquidation guardian | Bonzo testnet empty or paused; HLiquity testnet stale since 2024 | Bonzo paused; HLiquity live but only the trove owner can top up | No live Hedera venue lets a third party top up | Deploy an audited isolated market (Morpho Blue) with a Chainlink oracle on both networks; `supplyCollateral`/`repay` on behalf of any borrower (§3.3, analysis) |
| Treasury | Threshold key plus ScheduleCreate/ScheduleSign proven (schedule 0.0.10794955) | Same primitives | HashPack refuses ScheduleDelete; the MetaMask Snap cannot ScheduleSign; Safe has no Hedera signature service | Native threshold account; owners sign in HashPack or Kabila over WalletConnect; admin key with a Kabila owner or the server |

---

## 1. Smart DCA on SaucerSwap

### 1.1 Contracts and tokens (both networks)

Addresses from https://docs.saucerswap.finance/developers/contracts.md; EVM form is the long-zero address of `0.0.N`. Re-probed live 2026-12-04T14:16–14:19Z.

| Item | Mainnet | Testnet | Live check today |
|---|---|---|---|
| V1 Router (Uniswap V2 interface) | 0.0.3045981 `0x00000000000000000000000000000000002e7a5d` | 0.0.19264 `0x0000000000000000000000000000000000004b40` | `getAmountsOut` answers on both (below) |
| V2 SwapRouter (Uniswap V3 interface) | 0.0.3949434 `0x00000000000000000000000000000000003c437a` | 0.0.1414040 `0x0000000000000000000000000000000000159398` | mainnet `factory()` answered through Hashio 14:18:57Z |
| V2 QuoterV2 | 0.0.3949424 `0x00000000000000000000000000000000003c4370` | 0.0.1390002 `0x00000000000000000000000000000000001535b2` | testnet answers; **mainnet `eth_call` through Hashio refused: "contract 0x…3c4370 is blacklisted"** (14:16:22Z, again 14:18:57Z); the mainnet mirror node `POST /api/v1/contracts/call` returned HTTP 429 "Too Many Requests" at 14:16:22Z and 14:18:50Z (the testnet mirror node answered the same call) |
| V2 Factory | 0.0.3946833 | 0.0.1197038 | — |
| WhbarHelper (wrap/unwrap HBAR) | 0.0.5808826 | 0.0.5286055 | — |
| WHBAR **token** (use in paths) | 0.0.1456986 `0x…163b5a` (8 dec) | 0.0.15058 `0x…3ad2` (8 dec) | — |
| USDC used by the pools | 0.0.456858 `0x…06f89a` (Circle, 6 dec) | **0.0.5449** `0x…1549` (SaucerSwap's test token, 6 dec; not Circle's) | — |
| V2 HBAR/USDC pool | 0.0.3964804, fee 1500 (0.15%), 758,167 USDC / 42.7M HBAR | 0.0.9283328, fee 3000 (0.30%), 28,351 USDC / 8,170 HBAR | `GET /v2/pools`, 14:16:33Z |
| Chainlink HBAR/USD (8 dec) | `0xAF685FB45C12b92b5054ccb9313e135525F9b5d5` | `0x59bC155EB6c6C415fE43255aF66EcF0523c92B4a` | both fresh, both serve past rounds with `getRoundData` (below) |
| Hedera Schedule Service system contract | `0x000000000000000000000000000000000000016b` | same | mainnet code present (12:53:44Z re-check) |

Quotes, 1 HBAR in (2026-12-04T14:16:17Z–14:18:51Z):

| Route | Mainnet | Testnet |
|---|---|---|
| V1 `getAmountsOut` HBAR→USDC | 0.048194 USDC | 2.500077 test USDC |
| V2 `QuoterV2.quoteExactInput` HBAR→USDC | blocked (see above) | 2.174219 (Hashio), 2.173924 (mirror node) |
| Chainlink HBAR/USD | $0.04811063 (updated 14:17:34Z) | $0.0481292 (updated 13:59:26Z) |

### 1.2 How a swap is done

| From | How | Notes / source |
|---|---|---|
| A server account, EVM style | Sign an `EthereumTransaction` with an ECDSA key and send it to the JSON-RPC relay (Hashio or another), calling the router directly. V1: `swapExactETHForTokens(amountOutMin, path, to, deadline)` payable / `swapExactTokensForTokens(...)`. V2: `SwapRouter.multicall([exactInput(params), refundETH()])` with HBAR attached; token→HBAR: `exactInput` to the router then `unwrapWHBAR(0, recipient)` in the same multicall | https://docs.saucerswap.finance/developers/v2/swap/swap-hbar-for-tokens.md and siblings, summarised in [`saucerswap.md`](../../04-hedera-defi/saucerswap.md) §4 |
| A server account, native style | `ContractExecuteTransaction` (Hiero SDK) with the same calldata, signed by an ED25519 or ECDSA account key | Hiero SDK; same router functions |
| Through Hedera Agent Kit v4 | `saucer-swap-plugin` 0.3.1 (`swap_v2_tool`): V2 single hop only and "Swaps are submitted with `amountOutMinimum: 0`" — no slippage protection; resolves tokens by symbol or name (the testnet injection target) | https://github.com/saucerswaplabs/hedera-agent-kit-saucer-swap-plugin README |
| From a contract | Contract holds or pulls the input token, approves the router once, calls `exactInput`; the recipient may be the user | `RecurringBuy.sol` in https://github.com/retailbox-automation/recurring-buy (commit 1874386) |
| Hedera rules that bite | Recipient must be associated with the output token first ("Failure to do so will result in a `TOKEN_NOT_ASSOCIATED_TO_ACCOUNT` error"); HTS input needs an allowance to the router; HBAR is 8 decimals inside the EVM but the relay's `value` is 18-decimal weibars; never call the WHBAR contract directly, use WhbarHelper or the routers | SaucerSwap swap pages; https://docs.saucerswap.finance/developers/whbar/overview.md |
| Gas price | Mirror node `GET /api/v1/network/fees`: **174 tinybar per gas** for `ContractCall` and `EthereumTransaction` on both networks (mainnet timestamp 1795489200, testnet 1796148000; read 14:18Z). Exchange rate 0.04872 USD/HBAR mainnet, 0.04869 testnet | mirror node |

Quoting on mainnet without the blocked QuoterV2: V1 `getAmountsOut` answers through Hashio; the V2 pool's `slot0()` answers (14:18:57Z) and gives the spot price; QuoterV2 needs the mirror node's `contracts/call` (rate-limited today) or a relay other than Hashio (NOT tested: other relays need provider accounts).

### 1.3 Recurring buys driven by the Hedera Schedule Service (HIP-1215)

HIP-1215 "Generalized Scheduled Contract Calls" is `status: Final` (raw HIP file, fetched 14:16:42Z); mainnet runs v0.79.4 (12:52Z re-check). Facts from the HIP:

| Function (selector) | Behaviour (HIP-1215 text) |
|---|---|
| `scheduleCall(address to, uint256 expirySecond, uint256 gasLimit, uint64 value, bytes callData) returns (int64, address)` (`0x6f5bfde8`) | Calling contract is the payer; runs at `expirySecond` |
| `scheduleCallWithPayer(...)` (`0xe6599c18`) | Another payer; "still waits until the consensus second is not before `expirySecond`" |
| `executeCallOnPayerSignature(...)` (`0x105772b2`) | "executes as soon as the payer signs" |
| `deleteSchedule(address)` (`0x72d42394`), `deleteSchedule()` on the schedule's address (`0xc61dea85`) | delete a pending schedule |
| `hasScheduleCapacity(uint256 expirySecond, uint256 gasLimit) view returns (bool)` (`0xdfb4a999`) | "returns `true` iff the given second still has capacity to schedule a contract call with the specified gas limit"; `false` for an invalid second |
| Errors | "None of these calls ever revert." Failure returns a zero address and a response code, e.g. `SCHEDULE_EXPIRY_IS_BUSY`; success returns `22` |
| Self-loop rule | "HSS requires the scheduled second to be strictly later than the current consensus second" |
| `findAvailableSecond()` | HIP's suggested probe: try `expiry`; else for i in 0..maxProbes try `expiry + 2^i + jitter` (jitter from `block.prevrandao`), revert if none |

Limits (code defaults in consensus node v0.79.4; live network overrides not readable without a paid query):

| Limit | Value | Source |
|---|---|---|
| Furthest schedulable second | `maxExpirationFutureSeconds` 5,356,800 s = 62 days | `SchedulingConfig.java` |
| Share of a second's throttle capacity that schedules may use | `schedulableCapacityFraction` "1:10" (checked per expiry second in `ScheduleCreateHandler`, which returns `SCHEDULE_EXPIRY_IS_BUSY`) | `SchedulingConfig.java`, `ScheduleCreateHandler.java` |
| Gas per transaction / per second | `maxGasPerTransaction` 15,000,000; `maxGasPerSec` 15,000,000 | `ContractsConfig.java` |
| Long-term scheduling, `scheduleCall`, `hasScheduleCapacity`, `scheduleNative`, `signSchedule`, `authorizeSchedule` | all default `true` | `SchedulingConfig.java`, `ContractsConfig.java` |
| Scheduled-transaction whitelist | includes `ContractCall`, `CryptoTransfer`, `CryptoApproveAllowance`, `ConsensusSubmitMessage`, `TokenMint`, `TokenBurn`, `CryptoCreate`, `CryptoUpdate` … (full list in [`scheduled-transactions-and-multisig.md`](../../01-hedera-platform/scheduled-transactions-and-multisig.md)) | `SchedulingConfig.java` |

Measured costs of a self-rescheduling DCA contract (Recurring Buy template README and `docs/costs.md`, testnet, 2026-09-30, at 109 tinybar/gas):

| Item | Measured |
|---|---|
| `scheduleCall` for the next tick | "took 1,410,574 gas, 87% of a tick" (`docs/pitfalls.md` #3) |
| One tick that swaps and schedules the next | 1,605,224 gas = 1.750 HBAR then; **at today's 174 tinybar/gas ≈ 2.79 HBAR ≈ $0.136** (my arithmetic from the measured gas and today's mirror-node gas price and exchange rate) |
| Last tick (schedules nothing) | 182,352 gas |
| A tick whose swap reverts (below price floor) | ~1,610,623 gas, next tick still scheduled |
| Gas limit the app uses per tick | 1,900,000; the contract keeps `RESCHEDULE_GAS = 1_600_000` back from the swap |
| HIP-719 `associate()` from a wallet | 726,488 gas (0.79 HBAR then) |
| Deploy | ~2.13–2.18M gas (2.33–2.37 HBAR then) |
| Pitfalls it measured | inside a tick `block.timestamp` was 1–2 s **before** the scheduled second (never guard `block.timestamp >= expiry`); a whole-tick revert also undoes the next schedule (wrap swap in a self-call with try/catch); HTS `transferFrom` reverts with no data when allowance is short; an automatic association inside a swap adds ~760k gas and made swaps fail with `TransferFail(21)`; the mirror node never marks an unexecuted schedule expired (`executed_timestamp: null`, `deleted: false` forever) — all from `docs/pitfalls.md` |

### 1.4 The three templates (code read on GitHub, not run)

| Template | Where | Mechanism | Networks |
|---|---|---|---|
| **Recurring Buy** (bounty winner) | https://github.com/retailbox-automation/recurring-buy, `RecurringBuy.sol` (352 lines, MIT, commit 1874386, 2026-10-03) | Owner approves the contract on `tokenIn` (HTS allowance = the plan's total cap) and associates `tokenOut`; `start()` pays a gas deposit and schedules `tick(planId)` with `scheduleCall(address(this), expiry, tickGasLimit, 0, …)`; each tick pulls `amountPerTick` with `IERC20(tokenIn).transferFrom(owner, this, amount)`, swaps with `router.exactInput(... recipient owner, amountOutMinimum: minAmountOut)` and schedules the next; `_secondWithCapacity` probes ideal, +1, +2, +4, +8, +16 s; `stop()` deletes the pending schedule and refunds. Fixed size per tick; single-hop V2 | Testnet contract 0.0.10795675 (Sourcify verified), plans run 2026-09-30 to 10-03. README: "**Mainnet.** Nothing has run on mainnet"; only the WHBAR/SAUCE fee-3000 pool was found on testnet when it was written |
| **Onchain Cron Job** (`payments-scheduler`, built-in) | `hedera-dev/scaffold-hbar` branch `templates/payments-scheduler` (f59d2ad, 2026-11-13), `ScheduledVault.sol` | Vault holds funds; owner `configure(config, interval)`; HSS calls `executeScheduled()` with `SCHEDULE_GAS_LIMIT = 3_000_000`; a pluggable `IExecutionStrategy.plan(config)` returns `Action{target,value,data}[]` that the vault executes; example strategy `MemejobDCAStrategy` | testnet/mainnet ("HSS is testnet/mainnet only") |
| **Cross-chain DCA** (built-in) | branch `templates/cross-chain-dca` (4f65412, 2026-11-13), `DcaOrchestrator.sol` | Hedera contract self-schedules `executeDca(planId)` (`hasScheduleCapacity(expiry, 4_000_000)` then `scheduleCall(..., 4_000_000, ...)`), each run sends an Axelar GMP message (1 HBAR relay fee) to `DcaExecutor` on Ethereum Sepolia which swaps with Uniswap v3 `exactInputSingle`. README: "**Demo limitation — swap proceeds are not user-owned on Sepolia.**" | "live testnets only" |

### 1.5 Prices for "sizing by price and volatility"

| Source | Mainnet | Testnet | Real-world price? |
|---|---|---|---|
| Testnet SaucerSwap pools | — | 1 HBAR = 2.17–2.50 test USDC (14:16Z) | **No** — about 45–52× the oracle price |
| Chainlink HBAR/USD `latestRoundData` / `getRoundData(roundId)` | $0.04811 (14:17:34Z); round−24 $0.04892 at 07:52:07Z | $0.04813 (13:59:26Z); round−24 $0.04970 at 06:49:25Z | **Yes on both** (testnet feed tracks the real price). Past rounds readable on-chain, so volatility can be computed from the oracle on both networks |
| SaucerSwap REST `GET /stats/hbarHistoricalPrices?from=&to=` (minutely, unix seconds) | 60 points for the last hour; last $0.04819619 | 60 points; last $0.0482008 — **the testnet API returns the real-world HBAR price**, not the testnet pool price | Yes. Note the live field is `price`, while the docs' schema says `priceUsd` (docs page fetched 14:18Z) |
| SaucerSwap REST daily/weekly token metrics, price-change map | listed in https://docs.saucerswap.finance/llms.txt | same | not probed |

---

## 2. Order manager on SaucerSwap

### 2.1 SaucerSwap V3 order book — mainnet

State now (2026-12-04T14:15:09Z): `GET https://orderbook-api.saucerswap.finance/signature/domain` → `{"name":"PartialFillLimitOrderReactor","version":"1","chainId":295,"verifyingContract":"0xa2c2713E82B47DCB3B0bae75199C81fcd185b86C"}`. `GET /books`: the same five USDC-quoted books as this morning (ids 1 HBAR, 2 SAUCE, 3 WBTC, 4 WETH, 5 USDT0), all `OPEN`, `isAMMEnabled: 1`, `minNotional "15000000"` (15 USDC), `makerFeePips 0`, taker 1200 pips (600 on USDT0), every `baseVol24h "0"`. `GET /depth/1`: best bid 0.0451, best ask 0.0652, `spreadPercent "36.4461"`.

| Step | Call | Facts (docs pages re-fetched 14:15:20Z, unchanged since the morning copies) |
|---|---|---|
| Domain | `GET /signature/domain` (public) | "The signing domain is environment-specific. Fetch it once … and cache it" |
| Auth | `POST /auth/challenge {accountId}` → sign `message` with the account key → `POST /auth/verify {accountId, signature}` → `{token}`; send `Authorization: Bearer <token>` | Accounts `0.0.X` (ED25519 or ECDSA_SECP256K1, key type read from the mirror node) or `0x…` (ECDSA). JWTs are short-lived; re-auth on `401`. No API key |
| Onboarding (one-time, on-chain) | Associate base and quote tokens; approve each token to **Permit2**; inside Permit2 approve the reactor with an expiry. HBAR uses an HBAR allowance (HIP-906) instead of an ERC-20 approve | Docs: "approve the required token allowance and sign an order message"; "Existing token associations and Permit2 approvals carry over" (protocol/saucerswap-v3 pages). The three-step split is from a third-party template's code (`OrderForge/scaffold-hbar-limit-orders`, `packages/nextjs/lib/hedera/onboarding.ts`, MIT). **Permit2 address on mainnet: `0x8d53a86b10b503f284a0ea9e8316bc6081432a96` (0.0.10527448)**, read live from the reactor's `permit2()` at 14:15:56Z. The canonical Permit2 address `0x000000000022D473…8BA3` has **no code on mainnet** and 9,152 bytes on testnet (14:15:46Z). `GET /onboarding/:orderbookId/status` (JWT) tells whether the account can trade a market |
| Place | `POST /orders/build` with `{orderbookId, type: LIMIT, deadline, inputToken, inputAmount, outputToken, outputAmount, recipient?, makerOnly?, takerOnce?, isAMMEnabled?}` → server assigns nonce and returns the order struct → sign **the returned struct** (EIP-712) and prefix one mode byte (`0x00` EIP-712; `0x01` Hedera personal sign with a HIP-632 `SignatureMap`) → `POST /orders/save {items:[{order, signature, orderbookId, type}]}` | ECDSA bots: `wallet._signTypedData(domain, types, order)` + `0x00`. ED25519 bots: hash with `_TypedDataEncoder.hash`, sign the hash bytes with the Hiero SDK key, prefix `0x00`. "Preserve all integer fields as strings". Up to 250 orders per call; max 5,000 open orders per wallet; deadline 30 s to 90 days |
| Move | **No modify endpoint.** "To change the price or size, cancel the existing order and place a new one. Size the replacement from the amount still needed, not the original amount: part of the first order may already have filled." | https://docs.saucerswap.finance/tutorials/manage-v3-orders.md |
| Cancel | `POST /cancel` (≤500 ids) or `POST /cancel/all` (nonce floor, "Emergency cancel"); **asynchronous `202`** — confirm `ORDER_CANCELED` on `wss://…/ws/user-events?token=<jwt>&books=` or `GET /orders/:orderId/history`. On-chain cancel on the reactor is also possible | "Cancellation is asynchronous and can arrive too late to stop a fill already in progress" |
| OCO | `ocoLinks: [{a, b}]` in `/orders/save`, same book and wallet, LIMIT only | orders page |
| Reference client | `OrderbookApiClient` is "not a published package"; dependencies `ethers@5 ws @hiero-ledger/sdk` | https://docs.saucerswap.finance/developers/orderbook/typescript-client.md |
| Terms | "`POST /orders/save` bypasses the in-app acceptance gate"; programmatic use is under separate API terms | overview page |
| Wallet note | OrderForge's README: "Orders are EIP-712 signatures and the onboarding steps are EVM calls, so the account must be ECDSA. HashPack creates ED25519 accounts by default" | third-party; the official docs allow ED25519 for bot signing |

Top-level calls to the mainnet reactor on the mirror node are still the 2026-07-03 `claimFees` batch (probe 14:15:56Z); fills arrive through other contracts.

### 2.2 Testnet: is the order book back?

**No.** `https://testnet-orderbook-api.saucerswap.finance` returned HTTP 503 on `/`, `/health`, `/books`, `/api/books` and `/signature/domain` at 2026-12-04T14:15:06Z and 14:21:35Z (DNS resolves to Cloudflare). Third observation today (07:22Z, 12:51Z, 14:15Z). The docs' example testnet reactor `0xA09dB478fF54e5CB6925E19847d5c2d11Ef97cF0` is `0.0.9096375`; its latest top-level calls are dated 2026-06-22. A third-party template (`OrderForge/scaffold-hbar-limit-orders`, pushed 2026-10-04) shows testnet fills in early October 2026, so the testnet service did run then.

### 2.3 Real alternatives that run on testnet (and mainnet)

| Option | What it is | Testnet | Mainnet | Move / cancel |
|---|---|---|---|---|
| **On-chain limit-order vault, self-scheduled (Scaffold HBAR bounty winner)** | https://github.com/Jagadeeshftw/saucerswap-limit-orders (`41078fe`, MIT). `OrderVault`: an order is an HTS NFT; funds are escrowed in the vault; one self-rescheduling `sweep(marketId, epoch)` per market via `scheduleCall`; fills swap on SaucerSwap V2. Order types: limit, stop, trailing stop. `placeOrder(PlaceParams{marketId, side, orderType, amountIn, typeParam, slippageBps, expiry})` payable; `cancel(orderId)` by the NFT holder; `topUp(orderId)`; `executeOrder(orderId)` and `restartSweep(marketId)` callable by anyone. Guard: both Chainlink feeds fresh (`maxOracleAge`) and pool TWAP within `maxDeviationBps` (a `uint16`, so at most 655%) | Deployed: vault `0xc265045C65d0114109072d60b3A60231427a06a9` (0.0.10809822), NFT 0.0.10809825, lens 0.0.10809847; last top-level call 2026-10-19T08:37:44Z (probe 14:20:19Z). README: DAI/USDC orders filled by the Schedule Service; **HBAR/USDC never fills on testnet** because the pool is far from Chainlink | Not deployed ("testnet only" per Hedera's blog). MIT, so deployable by us; README's mainnet-fork test says the mainnet HBAR/USDC guard opens ("~7 bps from Chainlink") | **No modify function**: cancel + place again (same shape as the V3 book) |
| V2 single-sided range position | Concentrated liquidity on one side of the price, which "emulate[s] a fee-earning limit order" | NonfungiblePositionManager 0.0.1308184 live | 0.0.4053945 live | `decreaseLiquidity` + `collect`, then mint a new range; reverts back if the price returns unless withdrawn |
| Agent-held price watch + market swap | The agent watches price (Chainlink, SaucerSwap REST) and swaps through the router when its condition is met | works (testnet pool prices) | works | entirely in the agent; not an order on-chain |

**Pool creation is now cheap enough to fix the testnet price gap.** The template README (written 2026-09-29) says creating a pool cost "about 12,975,835 testnet HBAR". Live reads today (14:20:31Z): V2 Factory `poolCreateFee()` = 100,000,000,000 tinycents = **$10 (≈205 HBAR)** on both networks; `mintFee()` = 500,000,000 tinycents = $0.05; V1 `pairCreateFee()` = $50 mainnet, $2 testnet. Someone paid 195 HBAR to `createPool` on the testnet factory on 2026-11-23 (mirror node, 14:20:45Z). Testnet pool inventory (factory `getPool`, 14:21:00Z): WHBAR/USDC-0.0.5449 exists only at fee 3000; **no WHBAR/Circle-USDC (0.0.429274) pool at any fee tier** (500, 1500, 3000, 10000). Creation path: `NonfungiblePositionManager.createAndInitializePoolIfNecessary(token0, token1, fee, sqrtPriceX96)` payable with the fee (`saucerswaplabs-v2-periphery/contracts/base/PoolInitializer.sol`).

---

## 3. Liquidation guardian

The brief: "Watches leveraged positions and tops up collateral before liquidation hits." That needs three things: a position that can be liquidated, a live price, and a top-up or repay call the agent is allowed to make **for someone else's position**.

### 3.1 Every leveraged position type on Hedera, checked live

| Venue | Type | Mainnet now | Testnet now | Can our agent top up a position it does not own? |
|---|---|---|---|---|
| **Bonzo Lend** (Aave v2 fork) | lending | **Paused.** `paused()` = true on pool `0x236897c518996163E7b313aD21D1C9fCC7BA1afc` (`eth_call` `0x5c975abb`, Hashio, 14:32:09Z); the three latest `deposit` calls (2026-11-14 ×2, 2026-12-01) reverted with `Error("64")` = "Pool is paused" (mirror node, 14:32Z). DefiLlama shows $0 deposits (12:58Z re-check, [`live-recheck-afternoon.md`](../../04-hedera-defi/live-recheck-afternoon.md)) | Docs pool `0xf67DBe9bD1B331cA379c44b5562EAa1CE831EbC2` (0.0.4999355) is not paused (14:32:09Z), but it has zero WHBAR/USDC liquidity and its oracle reverts `UnsupportedAsset` (07:41Z, [`testnet-reality-check.md`](../../04-hedera-defi/testnet-reality-check.md) §3). Pools `0x7b9b9B6a0d930b57860bB211E2c4300504dB0CCa` and `0x7710a96b01e02eD00768C3b39BfA7B4f1c128c62`: `paused()` true (14:32:09Z) | The code would allow it (`deposit`/`repay` take `onBehalfOf`), but nothing can be deposited on either network |
| **HLiquity** (Liquity v1 fork: lock HBAR, borrow HCHF) | CDP ("trove") | **Live and in use.** BorrowerOperations 0.0.6070094, TroveManager 0.0.6070118 (community manifest `verified-mainnet-addresses.json`). Live reads 14:23:27–14:23:50Z: 9 trove owners; MCR 110%, CCR 150%; system collateral ratio 218.5%; PriceFeed `lastGoodPrice` 0.04371029 (8 decimals; it matches HBAR priced in CHF, my inference). Latest user calls: `repayHCHF` 2026-12-03, `adjustTrove` 2026-11-22, `addColl` 2026-11-21 (mirror node, 14:22:49Z). `MIN_NET_DEBT` = 1,780 HCHF and gas compensation 20 HCHF (14:33:19Z). Site notice (fetched 14:22:19Z): "No entity operates the HLiquity protocol". It also warns "A bot is draining HCHF token allowances within seconds of approval" (10 victims, 5,907.60 HCHF) | Deployment `hederaTestnet.json` (BorrowerOperations `0x3610A6f522796A69dC60A856bb020eFC84297F64`) has code and 5 trove owners. Its last call was 2024-04-15, and its PriceFeed `lastGoodPrice` is 0.09071846, a 2024 value. The other testnet config (`hedera_testnet.json`) points at addresses with no code (14:23:05Z) | **No.** `addColl` and `repayHCHF` both run `_adjustTrove(msg.sender, …)` (`BorrowerOperations.sol` lines 215–237), so they only touch the caller's own trove. Only the trove owner can top up: an account the agent holds, or a contract we write that owns the trove. Adding collateral sends HBAR as `value`, needs no allowance and so leaves nothing for the drain bot. Repaying needs an HCHF allowance to the wrapper 0.0.6070122, which is what the bot sweeps unless the approval and the repay land in one transaction |
| **SODAX money market** | cross-chain lending; the hub is on Sonic | Hedera is a spoke. The config API (14:24:21Z) lists 26 money-market tokens on Hedera (bnUSD, SODA, USDC 0.0.456858, ETH, BTC, …). The docs say "native HBAR is not among them today" and positions are held by "the user's hub wallet" | "SODAX is mainnet-only (no testnet chains or RPC endpoints exist)" (llms.txt, 14:24:05Z) | NOT FOUND (searched: SODAX Hedera money-market page, Hedera FAQ, llms.txt index) |
| **Custos** perps template (third-party bounty entry) | perps on HBAR-USD with USDC margin | not deployed | PerpMarket 0.0.10833087; last call 2026-10-26 (mirror node, 14:32:45Z) | **No.** `addCollateral(amount)` "Adds USDC collateral to the caller's open position" (`PerpMarket.sol` lines 186–193). Anyone may call `liquidate(trader)` |
| **Collateral-mobility** template (Hedera finance templates) | T-bill repo, liquidated at a price trigger or at the end of the term | not deployed | deployed fresh on each run, with a mock bill and mock cash (README) | It demonstrates a liquidation, not a third-party top-up |
| Kea Credit | DefiLlama category "RWA", $2.98M on Hedera (14:32:23Z) | credit pools, not user leverage | — | not applicable |

**Fact summary:** today no live protocol on either Hedera network lets a third-party agent top up a user's leveraged position. HLiquity on mainnet is the only live leveraged position on Hedera, and only the trove's owner can top it up.

### 3.2 Real alternatives

**A. Aave v3 on another EVM chain.** It works today on both testnets and mainnets. aave-address-book has no Hedera file (checked 14:34:42Z).

| | Testnet | Mainnet |
|---|---|---|
| Chain and Pool | Base Sepolia (84532), Pool `0x8bAB6d1b75f19e9eD9fCe8b9BD338844fF79aE27`, 6 reserves (USDC `0xba50Cd2A20f6DA35D788639E581bca8d0B5d4D5f`, USDT, WBTC, WETH, cbETH, LINK). Arbitrum Sepolia Pool `0xBfC91D59fdAA134A4ED45f7B584cAf96D7792Eff` (2 reserves). Ethereum Sepolia Pool `0x6Ae43d3271ff6888e7Fc43Fd7321a503ff738951` (9 reserves) | Base Pool `0xA238Dd80C259a72e81d7e4664a9801593F98d1c5` (15 reserves); Arbitrum Pool `0x794a61358D6845594F94dc1DB02A252b5b4814aD` (20) |
| Test tokens | On Base Sepolia, faucet contract `0xd9145b5f45ad4519c7accd6e0a4a82e83bb8a6dc` owns the five test ERC-20s and `isPermissioned()` = false (14:25:34Z), so anyone can mint. The Ethereum Sepolia faucet `0xC959483DBa39aa9E78757139af0e9a2EDEb3f42D` is also not permissioned | real assets |
| Third-party top-up | `supply(asset, amount, onBehalfOf, referralCode)`: onBehalfOf can be "a different address if the beneficiary of aTokens is a different wallet". `repay(asset, amount, 2, onBehalfOf)`: onBehalfOf can be "the address of any other borrower whose debt should be removed" (`IPool.sol` natspec, aave-v3-origin 3.6.0). Approved "position managers" (v3.4 and later) are needed only for `setUserUseReserveAsCollateralOnBehalfOf` and `setUserEModeOnBehalfOf` | same code |
| Proof | addresses from `bgd-labs/aave-address-book` (read 14:24Z); code present and reserve counts from `eth_getCode` and `getReservesList` on public RPCs (14:24:59Z) | same |

Cost: the guardian's top-up stops being a Hedera action. Hedera keeps only the agent's identity, its audit log (HCS) and payments.

**B. Our own lending market on Hedera, on both networks.** Deploy an existing audited, immutable isolated-market contract rather than write a lending protocol: Morpho Blue (`morpho-org/morpho-blue`, GPL-2.0, `pragma solidity 0.8.19`, `Morpho.sol` 557 lines, repo pushed 2026-12-04T10:34Z).

- **Third-party top-up works.** `supplyCollateral(marketParams, assets, onBehalf, data)` and `repay(…, onBehalf, …)` have no authorisation check (only `onBehalf != address(0)`). `withdraw`, `borrow` and `withdrawCollateral` require `_isSenderAuthorized(onBehalf)`. So the guardian can top up or repay any borrower from its own reserve without that borrower's key. A borrower can also call `setAuthorization(agent, true)` so the agent may deleverage: withdraw collateral, swap it, repay.
- **Liquidation is permissionless.** `liquidate()` is open to anyone. `MAX_LIQUIDATION_INCENTIVE_FACTOR` is 1.15 and `LIQUIDATION_CURSOR` is 0.3 (`ConstantsLib.sol`).
- **A market is five fields:** loan token, collateral token, oracle, interest-rate model and LLTV. The oracle returns the collateral price in loan-token units scaled by `ORACLE_PRICE_SCALE` 1e36, so it is a short adapter over Chainlink HBAR/USD, which is live on both networks (§1.5). As the deployer, we enable the IRM and LLTV values.
- **Hedera specifics:**
  - Tokens: loan token Circle USDC (testnet 0.0.429274 from Circle's faucet; mainnet 0.0.456858); collateral WHBAR (0.0.15058 testnet / 0.0.1456986 mainnet) or HBARX.
  - Both are HTS tokens, used through their ERC-20 facade: `transferFrom` against an HTS allowance.
  - Association: the market contract must be associated with both tokens. `Morpho.sol` has no `associate()` call, so set `maxAutomaticTokenAssociations` on the `ContractCreate`.
- **Not tested on Hedera:** the compile target, gas use, and how the HTS facade behaves inside its transfer library. A deployment of Morpho Blue on Hedera by anyone: NOT FOUND (searched: morpho-blue repo, web).

**C. HLiquity on mainnet, with the trove owned by our guardian contract.** A real protocol with real liquidators, but mainnet only.

- **How it works.** A "guarded trove" contract opens the trove, so the contract is `msg.sender`. It keeps an HBAR reserve and lets the agent call a `topUp()` that runs `addColl{value: …}`. No allowance is involved.
- **Cost.** At least 1,800 HCHF of debt per trove (`MIN_NET_DEBT` plus gas compensation), with collateral above the 110% MCR. That is real money, and there is no usable testnet.
- **Repay risk.** Repaying exposes an HCHF allowance unless the contract approves and repays in the same call.
- **Watch-only option.** Watching other people's troves (9 owners on mainnet) works read-only as an alert-only feature.

### 3.3 Analysis (mine, not a decision)

| Criterion | A. Aave v3 off Hedera | B. Own market on Hedera | C. HLiquity mainnet |
|---|---|---|---|
| The guardian's action counts as a Hedera DeFi action | No | Yes, on both networks | Yes, on mainnet only |
| Same flow on testnet and mainnet | Yes | Yes | No testnet |
| Agent can top up without the borrower's key | Yes | Yes | Only through our trove-owning contract |
| Outside liquidators exist | Yes | Anyone may liquidate, but nobody else watches a new market | Yes |
| What a judge sees | A Hedera agent saving a position on Base, which reads as "not Hedera" | A Hedera agent defending a real loan against real Chainlink price moves, on a market the team deployed | A real Hedera protocol, but one costly trove and an exploit notice on its site |
| Build cost | Low (no contracts of ours) | Medium (deployment, oracle adapter, IRM, seed liquidity, borrow screen) | Medium (guard contract) plus real money |
| Main risk | Loses Hedera fit | Can look staged | Drain bot; an immutable protocol nobody operates; batch-exit path ends around March 2027 |

**My pick: B, with C as an optional mainnet extra.**

- **Why B.** It is the only option that keeps the guardian's action on Hedera, runs the same flow on testnet and mainnet, and lets the agent act on a user's position without holding that user's key.
- **Why not A.** It moves the core action off Hedera, against the stated direction that "Hedera stays at the core" (AGENTS.md).
- **Making B look less staged:**
  - Deploy the contract unmodified.
  - Price it from the real Chainlink feed.
  - Use a realistic LLTV.
  - Publish each decision to HCS: oracle price, volatility from `getRoundData`, health factor, top-up size.

The choice is the owner's.

---

## 4. Treasury agent (multisig: propose, approve, execute)

### 4.1 The native flow: threshold key plus scheduled transaction

Rules from [`scheduled-transactions-and-multisig.md`](../../01-hedera-platform/scheduled-transactions-and-multisig.md) (docs and consensus node v0.79.4 code). Fees are from https://docs.hedera.com/networks/fees.

| Step | Who signs | Transaction | Facts |
|---|---|---|---|
| Set up | the owners | `AccountCreateTransaction` whose key is a threshold key (`new KeyList(publicKeyList, m)` / `KeyList.withThreshold(m)`) | The quorum lives in the account's key, so anyone can check it on HashScan. No contract |
| Propose | the agent (pays the fee) | `ScheduleCreateTransaction` with `setScheduledTransaction(inner)`, `setPayerAccountId(treasury)`, `setExpirationTime(…)` (max "62 days (5356800 seconds)"), `setScheduleMemo(…)`, optional `setAdminKey(…)`, `setWaitForExpiry(false)` | $0.01, plus $0.09 when the inner transaction is a contract call. **The default expiry is 30 minutes** (HIP-423), so set a longer one |
| Approve | each owner | `ScheduleSignTransaction().setScheduleId(id)` | $0.001 |
| Execute | the network | automatic once the threshold is met, or at expiry when `waitForExpiry` is true | "Threshold met: the network executes it. No execute button, no multisig contract." (Governed Operations README) |
| Cancel | admin key holder | `ScheduleDeleteTransaction`, $0.001 | Only possible if an admin key was set at creation |
| Read | the app | mirror node `GET /api/v1/schedules/{id}`: `signatures`, `executed_timestamp`, `expiration_time`, `wait_for_expiry`, `memo`, `transaction_body` (base64) | The mirror node never marks an unexecuted schedule as expired (`executed_timestamp: null`, `deleted: false`; Recurring Buy `docs/pitfalls.md`), so work expiry out from `expiration_time` |

**What can be proposed.** The schedulable whitelist (code default, v0.79.4) includes `CryptoTransfer`, `ContractCall`, `CryptoApproveAllowance`, `ConsensusSubmitMessage`, `TokenMint`, `TokenBurn`, `CryptoCreate` and `CryptoUpdate`. It does **not** include `EthereumTransaction` or `TokenAssociate`. So:
- A treasury swap is proposed as a native `ContractExecuteTransaction` to the SaucerSwap router.
- A token association is proposed as a `ContractCall` to the token's HIP-719 `associate()`.
- Live overrides of the whitelist were not readable (see NOT FOUND).

**Proof it works.** Testnet schedule **0.0.10794955** has the memo "Sell treasury HBAR for USDC". It was created by the agent 0.0.10794621, with payer 0.0.10794626 (a 2-of-4 threshold account where one seat is the co-signing agent). It carries 2 signatures, `wait_for_expiry` is false, and it executed at 2026-09-30T16:36:41Z (mirror node, 14:29:04Z). It bought test USDC 0.0.5449 ([`multisig-and-treasury-tools.md`](../../04-hedera-defi/multisig-and-treasury-tools.md) §3). Template: `SpaceUY/hedera-governed-operations` (read, not run).

**When the treasury is a contract.** A contract can raise the same kind of proposal through HIP-1215: `scheduleCallWithPayer` waits for `expirySecond`; `executeCallOnPayerSignature` "executes as soon as the payer signs" (§1.3). A treasury held in an account key does not need this.

### 4.2 Wallets that can approve

| Wallet | Connection | ScheduleCreate | ScheduleSign | ScheduleDelete | Source |
|---|---|---|---|---|---|
| HashPack | WalletConnect, through `@hashgraph/hedera-wallet-connect` 2.1.3 (npm, modified 2026-04-14; Apache-2.0). Methods include `hedera_signAndExecuteTransaction` and `hedera_signTransaction` (README, 14:34:42Z) | signs | signs | **refuses** ("Unsupported Transaction Type", Reject only) | Governed Operations README, "Wallets" table |
| Kabila | WalletConnect, same library | signs | signs | signs | same |
| MetaMask with the Hedera Wallet Snap | Snap RPC | no facade | **No general ScheduleSign.** The only schedule signing is inside the atomic-swap flow, `AtomicSwapFacade.completeSwap(scheduleId)`, whose dialog says all parties must approve "within 30 minutes from now" | no facade | `hashgraph/hedera-metamask-snaps` source tree, `packages/hedera-wallet-snap/packages/snap/src/facades/` (read 14:28Z; repo pushed 2026-07-15) |
| MetaMask without the Snap | EVM JSON-RPC only | cannot sign Hedera-native schedule transactions | — | — | follows from the transaction types |

HashPack creates ED25519 accounts by default (OrderForge README); that does not matter for native threshold keys. HashPack cannot sign a delete, so the admin key belongs to a Kabila owner or to the app's server key.

### 4.3 Safe as the alternative

- **Contracts.** Safe 1.3.0 canonical contracts have code on both networks (proxy factory `0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2`, GnosisSafeL2 `0x3E5c63644E683549055b9Be8653de26E0B4CD36E`). Safe 1.4.1 has no code on mainnet ([`multisig-and-treasury-tools.md`](../../04-hedera-defi/multisig-and-treasury-tools.md) §2).
- **Hosted interface.** `https://multisig.hedera.foundation` (operated by Palmera) serves HTML that references `https://safe-whitelabel.vercel.app` (14:28:56Z).
- **No official signature queue.** Safe's config service answers `GET https://safe-config.safe.global/api/v1/chains/295/` and `/296/` with **404** "No Chain matches the given query." (14:28:56Z). The app would have to collect and store the owners' EIP-712 signatures itself.
- **Owners and execution.** Owners must hold ECDSA EVM keys, and execution is an EVM transaction through a relay. A Safe holding HTS tokens must be associated with them.

### 4.4 Cleanest flow (analysis)

The agent proposes, people approve in our app, and the network executes. Every step is a real ledger transaction, identical on testnet and mainnet (only the account and token ids change):

1. **Treasury.** A native account with a threshold key, e.g. 2-of-3 human owners. Either the agent holds no seat (a pure proposer that pays `ScheduleCreate` fees), or it holds one seat for an "agent plus one human" model. The key structure on HashScan shows which.
2. **Propose.** The agent builds the inner transaction, e.g. `ContractExecuteTransaction` on the SaucerSwap V2 router with `amountOutMinimum` derived from Chainlink. It wraps that in `ScheduleCreate` with:
   - a plain-language memo;
   - an expiry of days, not the 30-minute default;
   - an admin key held by an owner who uses Kabila, or by the app's server, for cancel.
   It then writes its reasoning to an HCS topic.
3. **Approve.** The app lists pending schedules from the mirror node (filtered by creator) and decodes `transaction_body` into a sentence. Owners press Approve, which signs `ScheduleSign` in HashPack or Kabila over WalletConnect.
4. **Execute.** The network runs it at threshold. The app shows `executed_timestamp`, the inner transaction's result and the HashScan link.

Native beats Safe here: no contract to deploy, no signature service to run, it works with HashPack's default ED25519 accounts, and every approval is on the ledger.

---

## 5. Guardrails: spending limits and human approval

The brief's extra credit: "Guardrails like spending limits or human approval for large moves".

### 5.1 What exists, layer by layer

| Layer | Mechanism | Status today | What it enforces | Limits |
|---|---|---|---|---|
| **Network: allowances** (HIP-336; HBAR inside the EVM via HIP-906) | The owner signs `AccountAllowanceApproveTransaction` naming a spender (the agent's account or our contract). The spender spends with `TransferTransaction.addApprovedHbarTransfer` / `addApprovedTokenTransfer` (Hiero SDK 2.91.0 types), or with ERC-20 `transferFrom` on the token facade (as `RecurringBuy.sol` does) | Live on both networks | A hard ceiling on total spend per asset. Lowering it: "submit the `AccountAllowanceApproveTransaction` for 5 HBAR"; deleting it revokes. The spender "pays for the transaction fees" and must be the fee payer, or the transfer fails with `SPENDER_DOES_NOT_HAVE_ALLOWANCE` (docs, fetched 14:27Z) | A running total, not per-day or per-recipient. "Each owner account is limited to granting 100 allowances"; at most 20 approvals per transaction; allowances raise the owner's auto-renewal fee |
| **Network: threshold key + schedule** | §4 | Live on both | Human approval before any move from the treasury | Takes human time; the whitelist excludes `EthereumTransaction` |
| **Network: Hiero hooks** (HIP-1195, account allowance hook) | A Solidity hook attached to an account; it runs at system address `0x16d` with the account's privileges, "triggered only when referenced/specified in a `TransferTransaction`" (docs page, 14:26Z) | HIP status **"Approved"**, not Final (HIP file, 14:26Z). Consensus node v0.79.4 code default `hooks.hooksEnabled = false` (`HooksConfig.java`). The mirror node exposes `/api/v1/accounts/{id}/hooks` on both networks. `HOOKSTORE` transactions were found on testnet (5, dated 2026-04-06), none on mainnet back to 2025-08-11 (scan 14:27Z). SDK 2.91.0 ships `EvmHook`, `FungibleHookCall`, `addHbarTransferWithHook` | Could enforce per-transaction, daily and recipient rules on-chain for HBAR and token transfers | Runs only when the transfer names the hook; does not cover EVM swaps; whether it is enabled live on either network is unknown, so nothing should depend on it |
| **Contract** (our DCA, order and guardian contracts) | Checks inside our code | We write them | Per-tick and per-order maximum; total cap; `minAmountOut` from Chainlink; oracle freshness; pool-versus-oracle deviation (as in OrderVault's guard, §2.3); proceeds go only to the owner; a pause | Only as good as our code |
| **Agent process: Hedera Agent Kit policies** | `@hashgraph/hedera-agent-kit` 4.2.0 (npm, 2026-10-28) ships `MaxRecipientsPolicy` and `RejectToolPolicy` (`packages/core/src/policies`, 14:28Z). Issue **#1190** "SpendLimitPolicy: per-asset spend caps and recipient allowlists" has been OPEN since 2026-12-03; **PR #1191** implementing it is OPEN | Recipient cap and tool block shipped; spend caps not merged | A refusal with reasons before the transaction is built. #1190's example: "I can't: that would take today's HBAR spend to 340 against a cap of 250, and 0.0.12345 is not on my list of approved recipients." | Runs in our process, not on the network; useless if the key leaks |
| **Product: Hedera Agent Accounts** | hedera.com/agent-accounts (published 2026-08-05, modified 2026-10-16; fetched 14:26:37Z): "Define spending policies, approved recipient accounts, and daily & per-transaction spending limits"; the only call to action is an "Early Access Form" | No docs, SDK or network feature found | — | Not usable today |

### 5.2 Recommended guardrail set (analysis)

Network-enforced checks come first, then contract checks, then agent-side policy. Each one is visible in the app and on HashScan.

1. **Budget = allowance.** The user grants our DCA, order or guardian contract (or the agent account) an HTS/HBAR allowance equal to the budget. The network refuses anything above it, the user can see it on HashScan and can revoke it in one transaction. Show "budget left" read from the mirror node.
2. **Large moves = schedule.** Moves above a USD threshold (set by the owner, priced from Chainlink) never execute directly. The agent creates a `ScheduleCreate` on the threshold-key treasury and a person approves it in HashPack or Kabila (§4.4). This is the "human approval for large moves" the brief names.
3. **Contract checks.** Enforce a per-action maximum, `minAmountOut` derived from the oracle, oracle freshness and pool-versus-oracle deviation, recipient fixed to the owner, and `pause` / `stop()`.
4. **Agent policy.** Use the shipped `RejectToolPolicy` and `MaxRecipientsPolicy`, plus our own per-asset rolling-window spend cap with a recipient allow-list (the same design as #1190; write ours unless PR #1191 is merged and released by then). Refusals are shown to the user with the reason.
5. **Token allow-list by id.** Never resolve a token by name or symbol: the testnet injection tokens 0.0.11692495 and 0.0.11692678 exist (see intro).
6. **Kill switch.** Revoke the allowance, `stop()` the contract, and `ScheduleDelete` pending proposals with the admin key.
7. **Audit trail.** Every decision, refusal and approval goes to an HCS topic (see [`04-agent-identity-audit-accounts.md`](04-agent-identity-audit-accounts.md)).

Hooks (HIP-1195) would be the strongest per-day cap, but whether they are live is unknown. Treat them as an optional extra on testnet, only if a live `HookStore` succeeds there.

---

## 6. Test assets

### 6.1 Testnet HBAR

Docs re-fetched 14:29:16Z.

| Source | Amount and limits | Needs | Usable by our server? |
|---|---|---|---|
| Web faucet https://portal.hedera.com/faucet | "RECEIVE 100 TESTNET HBAR"; "The faucet auto-creates a Hedera account when you enter an EVM wallet address for the first time"; one funding per destination account per 24 h (shared with the API) | A browser. The API page sells itself as "no browser, no reCAPTCHA", which implies the web faucet has one | No (it is a person's click; a CAPTCHA must never be automated) |
| Faucet API `POST https://portal.hedera.com/api/disbursement/cli` | `amount` 1–100. Three limits: "Up to 100 HBAR per call", "Up to 100 HBAR per 24 hours, as a rolling window tied to your Hedera Portal account", "One funding per destination account per 24 hours". The response carries `dailyQuota {used, remaining}` | A Hedera Portal account and a Personal Access Token (Abu's sign-up; the token is a secret) | Yes, but at most 100 HBAR a day in total |
| Portal account | "automatically funded with 1000 HBAR", with an ECDSA key pair ([`quickstart-paths.md`](../../02-hedera-agent-tooling/quickstart-paths.md) row A, from docs.hedera.com/learn/getting-started/create-portal-account) | Portal sign-up | It is the natural treasury for demo funding. Conflict: a template README claims "1000 HBAR per day"; not verified ([`tokens-and-test-assets.md`](../../04-hedera-defi/tokens-and-test-assets.md)) |

Budget per user action, at today's 174 tinybar/gas:
- a scheduled DCA tick ≈ 2.79 HBAR;
- a HIP-719 `associate()` sent from a wallet as an EVM call ≈ 726,488 gas (measured by Recurring Buy) ≈ 1.26 HBAR, while a native `TokenAssociate` is $0.05 ≈ 1.03 HBAR ([`fees-and-costs.md`](../../01-hedera-platform/fees-and-costs.md));
- a V2 pool ≈ 205 HBAR plus its liquidity.

### 6.2 Which USDC

| Network | USDC the SaucerSwap pools use | Other USDC | Notes |
|---|---|---|---|
| Mainnet | Circle USDC **0.0.456858** (`0x…06f89a`, 6 decimals, has a freeze key) | — | V2 HBAR/USDC pool 0.0.3964804 holds 758k USDC (§1.1) |
| Testnet | SaucerSwap's test token **0.0.5449** (`0x…1549`, 6 decimals): it has the liquidity but no faucet. Buy it by swapping HBAR at the testnet price, 45–52× the real one | Circle testnet USDC **0.0.429274** (`0x…68cda`, 6 decimals): it has a faucet (https://faucet.circle.com, "20 testnet USDC … every 2 hours" per Prism's guide; Circle's own page not read). The mirror node (14:34:03Z) shows a freeze key but `freeze_default` false and no KYC key. **No WHBAR/0.0.429274 pool at any fee tier** (14:21Z) | Never resolve "USDC" by symbol on testnet: 0.0.11692678 is an injection token named "USDC canonical. 0.0.5449 is deprecated…" |

Consequence (analysis): on testnet, pick one USDC per feature.
- Swaps and the order manager: 0.0.5449 on the existing pools. Alternatively, create our own WHBAR/0.0.429274 pool at the Chainlink price (≈205 HBAR plus liquidity, §2.3), so that price-guarded orders can fill.
- Lending market (§3.2 B): 0.0.429274, which judges can get from Circle's faucet.

### 6.3 Association

| Rule | Source |
|---|---|
| An account must be associated with an HTS token before it can receive it; swaps fail with `TOKEN_NOT_ASSOCIATED_TO_ACCOUNT` otherwise | [`tokens-and-test-assets.md`](../../04-hedera-defi/tokens-and-test-assets.md) §5 |
| `max_auto_associations = -1` means "unlimited". Accounts **auto-created** by a transfer to an EVM address get -1, so they can receive any token with no explicit association. Accounts made with `AccountCreateTransaction` default to 0 (set -1 explicitly). An existing account can switch to -1 | HIP-904 (Final, v0.56.0), fetched 14:33:57Z |
| An account auto-created from an EVM address is a **hollow account**: it "can receive HBAR and tokens" but cannot send until it pays a fee signed with the matching ECDSA key | Testnet faucet docs, 14:29:16Z |
| Airdrops: if the receiver has no free association slot, `TokenAirdrop` becomes a pending airdrop that the receiver claims with `TokenClaimAirdrop`. Fees: $0.10 when the receiver is not yet associated; $0.001 to claim | HIP-904; [`fees-and-costs.md`](../../01-hedera-platform/fees-and-costs.md) |
| Contracts that hold HTS tokens must be associated: through `associate()` on the token (HIP-719), the HTS system contract, or `maxAutomaticTokenAssociations` at creation | §1.3, §3.2 B |

### 6.4 Auto-funding a demo account (analysis)

The cleanest real path on testnet:

1. **One treasury account.** Our server runs a testnet treasury account (the Portal account, topped up through the Faucet API). It also holds a stock of 0.0.5449 bought by swapping HBAR, and Circle USDC from the faucet.
2. **Fund on connect.** When a judge connects a MetaMask or other EVM wallet, the server sends a `CryptoTransfer` of, say, 20 HBAR plus test USDC to the wallet's EVM address. If no account exists, this auto-creates a hollow account with unlimited auto-association, so no association step is needed. The judge's first signed transaction completes the account. HashPack and Kabila users already have accounts: send HBAR, and airdrop the tokens so a missing association becomes a claimable pending airdrop instead of a failure.
3. **Abuse limits.** Rate-limit per address and per day, and show the funding transaction's HashScan link.
4. **Mainnet.** The same flow means real money. Who pays, and how much, is Abu's call; the dollar total depends on per-user amounts the plan has not set.

The Faucet API alone cannot fund judges at scale: 100 HBAR a day per Portal account, and one funding per destination a day.

---

## NOT FOUND

- **SaucerSwap testnet order book return date.** HTTP 503 at 07:22Z, 12:51Z, 14:15Z and 14:21Z. Searched: the API endpoints themselves, the docs pages listed in front matter, [`../../09-community/`](../../09-community/).
- **Mainnet QuoterV2 through a free public endpoint.** Hashio answers "blacklisted"; the mirror node `contracts/call` returned 429 (§1.1). Searched: Hashio, the mainnet mirror node. Other relays need provider accounts and were not tried.
- **Live network overrides** of `scheduling.whitelist`, `hooks.hooksEnabled` and `scheduling.schedulableCapacityFraction` on mainnet and testnet. Searched: consensus node v0.79.4 code defaults (read), `hedera-node/configuration/mainnet/upgrade/application.properties` at tag v0.79.4 (HTTP 404, 14:26Z). The live file 0.0.121 needs a paid `FileContentsQuery`; not sent, because no transactions are allowed in this pass.
- **Third-party supply or repay on behalf of another user in SODAX's money market.** Searched: docs.sodax.com Hedera money-market page, Hedera FAQ, llms.txt index.
- **A Morpho Blue deployment on Hedera**, and whether its code runs unchanged on Hedera's EVM. Searched: morpho-blue repo, web. Not tested.
- **A Safe Transaction Service URL for Hedera.** Searched: safe-config.safe.global chains 295/296 (404), the Palmera docs page, the HTML of `multisig.hedera.foundation`.
- **Hedera Agent Accounts docs, SDK or network feature.** Searched: hedera.com/agent-accounts.md, the docs.hedera.com llms.txt index, web.
- **Circle testnet faucet limits from Circle itself.** Searched: the faucet page is a JS app and was not rendered; the figure comes from Prism's guide.
- **Bonzo Lend's relaunch date.** Searched: web, this morning's Bonzo context. No evidence of a relaunch; `paused()` is still true on mainnet (14:32:09Z).
- **Whether HLiquity's testnet deployment can still open a trove at its stale 2024 price.** Not tried: it would need a transaction.
