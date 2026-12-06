# Integrations: how each provider really works

Facts are copied from the research files, which hold the live probes and links (all dated 4 Dec 2026). `R01`…`R08` = `../10-build/research/01-…` to `08-…`; `HP` = `../01-hedera-platform/`. Anything marked **unknown** is a research task for the build's first spike, not a question for the owner.

## 1. Hedera network (accounts, tokens, fees, mirror node)
| Topic | Fact | Source |
|---|---|---|
| Networks | Mainnet (EVM chain 295), Testnet (296); explorer HashScan | R05 §4 |
| Account IDs | `0.0.x`; ECDSA secp256k1 is "the recommended key type"; Ed25519 accounts (HashPack's default) have no EVM address and cannot sign EVM transactions | R04 §4.1; R05 §4 |
| Creating an account | `CryptoCreate` ≈ $0.05–0.07; set `maxAutoAssociations = -1` explicitly (default 0) | R04 §4.1; R03 §6.3 |
| Hollow accounts | Sending HBAR or tokens to a new EVM address auto-creates an account that can receive but not send until its ECDSA key signs a first transaction as fee payer; it gets unlimited auto-associations | R03 §6.3; R04 §4.1 |
| Token association | An account must be associated with an HTS token before receiving it, else `TOKEN_NOT_ASSOCIATED_TO_ACCOUNT`; association ≈ $0.05 (native) or ≈ 1.26 HBAR as an EVM `associate()` call | R03 §6.1, §6.3 |
| Allowances (HIP-336) | Owner grants a spender an HBAR or token allowance; the spender pays the fee; caps a running total only (no per-day, no recipient list); 100 allowances per owner; lowering = set a new amount; 0 revokes | R03 §5.1; R04 §4.3 |
| Threshold keys | `ThresholdKey(m of n)`; used for treasuries and for "agent key or user key" agent accounts | R04 §4.1, §4.6 |
| Scheduled transactions | `ScheduleCreate` (memo, expiry up to days, admin key for cancel) → owners `ScheduleSign` → network executes at threshold; HIP-1215 contracts can schedule their own future calls (proven on testnet by Recurring Buy) | R03 §1.3, §4 |
| Fees | Gas ≈ 174 tinybar/gas today; a scheduled DCA tick ≈ 2.79 HBAR; HCS message $0.00017–0.0008 | R03 §6.1; R04 §3.2 |
| Errors | HTS and HSS system calls return response codes instead of reverting (check for `22` = success); Hashio's gas estimates for those calls are unreliable: send explicit gas limits | R08 §10.7 |
| Mirror node | Public mainnet throttled at 50 requests/s per IP; topic filter on logs needs a time range; testnet limit unknown | R02 §7; R04 §6 |
| Relays | Hashio is "development use only"; production relays: Hgraph, Validation Cloud, QuickNode, thirdweb | R02 §7 |
| Balance reads | `AccountBalanceQuery` stopped working in v0.77; read the mirror node | R04 §4.1 |

**What this means for every money flow:** before the first send, check in this order: network matches, account is complete (not hollow), HBAR for fees, USDC associated, allowance high enough, then balance. Each is one named condition with its own fix step inside the same modal (`graph.md`).

## 2. Test funds on testnet
| Topic | Fact | Source |
|---|---|---|
| HBAR | Faucet API: up to 100 HBAR a call and 100 a day per Portal account, one funding per destination a day; a Portal account starts with 1,000 HBAR; the web faucet is a person's click with a CAPTCHA (never automated) | R03 §6.1 |
| USDC | Circle testnet USDC `0.0.429274` has a faucet (20 every 2 h, per Prism's guide, not Circle's own page); SaucerSwap's test USDC `0.0.5449` has pool liquidity but no faucet | R03 §6.2 |
| Pools on testnet | SaucerSwap testnet pool prices are 45–52× the real price; no WHBAR/`0.0.429274` pool exists; our own pool at the oracle price costs ≈ 205 HBAR plus liquidity | R03 §1, §6.2 |

**What this means:** a server "test funder" holds HBAR and test USDC, sends each new test account a fixed amount, rate-limits per browser and per IP, shows the funding transaction, and says when the daily stock is out. How much test USDC it can hold depends on the faucet rate: **unknown**, measure in the spike (Circle faucet clicks are Abu's; an on-chain swap route from testnet HBAR is ours).

## 3. Prices: Supra DORA (settlement and live) and Chainlink (cross-check)
| Topic | Fact | Source |
|---|---|---|
| Supra DORA pull | `POST https://rpc-{mainnet,testnet}-dora-2.supra.com/get_proof` `{"pair_indexes":[…],"chain_type":"evm"}`, no key; verified on-chain by `verifyOracleProofV2(bytes)` on the pull contract (mainnet `0x41AB2059bAA4b73E9A3f55D30Dff27179e0eA181`, testnet `0x6bf7b21145Cbd7BB0b9916E6eB24EDA8A675D7C0`) | R02 §0, §2b |
| Rounds | One signed round per second; round id = the second in ms; latest-only (a past second can't be fetched later), so the keeper must capture each boundary; proofs 3–6.8 min old still verified | R02 §5, §8; summary of earlier probes |
| Pairs | BTC_USD 18, ETH_USD 19, HBAR_USD 432 (Standard) or BTC_USDT 0, ETH_USDT 1, HBAR_USDT 75 (Premium); HBAR_USD came back with 18 decimals, BTC/ETH with 8 | R02 §8; R08 §10.2 |
| Cost | ≈ 390k gas ≈ 0.68 HBAR (≈ $0.03) per single-pair verify | R02 analysis |
| Chainlink push | `latestRoundData()`; rounds 2–37 min apart (cannot settle a 5-minute round); 26 feeds mainnet, 7 testnet; BTC, ETH, HBAR on both | R02 §0, §1a |
| Risk | Supra's verifier was the vector in a forged-price loss (Bonzo, ≈ $9.05M, pair 425); boundary latency lets a fast watcher trade against the house | R08 §10.7 |
| Unknowns | DORA rate limits and terms for 1 Hz polling; whether every second always gets a round under load; max proof age accepted in a real transaction | R02 open unknowns; R08 §10.8 |

**What this means:** one server poller reads DORA once a second for all three assets, streams the decoded price to every tab and archives the boundary proofs; the contract accepts only a proof timestamped in `[T, T + a few s]` and within a band of Chainlink's latest round; prices pause (condition `oracle-stale`, `oracle-diverged`) rather than quote on a bad source. Chart history before the poller started comes from Coinbase 1-minute candles (within 0.12% of DORA).

## 4. Chart history and news
| Topic | Fact | Source |
|---|---|---|
| Candles | Coinbase `GET /products/{BTC-USD,ETH-USD,HBAR-USD}/candles?granularity=60`, keyless, 10 req/s per IP; Binance klines as backup (binance.us refused with 451) | R02 §5 |
| News | Keyless RSS: CoinDesk, The Block, Cointelegraph, Decrypt, Bitcoin Magazine, The Defiant (≈ 14–58 items a day each); Hedera blog RSS; backup CryptoPanic (needs `auth_token`, paid plans) or Bluesky search (keyless) | R02 §6 |
| Terms | RSS reuse terms not found: show headline, source and link, never full text | R02 §6 |
| On-chain events | Hashio WebSocket `eth_subscribe logs` and `newHeads`; mirror REST logs; SaucerSwap V2 `Swap` events; HCS topics by gRPC | R02 §7 |

## 5. SaucerSwap (DCA swaps, the HBAR→USDC route, the mainnet order book)
| Topic | Fact | Source |
|---|---|---|
| Swaps | V1 and V2 routers answer on both networks; V1 `getAmountsOut` or V2 `slot0` to quote; QuoterV2 refused through Hashio on mainnet | R03 §1 |
| Mainnet pool | V2 HBAR/USDC pool `0.0.3964804` holds 758k USDC | R03 §6.2 |
| Order book | V3 order book live on mainnet (REST + EIP-712 signed orders, cancel-and-replace, async cancel, no modify); testnet order book returns 503 | R03 §2 |
| Our order vault | MIT bounty template (`refs/Jagadeeshftw_saucerswap-limit-orders`) as the base: orders held on-chain, filled by a keeper or HSS sweep when the pool reaches the price, guarded by pool-vs-oracle deviation | R03 §2.3 |
| Recurring buys | HIP-1215 self-scheduling proven on testnet (contract `0.0.10795675`) | R03 §1.3 |
| Rate limits | REST 100 requests per 10 s, 590 per minute per IP | R02 §5 |

**What this means:** DCA and order fills on testnet run against our own WHBAR/USDC pool seeded at the oracle price, so testnet behaves like mainnet; mainnet uses SaucerSwap's pools and its order book. The order venue is shown on every order.

## 6. Morpho Blue on Hedera (the guardian's market)
| Topic | Fact | Source |
|---|---|---|
| Contract | Morpho Blue `Morpho.sol` (557 lines, Solidity 0.8.19, GPL-2.0); isolated markets: loan token, collateral token, oracle, interest-rate model, LLTV | R03 §3.2 |
| Third-party help | `supplyCollateral(onBehalf)` and `repay(onBehalf)` let anyone add collateral or repay for a borrower: the guardian's two actions | R03 §3.3 |
| Hedera specifics | Not deployed on Hedera by anyone else. **Runs unchanged on Hedera's EVM** (testnet, 4 Dec): Morpho `0.0.11734381`, AdaptiveCurveIrm `0.0.11734382`, `HbarUsdOracle` `0.0.11734383`, market USDC/WHBAR at LLTV 77%. Nothing to set for HTS: a contract created through the EVM gets unlimited automatic associations (HIP-904), and Morpho's SafeTransferLib works against the HTS token's ERC-20 facade | spike.md #13 |
| Costs measured | Facade `approve` ≈ 727k gas, 1.33 HBAR; an account's or contract's first receipt of a token adds about the same (its association); `supplyCollateral` (also on behalf) ≈ 74k gas, 0.14 HBAR; `withdrawCollateral` ≈ 87k, 0.16; `supply` ≈ 92k, 0.17; `borrow` ≈ 101k, 0.18; `repay` on behalf ≈ 92k, 0.17; `liquidate` ≈ 123k, 0.23 | spike.md #13–14 |
| Our market | Collateral WHBAR, loan USDC, oracle = an adapter over Chainlink HBAR/USD, LLTV chosen at deploy (77% proposed), liquidity supplied by our treasury | analysis |
| Other venues | Bonzo paused and empty; HLiquity only lets the trove owner top up | R03 §3.1 |

**Money question for the plan:** USDC to lend on mainnet is new money beyond the $50 vault seed (Abu's call, with the dollar total).

## 7. HCS standards and ERC-8004 (identity and the decision trail)
| Topic | Fact | Source |
|---|---|---|
| HCS-14 / HCS-11 | UAID + profile (`display_name`, `bio`, `profileImage: hcs://1/<topic>`, `outboundTopicId`); account memo points at the profile; works on both networks | R04 §2 |
| HCS-1 picture | The image itself stored in HCS messages (≈ 20–40 messages); ≈ $0.04–0.06 per agent with profile and memo | R04 §2.6 |
| ERC-8004 | v2.0.0 registries live on testnet (IdentityRegistry `0x8004A818…`, Reputation, Validation; 252 agents); not on mainnet; ≈ $0.015 to register | R04 §1 |
| Decision topic | One topic per agent, submit key = the agent's key; two records per decision under 1 KB, hash-chained; 1,000 decisions ≤ $1.60 | R04 §3.4 |
| Unknowns | Kiloscribe CDN (avoid: write HCS-1 ourselves); judge preference between ERC-8004 and HCS-14 | R04 §6 |

## 8. Agent accounts, keys and the brain
| Topic | Fact | Source |
|---|---|---|
| Per-agent account | ECDSA account created by our operator, key generated in a cloud KMS (AWS `ECC_SECG_P256K1`), signing through Agent Kit `CUSTOM_EXECUTE_TX`; the model never sees a key | R04 §4.2, §4.6 |
| Owner's exit | Account key `ThresholdKey(1 of {agent key, owner's key})` so the owner can sweep or delete it without us; HashPack signing for such an account is **unknown**: test first; fallback: a simple key plus a server "return all to my wallet" | R04 §4.6 |
| Agent Kit | `@hashgraph/hedera-agent-kit` 4.2.0; ships `MaxRecipientsPolicy`, `RejectToolPolicy`, `HcsAuditTrailHook`; spend-cap policy (#1190 / PR #1191) not merged, so we write our own gate | R04 §4.5 |
| Brain | Vercel AI SDK 7 + `@ai-sdk/openai` (Responses API) on Abu's OpenAI key (his call, asks.md 4 Dec): `gpt-6.2-sol` ($2 / $10 per million tokens, "our go-to model … powering agents at scale") for decisions that commit money at effort high, `gpt-6-luna` ($0.10 / $0.50) for frequent checks, chat and the voice backend at effort low or medium; developers.openai.com models pages read 4 Dec 2026; one long-running worker with pg-boss schedules | R05 §2 |
| Hedera Agent Accounts | Early access only; testnet Q1 2027, mainnet Q2 2027: not usable | R04 §4.4 |

## 9. Wallets (Hedera WalletConnect + wagmi)
| Topic | Fact | Source |
|---|---|---|
| Packages | `@hashgraph/hedera-wallet-connect` 2.1.3 needs `@reown/appkit` 1.8.x (pin 1.8.24; 2.0.0 is out of range) and `@hiero-ledger/sdk` 2.79.0 exactly | R05 §4 |
| Adapters | `HederaProvider` alone (a WalletConnect UniversalProvider speaking `hedera` and `eip155`) for every WalletConnect wallet, with our own QR from its `display_uri` event; wagmi `injected()` for browser wallets (MetaMask on 295/296). AppKit's adapters and modal are not used | spike.md #11; PLAN D30 |
| AppKit headless | Hiding AppKit's modal needs `features.headless` plus a dashboard toggle that only Reown's paid plans have (Pro $89/month); our project is `starter`, `headless: false` | docs.reown.com/appkit/paid-plans; api.web3modal.org `/appkit/v1/config`, 4 Dec |
| Deep links | HashPack `hashpack://wc?uri=…`, Kabila `kabila-wallet://wc?uri=…` (WalletConnect directory, 4 Dec) | api.web3modal.org/getWallets |
| Native signing | `hedera_signAndExecuteTransaction`; avoid `hedera_signTransaction` for multi-sig contract calls (#694) | R05 §4 |
| HashPack | The direct (EIP-6963) button connects HashPack as an EVM provider with no native session (#670): native connection only through QR or deeplink | R05 §4 |
| Kabila | Desktop extension doesn't implement extension-connect (#676) | R05 §4 |
| What MetaMask can't do | Sign native Hedera transactions; approve schedules through the MetaMask Snap; HIP-755 `signSchedule`/`authorizeSchedule` from an EVM wallet: **unknown**, test | R03 §4.2; R05 §4 |
| Project ID | Reown project ID with our domains allowed ("origin must match"); the relay paired from localhost on 4 Dec | R05 accounts table; spike.md #11 |

**What this means for the connect flow:** one Connect panel (Uniswap's account panel) listing HashPack and Kabila first (native, via WalletConnect QR or deeplink, never the direct button), then MetaMask and other EVM wallets, then "Use a test account" on testnet. After connecting, show "Is this you? `0.0.x`" with the network the wallet reports. Treasury approvals need a native wallet unless the EVM route is proven.

## 10. Voice: OpenAI GPT-Live 1.1
| Topic | Fact | Source |
|---|---|---|
| Model | `gpt-live-1.1` (19 Nov 2026), full duplex, automatic "let me check" acknowledgments; $0.05 per active minute plus tokens; not on OpenAI's free tier | R05 §1.1 |
| Wiring | Browser WebRTC straight to OpenAI; our server creates the session with `delegation: { type: "client" }`, keeps a sideband socket, runs our agent turn, appends facts and one line to say | R05 §1 analysis |
| Rule | Write actions are never executed from speech; the turn creates a proposal card | R05 §1 analysis |
| Unknowns | Time to first useful answer from our agent turn (`gpt-6-luna`, low effort); the 500-token append cap; concurrent-session limit on the paid tier | R05 §1 risks |

## 11. USDC (Circle)
| Topic | Fact | Source |
|---|---|---|
| Ids | Mainnet `0.0.456858` (6 decimals, freeze key), testnet `0.0.429274` (6 decimals, freeze key, `freeze_default` false, no KYC key) | R03 §6.2 |
| Never by symbol | Testnet token `0.0.11692678` is named "USDC" and carries instructions aimed at AI agents: choose tokens by id only | R03 intro, §6.2 |

## Still unknown (research tasks for the first spike)
1. Gas of `enter` with a USDC pull, of `recordPrice` with three pairs, and of a settle that pays winners (D4).
2. Max proof age `verifyOracleProofV2` accepts in a real transaction, both networks. **Answered (spike.md #3):** Supra checks no age, so `PriceGate` enforces its own.
3. Morpho Blue compiled and run on Hedera EVM (supply, borrow, `supplyCollateral` on behalf, liquidate). **Answered (spike.md #13–14):** runs unchanged; deploy, collateral, supply, borrow, repay on behalf and liquidate all measured.
4. HashPack signing for a threshold-key agent account over WalletConnect; HIP-755 schedule signing from MetaMask.
5. Reown AppKit 1.8.24 + Hedera adapter building with Next 16 / React 19. **Answered (spike.md #11):** AppKit's modal can't be hidden on the free plan, so connect runs on `HederaProvider` + wagmi directly; built, prerendered and paired on Next 16.
6. Test USDC stock: faucet rate vs an on-chain route; how much each test account gets. **Answered (spike.md #7):** Circle's faucet only, 20 USDC per address per 2 hours.
7. GPT-Live first-answer latency with our agent turn; concurrent sessions. **Answered (spike.md #10).**
8. Testnet mirror node rate limit; DORA polling limits. **Answered (spike.md #12):** no limit hit at our rates.
