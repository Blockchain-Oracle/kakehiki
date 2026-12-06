---
title: Prices, oracles, chart history, news and on-chain events for minute-level crypto prediction markets on Hedera (testnet + mainnet)
last_verified: 2026-12-04
sources:
  - https://mainnet.hashio.io/api and https://testnet.hashio.io/api (read-only eth_call / eth_estimateGas, 14:14–14:21Z)
  - https://reference-data-directory.vercel.app/feeds-hedera-mainnet.json
  - https://reference-data-directory.vercel.app/feeds-hedera-testnet.json
  - https://docs.supra.com/oracles/data-feeds/pull-oracle
  - https://docs.supra.com/oracles/data-feeds/pull-oracle/networks
  - https://docs.supra.com/oracles/data-feeds/push-oracle/networks
  - https://docs.supra.com/oracles/data-feeds/data-feeds-index
  - https://docs.supra.com/oracles/apis-real-time-and-historical-data/rest-api
  - https://github.com/Entropy-Foundation/oracle-pull-example
  - https://rpc-mainnet-dora-2.supra.com/get_proof and https://rpc-testnet-dora-2.supra.com/get_proof
  - https://github.com/smartcontractkit/documentation (StreamsNetworksData.ts, data-streams/sign-up.mdx, billing.mdx)
  - https://docs.pyth.network/llms.txt, https://docs.pyth.network/llms-price-feeds-core.txt
  - https://docs.pyth.network/pro/no-longer-supported, https://docs.pyth.network/pro/pyth-core-upgrade.mdx, https://docs.pyth.network/pro/acquire-api-key.mdx
  - https://docs.cdp.coinbase.com/exchange/rest-api/rate-limits
  - https://developers.binance.com/docs/binance-spot-api-docs/rest-api/general-api-information
  - https://docs.kraken.com/api/docs/rest-api/get-ohlc-data
  - https://docs.saucerswap.finance/api-reference/rest/stats/hbar-historical-prices.md
  - https://cryptopanic.com/developers/api/ and https://cryptopanic.com/developers/api/plans/
  - https://newsapi.org/pricing
  - https://docs.hedera.com/operators/mirror-node/index.md
  - https://docs.hedera.com/operators/json-rpc/index.md
  - https://docs.hedera.com/evm/development/json-rpc.md
  - https://docs.hgraph.com/faq
  - https://www.quicknode.com/chains/hedera
---

# Prices, news and live data for the Hedera prediction-market build

**What this is:** the live-checked answer to "which price source settles a 5-minute BTC/HBAR market on Hedera, on testnet and mainnet, verifiably; where do chart candles come from; which news feed does the news agent read; which on-chain events can an agent react to". Every row says how it was checked and when (UTC, 4 Dec 2026). Read it before writing the oracle adapter, the chart, the news agent or the event listener.

Earlier files this builds on: [../../04-hedera-defi/oracles-and-live-data.md](../../04-hedera-defi/oracles-and-live-data.md) (morning) and [../../04-hedera-defi/live-recheck-afternoon.md](../../04-hedera-defi/live-recheck-afternoon.md). **One earlier statement is corrected below: Pyth is not just stale on Hedera, Pyth itself lists Hedera mainnet and testnet as "Chains No Longer Supported".**

## 0. Answer at a glance (the picks are analysis; every fact behind them is in §1–§8)

| Job | Source (checked live today) | Works on testnet | Works on mainnet | Key or account |
|---|---|---|---|---|
| Settle a market at an exact minute, on-chain, verifiably | **Supra DORA pull oracle**: fetch a signed proof from `POST https://rpc-{mainnet,testnet}-dora-2.supra.com/get_proof`, verify it in the market contract through Supra's pull contract `verifyOracleProofV2(bytes)`, which returns price, **a per-pair millisecond timestamp and a round id equal to the second** (one round per second observed) | yes, verified 14:17–14:19Z | yes, verified 14:17–14:20Z | none |
| Live price and chart in the app | Same DORA proofs, polled server-side once a second and decoded off-chain (identical numbers to settlement); history backfill from Coinbase / Binance 1-minute candles (within 0.12 % of DORA today) and SaucerSwap minutely HBAR | yes | yes | none |
| Cross-check and "reacts to oracle prices" | Chainlink Data Feeds (push) `latestRoundData()` — rounds every 2–37 min, cannot settle a minute on its own | 7 feeds | 26 feeds | none |
| News agent | Keyless RSS (CoinDesk, The Block, Cointelegraph, Decrypt, Bitcoin Magazine, The Defiant); backup CryptoPanic (account + `auth_token`) or Bluesky search (keyless) | n/a | n/a | RSS none |
| On-chain triggers | Hashio WebSocket `eth_subscribe` (`logs`, `newHeads`), mirror node REST logs (topic filter needs a time range), HCS via gRPC | yes | yes | none |
| Not usable | Pyth (Hedera listed "No Longer Supported"; Hermes and Benchmarks need a key); Supra push for BTC/ETH (stale); Chainlink Data Streams (paid, no free tier); RedStone/API3/DIA/Band (no Hedera deployment found) | | | |

**Assets on both networks with fresh, verifiable data:** BTC, ETH, HBAR (DORA + Chainlink on both). SOL, XRP, DOGE, LINK, BNB also verify through DORA on both networks (Chainlink cross-check on testnet only for LINK). Details in §8.

## 1. Chainlink on Hedera

### 1a. Data Feeds (push) — every feed has heartbeat 86,400 s

Heartbeat, deviation and decimals from Chainlink's reference data directory (fetched 2026-12-04T14:14:02Z, `feeds-hedera-mainnet.json` 33,799 B, `feeds-hedera-testnet.json` 5,020 B). Live reads: `latestRoundData()` on each proxy, plus `getRoundData(roundId-1 … roundId-5)` to measure the real gaps between the last five updates. Testnet read at 14:14:13Z, mainnet started 14:15:59Z (a few mainnet reads finished after that start time, so their "age" was slightly negative; treat them as fresh).

**Testnet (chain 296)**

| Feed | Proxy | Heartbeat / deviation / decimals | Price | updatedAt | Age at read | Last 5 gaps between updates (s) |
|---|---|---|---|---|---|---|
| BTC / USD | `0x058fE79CB5775d4b167920Ca6036B824805A9ABd` | 86400 s / 0.5% / 8 | 51,869.04 | 14:13:41Z | 32 s | 480, 361, 1740, 2099, 480 |
| ETH / USD | `0xb9d461e0b962aF219866aDfA7DD19C52bB9871b9` | 86400 / 0.5% / 8 | 1,586.96 | 14:05:37Z | 516 s | 359, 1740, 2101, 1890, 209 |
| HBAR / USD | `0x59bC155EB6c6C415fE43255aF66EcF0523c92B4a` | 86400 / 0.5% / 8 | 0.0481292 | 13:59:26Z | 887 s | 1620, 120, 1560, 1621, 480 |
| LINK / USD | `0xF111b70231E89D69eBC9f6C9208e9890383Ef432` | 86400 / 0.5% / 8 | 8.5310935 | 14:03:39Z | 634 s | 180, 90, 1709, 2250, 1711 |
| USDC / USD | `0xb632a7e7e02d76c0Ce99d9C62c7a2d1B5F92B6B5` | 86400 / 0.5% / 8 | 0.99982956 | 2026-12-03T18:36:46Z | 70,647 s | ≈86,400 each |
| USDT / USD | `0x06823de8E77d708C4cB72Cbf04495D67afF4Bd37` | 86400 / 0.5% / 8 | 0.99868601 | 2026-12-03T18:38:09Z | 70,564 s | ≈86,400 each |
| DAI / USD | `0xdA2aBF7C90aDC73CDF5cA8d720B87bD5F5863389` | 86400 / 0.5% / 8 | 0.99980486 | 2026-12-03T15:44:15Z | 80,998 s | ≈86,400 each |

**Mainnet (chain 295)**

| Feed | Proxy | Heartbeat / deviation / decimals | Price | updatedAt | Last 5 gaps (s) |
|---|---|---|---|---|---|
| BTC / USD | `0xaD01E27668658Cc8c1Ce6Ed31503D75F31eEf480` | 86400 / 0.5% / 8 | 51,855.27 | 14:13:41Z | 480, 362, 1681, 270, 2252 |
| ETH / USD | `0xd2D2CB0AEb29472C3008E291355757AD6225019e` | 86400 / 0.5% / 8 | 1,577.41 | 14:15:40Z | 590, 339, 1711, 2102, 1951 |
| HBAR / USD | `0xAF685FB45C12b92b5054ccb9313e135525F9b5d5` | 86400 / 0.5% / 8 | 0.048369 | 14:05:35Z | 302, 1622, 181, 478, 360 |
| SOL / USD | `0x57122b667F8DeE27DD008a9c771C466bE617bE3D` | 86400 / 0.5% / 8 | 65.333783 | 14:15:34Z | 962, 330, 269, 541, 240 |
| XRP / USD | `0x4691839F3B1625eb15700B9B35ca83Dc72BbD79F` | 86400 / 0.5% / 8 | 0.82293771 | 14:15:31Z | 600, 332, 511, 508, 435 |
| DOGE / USD | `0x6c027c13B9ea298C6706c13376f94CbBD77aa555` | 86400 / 0.5% / 8 | 0.05614509 | 14:04:37Z | 240, 1741, 299, 2011, 603 |
| BNB / USD | `0x4663a11fF058dFB0A58510A6D7941946711148Fa` | 86400 / 0.5% / 8 | 506.9469 | 14:00:17Z | 1798, 4014, 159, 2523, 1890 |
| AVAX / USD | `0x5bB7AE4F624E68d5723558AA6671104d40C58954` | 86400 / 0.5% / 8 | 6.097138 | 14:15:27Z | 361, 600, 1532, 209, 2011 |
| ADA / USD | `0x4809beEE1d503809EDa3c3aFDC39A7392af2C36A` | 86400 / 0.5% / 8 | 0.13922937 | 14:18:39Z | 780, 300, 720, 1074, 2107 |
| DOT / USD | `0x869a8D083cD9cA6ED8689B3b997b2E439E2F72E1` | 86400 / 0.5% / 8 | 0.59828926 | 14:17:31Z | 718, 324, 1598, 181, 1738 |
| LINK / USD | `0xB006e5ED0B9CfF64BAD53b47582FcE3c885EA4b2` | 86400 / 0.5% / 8 | 8.49749 | 14:18:05Z | 752, 361, 1531, 200, 2200 |
| UNI / USD | `0xf529666666dfD18738EE20d0F456bb5c859CB165` | 86400 / 0.5% / 8 | 4.290574 | 13:32:17Z | 60, 58, 512, 299, 660 |
| POL / USD | `0x949F2E172E868249614B6F3165F2B430B3fb49c7` | 86400 / 0.5% / 8 | 0.06746172 | 14:04:35Z | 289, 761, 240, 330, 418 |
| SHIB / USD | `0x689dA15a5Eb9c3e8341301C997aE2A5b02bc0153` | 86400 / 0.5% / **18** | 3.4486984e-06 | 14:06:34Z | 418, 1442, 295, 2256, 602 |
| WBTC / USD | `0x99Ce0189331e81a2e255eF4DD35D393e16CE46d7` | 86400 / **0.1%** / 8 | 51,723.05 | 14:17:24Z | 60, 30, 61, 105, 44 |
| STETH / USD | `0xbD54606c55109c94046516d34b3A7FFb2369448D` | 86400 / 0.5% / 8 | 1,575.27 | 14:15:47Z | 599, 360, 1741, 2043, 2008 |
| HBARx / HBAR rate | `0xA40687d48DdE2Be4B7c06FF2564E85D06de343b8` | 86400 / 1e-07 / 8 | 1.4486615 | 00:11:04Z | 921, 85405, 1019, 85435, 941 |
| USDC / USD | `0x2b358642c7C37b6e400911e4FE41770424a7349F` | 86400 / 0.3% / 8 | 0.99976554 | 2026-12-03T16:17:18Z | ≈86,400 each |
| USDT / USD | `0x8F4978D9e5eA44bF915611b73f45003c61f1BC79` | 86400 / 0.3% / 8 | 0.9988682 | 2026-12-03T16:22:58Z | ≈86,400 each |
| DAI / USD | `0x64d5B38ae9f06b77F9A49Dd4d0a7f8dbd6d52e05` | 86400 / 0.3% / 8 | 0.99914 | 2026-12-03T21:28:40Z | ≈86,400 each |
| USD1 / USD | `0xB11291eFeAfaA945B2809Dd3745f721C5f3c1F57` | 86400 / 0.3% / 8 | 0.99822691 | 09:13:35Z | ≈86,400 each |
| EUR, GBP, JPY, KRW, CNY / USD | see directory | 86400 / 0.3% / 8 | read, forex | 10:32Z–13:30Z | hours, market-hours driven |

What this means as fact: on Hedera, Chainlink BTC/ETH/HBAR feeds updated every 2 to 37 minutes over their last five rounds (deviation-triggered at 0.5%), and stablecoin feeds once a day. **No Chainlink push feed on Hedera has a round at a chosen minute**, so a "price at 14:05:00" can only be "the last round before 14:05:00", which may be up to tens of minutes old.

### 1b. Data Streams (pull, sub-second) — deployed on Hedera, paid only

| Fact | Source |
|---|---|
| Hedera is a Data Streams network: verifier proxy mainnet `0x38818Ba0e01E7743F5c001e8Aae095dE56a137db`, testnet `0x57A97148C1fa50f35F0639f380077017D8893b6b` | `src/features/feeds/data/StreamsNetworksData.ts` in github.com/smartcontractkit/documentation (file last changed 2026-09-16) |
| Both proxies have code: 7,009 B on each network | `cast codesize` via Hashio, 14:20:58Z |
| "All Data Streams subscriptions are paid. There is no free account tier." Needs "A credit card or supported payment method"; sign-up at app.chain.link | `src/content/data-streams/sign-up.mdx` (same repo) |
| "Chainlink Data Streams uses a subscription-based billing option. Contact us to learn more about Mainnet pricing"; pay-per-verification "has been deprecated" | `src/content/data-streams/billing.mdx` (last changed 2026-08-20) |

## 2. Supra on Hedera

### 2a. Push feeds (`getSvalue(uint256)` on the storage contract)

Documented cadence (https://docs.supra.com/oracles/data-feeds/push-oracle/networks, fetched 14:16:28Z): Hedera Mainnet `0xD02cc7a670047b6b012556A88e275c685d25e0c9` "Frequency: 1 hr, Deviation Threshold: 0.5%"; Hedera Testnet `0x6Cd59830AAD978446e6cc7f6cc173aF7656Fb917` "Frequency: 1 hr, Deviation Threshold: 5%". The page adds: "Push oracles usually require network foundation support for gas for sustainable maintenance of the feeds."

Live reads, `getSvalue(idx)` → (round, decimals, time in ms, price), testnet 14:18:02Z, mainnet 14:18:39Z:

| Pair (index) | Testnet price / time | Mainnet price / time |
|---|---|---|
| HBAR_USD (432) | 0.04851, 13:45:45Z (32 min) | 0.048125, 14:16:48Z (1.9 min) |
| HBAR_USDT (75) | 0.048556, 13:45:45Z | 0.048205, 14:16:48Z |
| SAUCE_wHBAR (425) | 0.15320726, 11:29:49Z | 0.15405044, 14:16:48Z |
| xSAUCE_wHBAR (426) | 0.19895958, 11:29:49Z | 0.19939254, 14:16:48Z |
| HBARX_wHBAR (427) | 1.4437909, 11:29:49Z | 1.4437909, 14:16:48Z |
| USDC_USD (89) / USDT_USD (48) | 1 / 0.9986125, 13:45:45Z | 0.99972 / 0.998555, 14:16:48Z |
| BTC_USDT (0) | 64,583.44, **2026-06-14** | 59,929.315, **2026-11-24T22:02Z** |
| ETH_USDT (1) | 1,761.16, **2026-06-17** | 1,681.545, **2026-11-24T22:02Z** |
| BTC_USD (18) / ETH_USD (19) | 84,732.48 / 2,686.465, **2026-10-03** | **empty (time = 0)** |
| SOL_USDT (10) | **2024-03-13** | **2024-09-02** |
| XRP_USDT (14), DOGE_USDT (3), LINK_USDT (2), BNB_USDT (49) | 2024–2026, stale | **empty (time = 0)** |

So Supra's push service on Hedera keeps only the Hedera-ecosystem pairs and stablecoins fresh; BTC and ETH are stale on both networks.

### 2b. Pull oracle (DORA v2) — fresh, keyless, verifies on both networks

| Item | Fact | Source |
|---|---|---|
| Pull contract, Hedera Mainnet | `0x41AB2059bAA4b73E9A3f55D30Dff27179e0eA181` (storage `0xD02cc7a670047b6b012556A88e275c685d25e0c9`) | https://docs.supra.com/oracles/data-feeds/pull-oracle/networks (row 25), fetched 14:16:28Z |
| Pull contract, Hedera Testnet | `0x6bf7b21145Cbd7BB0b9916E6eB24EDA8A675D7C0` (storage `0x6Cd59830AAD978446e6cc7f6cc173aF7656Fb917`) | same page (row 24) |
| Proof servers | REST `https://rpc-mainnet-dora-2.supra.com`, `https://rpc-testnet-dora-2.supra.com`; gRPC `mainnet-dora-2.supra.com:443`, `testnet-dora-2.supra.com:443` | https://docs.supra.com/oracles/data-feeds/pull-oracle |
| Request | `POST /get_proof` with JSON `{"pair_indexes":[…],"chain_type":"evm"}`; response `{"pair_indexes":[…],"proof_bytes":"<hex>"}` | `rest/javascript/evm_client/pullServiceClient.js` and `main.js` in github.com/Entropy-Foundation/oracle-pull-example (master, pushed 2026-02-03) |
| Request fields | gRPC `PullRequest { repeated uint32 pair_indexes; string chain_type; }` — **no timestamp field: the server only serves the latest price, there is no "proof for time T" call** | `gRPC/protos/client.proto`, same repo |
| Key needed? | **No.** Both REST hosts returned HTTP 200 with a proof, no header, at 14:17:03Z (3,883 B for 3 pairs, ≈1.1 s round trip) and 14:19:19Z (11,147 B for 14 pairs) | curl |
| Proof format | ABI `((uint64 committee_id, bytes32 root, uint256[2] sigs, ((uint32 pair, uint128 price, uint64 timestamp, uint16 decimals, uint64 round)[] committee_feed, bytes32[] proof, bool[] flags) committee_data)[])` | `rest/resources/oracleProof.json`, same repo |
| Solidity interface | `verifyOracleProof(bytes) returns (PriceData{pairs, prices, decimals})` and `verifyOracleProofV2(bytes) returns (PriceInfo{pairs, prices, timestamp, decimal, round})`; docs: "Stale prices can be determined using unixtimestamp" | https://docs.supra.com/oracles/data-feeds/pull-oracle (Solidity section) |
| On-chain verification, testnet | `eth_call verifyOracleProofV2` on `0x6bf7…D7C0` with a fresh 14-pair proof → returned all 14 pairs, timestamps 1796393973150 ms (= 14:19:33Z) | Hashio testnet, 14:19:32Z |
| On-chain verification, mainnet | same on `0x41AB…A181` → 14 pairs, timestamps 1796393960137 ms (= 14:19:20Z) | Hashio mainnet, 14:19:19–14:19:24Z |
| Prices in that mainnet proof | BTC_USDT 51,643.43; ETH_USDT 1,578.64; LINK 8.513; DOGE 0.05609; SOL 65.544; XRP 0.82375; BNB 506.81; HBAR_USDT 0.04814; HBAR_USD 0.04805; BTC_USD 51,574.97 (8 dec); ETH_USD 1,576.70 (8 dec); USDT_USD 0.998555; USDC_USD 1.0; SAUCE_wHBAR 0.15405 | decoded return values |
| How fresh | 8 requests 1.5–1.9 s apart for pair 432: proof timestamps advanced 1796393977167 → …979155 → …980164 → …982183 → …984161 → …984161 → …987169 → …988147, i.e. a new signed price about **every 1 s**, ≤ 1 s old when served | curl + `cast abi-decode`, 14:19:38–14:19:49Z |
| Old proofs | A mainnet proof fetched at 14:17:03Z still verified at 14:20:08Z (`eth_call`, returned its own 14:17:04Z timestamp) — the contract does not reject a proof for being a few minutes old | Hashio, 14:20:08Z |
| Networks are separate | A testnet proof sent to the mainnet pull contract reverted `DataNotVerified` (`0x40ef6502`) | Hashio mainnet, 14:20:08Z |
| Gas (mainnet) | `eth_estimateGas` for `verifyOracleProofV2`: 389,982 gas for 1 pair (calldata 1,284 B), 442,066 gas for 3 pairs (1,988 B); `eth_gasPrice` 1,740,000,000,000 weibar | Hashio mainnet, 14:20:31Z |
| Calldata limit on Hedera | "attempting to pull more than one price pair at a time may surpass the new 24 KB data payload limit" (the 14-pair proof was 5.5 KB of calldata and verified) | https://docs.hedera.com/evm/integrations/oracles/supra.md (morning file) |
| Security history | Bonzo's 11 July 2026 report blames its ≈ $9.05 M loss on the Supra verifier accepting a forged update for pair 425 on this same mainnet pull contract | https://bonzo.finance/blog/bonzo-lend-incident-report-oracle-provider-exploit (morning file) |
| Feed quality tiers | "Supra Premium … minimum of 8 distinct sources"; "Supra Standard … minimum of 6"; "Under Supervision … between 3 and 5"; "Deprecated" may stop. BTC_USDT 0, ETH_USDT 1, SOL_USDT 10, XRP_USDT 14, DOGE_USDT 3, LINK_USDT 2, BNB_USDT 49, HBAR_USDT 75, USDT_USD 48, USDC_USD 89 are Premium; BTC_USD 18, ETH_USD 19, HBAR_USD 432 Standard; SAUCE_wHBAR 425 Under Supervision; SOL_USD 65, DOGE_USD 69, XRP_USD 70, LINK_USD 31 **Deprecated** | https://docs.supra.com/oracles/data-feeds/data-feeds-index, fetched 14:16Z |

### 2c. Supra price API (candles) — key required

`https://prod-kline-rest.supra.com/history` and `/latest`, WebSocket `wss://prod-kline-ws.supra.com`, header `x-api-key`; "Supra APIs are currently available in Early Access mode. Please submit this form" (https://docs.supra.com/oracles/apis-real-time-and-historical-data and `/rest-api`, `/websocket-api`, fetched 14:16:28Z). Probe without a key: both `/latest?trading_pair=btc_usdt` and `/history` returned HTTP 401 `{"error":"API key is missing"}` (14:17:43Z).

## 3. Pyth on Hedera — no longer supported

| Fact | Source |
|---|---|
| Pyth's own docs list **Hedera Mainnet** (`0xA2aa…5B5729`) and **Hedera Testnet** (`0xA2aa…5B5729`) under "Chains No Longer Supported": "These chains have no supported Pyth contract. Their Pyth Core contracts weren't upgraded on August 26, 2026, and the addresses stay here for reference." | https://docs.pyth.network/pro/no-longer-supported (rendered HTML, fetched 14:22:47Z) |
| The contract still answers: `version()` "1.4.3" on both; `singleUpdateFeeInWei()` 1 (testnet) / 0 (mainnet); `getValidTimePeriod()` 60 | Hashio, 14:21:36Z |
| Stored prices are frozen: testnet BTC/ETH/HBAR publishTime 1787525955 (2026-08-23T22:59:15Z, three days before the upgrade); mainnet BTC 2025-10-22T15:09:10Z, ETH 2025-03-18T15:07:29Z, HBAR 2025-10-22T06:24:14Z | `getPriceUnsafe(bytes32)`, Hashio 14:21:36Z |
| Hermes: "Since **August 26, 2026**, every `hermes.pyth.network` request requires a Pyth API Key" (`Authorization: Bearer`) | https://docs.pyth.network/llms-price-feeds-core.txt (fetched 14:22Z) |
| Key terms conflict inside Pyth's docs: "Sign up for a free Pyth Terminal account" (acquire-api-key.mdx); "Plans, starting with a free plan" (llms.txt); but "Sign up at Pyth Terminal: a free trial is included, paid plans cover ongoing use" (pyth-core-upgrade.mdx) | the three pages, fetched 14:22:09–14:22:29Z |
| Update fee: "The update fee is 0 on every supported network — Pyth governance zeroed it in OP-PIP-128" | llms-price-feeds-core.txt |
| Probes without a key: Hermes `/v2/updates/price/latest` → 401 "unauthorized"; Benchmarks `/v1/updates/price/{ts}` (historical signed update) → 401 "unauthorized"; Benchmarks TradingView shim `/v1/shims/tradingview/history` and `/config` → 404; Benchmarks `/v1/price_feeds/?query=` (metadata only) → 200 | curl 14:23:03Z |
| Feed ids (for reference): BTC/USD `e62df6c8…415b43`, ETH/USD `ff61491a…fd0ace`, HBAR/USD `3728e591…86dfbd`, SOL/USD `ef0d8b6f…80b56d` | https://benchmarks.pyth.network/v1/price_feeds/?query=…&asset_type=crypto, 14:21:25Z |

So `parsePriceFeedUpdates` and benchmark-at-timestamp settlement — the usual Pyth way to settle at an exact time — cannot be used on Hedera: the contract is unsupported and the historical endpoint needs a key.

## 4. Other oracles on Hedera

| Provider | Result | How checked |
|---|---|---|
| Hedera's own oracle page | Names three providers only: Chainlink, Supra, Pyth | https://docs.hedera.com/evm/integrations/oracles/index.md (morning file) |
| RedStone | NOT FOUND on Hedera (searched: web search "RedStone oracle Hedera price feeds supported chain" 14:24Z, no source names Hedera; GitHub org search found only an `hbar.svg` icon in `redstone-images`). Its public gateway `oracle-gateway-1.a.redstone.finance` did not resolve in DNS at 14:24:34Z | web search, `gh api search/code`, curl |
| API3 | NOT FOUND: the word "hedera" appears nowhere in the npm package `@api3/contracts` 44.0.0 (its chain list) | npm tarball grep, 14:25Z |
| DIA | No standing Hedera deployment listed: "DIA Deployments" page and "Request a Custom Oracle" page contain no "Hedera"; custom oracles are requested "via Telegram" or a forum request | https://www.diadata.org/docs/guides/dia-deployments.md, https://www.diadata.org/docs/guides/how-to-guides/request-a-custom-oracle.md (14:25:32Z) |
| Band | NOT FOUND (searched: web search 14:24Z; `docs.bandchain.org/llms.txt` returned 404) | curl |
| Hedera exchange-rate system contract `0x168` | HBAR↔US cents, "updates roughly once an hour", "not a live market feed" | morning file §5 |

## 5. Price history and live ticks for charts (part B)

All probes 14:25:48Z–14:26:47Z, no key, from this machine.

| Source | 1-minute candles | Live stream | Key | Limits (quoted) | Probe |
|---|---|---|---|---|---|
| **Supra DORA proofs** (the settlement source) | none served; record them yourself | poll `get_proof` (multi-pair in one call); a new signed round **every second**, round id = the second in ms (1796394816000, …817000, …818000 … seen in 6 s of 250 ms polling, 15 requests, 0 errors, ≈ 400 ms per request) | none | NOT FOUND (no rate limit or terms page for the DORA REST host found in Supra's docs) | node poll, 14:33:35–14:33:41Z |
| Supra kline REST / WebSocket | `prod-kline-rest.supra.com/history` (OHLC, "up to 1 month") and `wss://prod-kline-ws.supra.com` | yes | **`x-api-key`, Early Access form** | not published | 401 "API key is missing" (§2c) |
| Coinbase Exchange | `GET https://api.exchange.coinbase.com/products/{BTC-USD,ETH-USD,HBAR-USD}/candles?granularity=60` → `[time, low, high, open, close, volume]` | `wss://ws-feed.exchange.coinbase.com` `ticker` channel: 107 messages in 8 s for BTC-USD + HBAR-USD | none | "Requests per second per IP: 10", "in bursts: Up to 15" (https://docs.cdp.coinbase.com/exchange/rest-api/rate-limits) | 200 |
| Binance | `GET /api/v3/klines?symbol=BTCUSDT&interval=1m` on `api.binance.com` or the market-data host `data-api.binance.vision` (HBARUSDT, ETHUSDT too); weight 2, "Default: 500", "max: 1000" | `wss://stream.binance.com:9443/ws/btcusdt@kline_1m`: 3 messages in 8 s; `data-stream.binance.vision` hbarusdt@trade: 0 messages in 8 s | none | `REQUEST_WEIGHT` 6000 per minute, `RAW_REQUESTS` 300000 per 5 min (from `exchangeInfo`); "IP bans … from 2 minutes to 3 days" after ignoring 429 (https://developers.binance.com/docs/binance-spot-api-docs/rest-api/general-api-information) | 200; **binance.us returned 451 "Service unavailable from a restricted location"** |
| Kraken | `GET https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=1` (HBARUSD too); "Returns up to 720 of the most recent entries (older data cannot be retrieved…)"; "The last entry … is for the current, not-yet-committed timeframe" | `wss://ws.kraken.com/v2` ticker: 19 messages in 8 s | none | public REST limit not stated on the rate-limit page (it describes per-key counters) | 200 |
| SaucerSwap | `GET /stats/hbarHistoricalPrices?from=&to=` — minutely HBAR/USD on both `api.` and `test-api.saucerswap.finance` (the test host returns the real-world HBAR price, not a testnet pool price); token candles `/tokens/prices/{tokenId}` at FIVEMIN and up | none | none | "100 requests per 10 seconds per IP", "590 requests per minute per IP" ([../../04-hedera-defi/saucerswap.md](../../04-hedera-defi/saucerswap.md)) | 200 both, 14:31:46Z |
| Hyperliquid | `POST https://api.hyperliquid.xyz/info` `{"type":"candleSnapshot","req":{"coin":"HBAR","interval":"1m",…}}` (perpetual prices) | `wss://api.hyperliquid.xyz/ws` (`allMids` subscription acknowledged) | none | not checked | 200 |
| CoinGecko | `simple/price` keyless (200, `cache-control: max-age=30`); `coins/bitcoin/ohlc?days=1` returned 48 candles **30 min apart** — no 1-minute candles | no | keyless works today; plan page returned 403 to curl, limits NOT FOUND | | 200 |
| Pyth Benchmarks TradingView shim | gone: `/v1/shims/tradingview/history` 404 | | | | §3 |

**How close the exchanges are to the settlement source** — one snapshot, all calls fired in parallel 14:26:08–14:26:09Z:

| Asset | Supra DORA (round 14:26:08Z) | Binance (USDT) | Coinbase (USD) | Kraken (USD) |
|---|---|---|---|---|
| BTC | BTC_USDT 51,905.60 · BTC_USD 51,874.60 | 51,909.12 (−0.007% vs DORA USDT) | 51,820.56 (+0.10% DORA USD above) | 51,813.60 (+0.12%) |
| ETH | ETH_USDT 1,587.93 · ETH_USD 1,586.51 | 1,588.62 (−0.04%) | 1,586.31 (+0.01%) | 1,586.06 (+0.03%) |
| HBAR | HBAR_USDT 0.04819 · HBAR_USD 0.04812 | 0.04822 (−0.06%) | 0.04811 (+0.02%) | 0.04812 (0.00%) |

Chainlink mainnet at nearly the same time: BTC/USD 51,855.27 (round 14:13:41Z), ETH/USD 1,577.41 (14:15:40Z), HBAR/USD 0.048369 (14:05:35Z) — each from a round minutes old.

## 6. News feeds for the news-trading agent (part C)

Probes 14:27:36Z–14:30:01Z. "Newest item age" is how old the newest article was when read, not a measured publish-to-feed delay (that delay was NOT MEASURED).

| Source | Endpoint | Key / account | Cost | Today's probe | Items per day (from feed span) | What one item contains |
|---|---|---|---|---|---|---|
| CoinDesk RSS | `https://www.coindesk.com/arc/outboundfeeds/rss/` | none | free | 200, 25 items, newest 55 min old | ≈ 23 | title, link, guid, pubDate, creator, categories (e.g. "Markets", "Bitcoin News", "Breaking News"); description was empty on the sampled item |
| The Block RSS | `https://www.theblock.co/rss.xml` | none | free | 200, 20 items, newest 29 min old | ≈ 20 | title, link, pubDate, creator, categories, description (one-line summary) |
| Cointelegraph RSS | `https://cointelegraph.com/rss` | none | free | 200, 30 items, newest 39 min old | ≈ 18 | title, link, pubDate, creator, category, description, enclosure (image) |
| Decrypt RSS | `https://decrypt.co/feed` | none | free | 200, 39 items, newest 70 min old | ≈ 14 | title, link, pubDate, creator, category, description, image |
| Bitcoin Magazine RSS | `https://bitcoinmagazine.com/.rss/full/` | none | free | 200, 10 items, newest 43 min old | ≈ 14 | title, link, pubDate, categories, full content |
| The Defiant RSS | `https://thedefiant.io/api/feed` | none | free | 200, 100 items, newest 27 min old | ≈ 58 | title, link, pubDate, description, content, image |
| Hedera blog RSS | `https://hedera.com/blog/rss.xml` | none | free | 200, newest 2026-11-20 | ≈ 0.1 | Hedera ecosystem announcements |
| Blockworks feed | `https://blockworks.co/feed` | none | | 200 but **newest entry 2026-01-07** (stale) | | |
| CryptoSlate feed | `https://cryptoslate.com/feed/` | | | **403** | | |
| CryptoPanic API | `https://cryptopanic.com/api/<plan>/v2/posts/?auth_token=…` (plans "developer, growth, enterprise"); public RSS `/news/rss/` → **410 Gone** | **`auth_token` required** ("You must include your auth_token in all requests"); keyless call → 403 | Plans page shows Growth (weekly) $50/week (600 req/week, 10 req/s) and Growth $199/month (3,000 req/month); Enterprise from $899/month (push webhook, search). "Real-time news: Get updates as they break (except Free plan)". Developer-plan limits NOT FOUND on the page | page read in the built-in browser 14:28–14:29Z | | id, title, description, published_at, kind, source{title,domain,type}, original_url, instruments[] (code, price_in_usd…), votes{positive,negative,important…}, panic_score (some plans) |
| CoinDesk Data API (ex-CryptoCompare) news | `https://data-api.coindesk.com/news/v1/article/list`; `min-api.cryptocompare.com/data/v2/news/` | **key required**: both → 401 "API key required" | free-tier terms NOT FOUND | 401 | | |
| NewsAPI.org | `/v2/everything` | key required (401 `apiKeyMissing`) | Developer $0: "Articles have a 24 hour delay", "100 requests per day"; production plans $449 and $1749 per month (https://newsapi.org/pricing) | 401 | | unusable for trading at the free tier (24 h delay) |
| GDELT DOC API | `https://api.gdeltproject.org/api/v2/doc/doc?query=…&mode=artlist&format=json` | none | free | **429 four times** from this IP (14:27:58–14:32:58Z), message "Please limit requests to one every 5 seconds" | | |
| Bluesky (X alternative) | `GET https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=bitcoin&sort=latest` | none | free | 200 with posts; `public.api.bsky.app` search → 403; accounts `coindesk.com` and `coindesk.bsky.social` exist | | post uri, author handle, text, createdAt |
| Reddit JSON | `/r/CryptoCurrency/new.json` | | | returned an HTML page, not JSON | | |
| Messari | NOT CHECKED today | | | | | |

RSS reuse terms: NOT FOUND (searched: web search "CoinDesk RSS feed terms of use commercial display headlines attribution", 14:27Z — no page found that grants or limits use of the public feed).

## 7. On-chain events on Hedera an agent can react to (part D)

| Channel | Fact | Source / probe |
|---|---|---|
| Mirror node REST, public | Roots `https://mainnet.mirrornode.hedera.com`, `https://testnet.mirrornode.hedera.com`; "Public mainnet mirror node requests per second (RPS) are currently throttled at **50 per IP address** … no authentication is required"; the public mainnet node is "non-production"; for production it points to Hgraph or Validation Cloud | https://docs.hedera.com/operators/mirror-node/index.md (14:30:33Z) |
| Freshness | Newest transaction was 3.8 s old (mainnet) and 2.4 s old (testnet) when read; responses carry `cache-control: public, max-age=2`; blocks every ≈ 2.2–2.4 s | `/api/v1/transactions?limit=1&order=desc`, `/api/v1/blocks` (14:30:44Z) |
| Contract events (REST) | `/api/v1/contracts/{id}/results/logs` returns `address, bloom, contract_id, data, index, topics, block_hash, block_number, root_contract_id, timestamp, transaction_hash, transaction_index`. Filtering by `topic0` **requires a timestamp range with both gte and lte** (else HTTP 400 "Cannot search topics without a valid timestamp range") | mainnet probes 14:32:01–14:32:16Z |
| SaucerSwap V2 swaps | HBAR/USDC V2 pool `0.0.3964804` (id 9, fee 1500) emits the standard `Swap(address,address,int256,int256,uint160,uint128,int24)` event, topic0 `0xc42079f9…fbcca67`, 5 data words; 25 swaps (one full page) within the last hour, newest 6 s old | `/contracts/0.0.3964804/results/logs?topic0=…&timestamp=gte:…&timestamp=lte:…` (14:32:20Z); pool list `GET https://api.saucerswap.finance/v2/pools` (56 pools) |
| JSON-RPC WebSocket (push) | `wss://testnet.hashio.io/ws` and `wss://mainnet.hashio.io/ws` accept `eth_subscribe` `newHeads` (a head every ≈ 2 s) and `logs` filtered by contract address (mainnet subscription id returned for the Supra pull contract; on testnet a non-existent address was rejected "is not a valid contract") | node WebSocket test 14:31:09Z |
| JSON-RPC HTTP | `eth_getLogs` over the last 100 blocks on Hashio testnet returned `[]` (works); Hashio is "free public relay, development use only", "not intended for production traffic"; production relays listed: Hgraph, Linkpool, QuickNode, thirdweb (`https://295.rpc.thirdweb.com`, `https://296.rpc.thirdweb.com`), Validation Cloud | https://docs.hedera.com/operators/json-rpc/index.md, https://docs.hedera.com/evm/development/json-rpc.md |
| HCS topics (push) | gRPC subscription at `mainnet.mirrornode.hedera.com:443` / `testnet.mirrornode.hedera.com:443` ("The gRPC API requires TLS"); SDK `setMirrorNetwork(...)`. Both hosts answered HTTP/2 on the `ConsensusService/subscribeTopic` path (reachability only; a full subscription was not run) | docs above; curl `--http2` 14:32:51Z |
| HCS topics (poll) | `/api/v1/topics/{id}/messages` returns `chunk_info, consensus_timestamp, message, payer_account_id, running_hash, running_hash_version, sequence_number, topic_id`; newest message on an active testnet topic was 4.1 s old | testnet probe 14:32:51Z |
| SaucerSwap REST | keyless on both hosts; responses carry `x-ratelimit-limit` headers; documented limits above | probes 14:31:46–14:31:53Z |
| Webhooks / managed streams | **QuickNode**: Hedera mainnet and testnet relay, mirror node REST, "Webhooks for push notifications on addresses and events", "Start building for free" (Streams pricing for Hedera NOT FOUND). **Hgraph**: GraphQL API on every plan incl. free; "GraphQL subscriptions via WebSockets … Available on Developer plans and above". No Hedera-native webhook service found | https://www.quicknode.com/chains/hedera, https://docs.hgraph.com/faq (14:32:41Z) |

## 8. Which assets work on both networks with fresh, verifiable data

| Asset | Supra DORA pull, mainnet + testnet (verified on-chain today) | Chainlink push, mainnet | Chainlink push, testnet | Supra push fresh (both) |
|---|---|---|---|---|
| BTC | yes: BTC_USDT 0 (Premium), BTC_USD 18 (Standard) | yes | yes | no (stale) |
| ETH | yes: ETH_USDT 1, ETH_USD 19 | yes | yes | no |
| HBAR | yes: HBAR_USD 432 (Standard), HBAR_USDT 75 (Premium) | yes | yes | yes |
| SOL | yes: SOL_USDT 10 (Premium; SOL_USD 65 is "Deprecated") | yes | **no** | no |
| XRP | yes: XRP_USDT 14 (Premium) | yes | no | no |
| DOGE | yes: DOGE_USDT 3 (Premium) | yes | no | no |
| LINK | yes: LINK_USDT 2 (Premium) | yes | yes | no |
| BNB | yes: BNB_USDT 49 (Premium) | yes | no | no |
| SAUCE | SAUCE_wHBAR 425, "Under Supervision" (3–5 sources), in HBAR not USD; the pair named in Bonzo's exploit report | no | no | yes |
| USDC / USDT | yes (89, 48) | yes (24 h heartbeat) | yes (24 h heartbeat) | yes |

## Analysis (not from sources): recommendation

**One source for both jobs: Supra DORA pull, with Chainlink as the independent cross-check.**

1. **Settlement at an exact minute.** DORA publishes one signed round per second and the round id *is* the second (e.g. `round == 1796394816000` for 14:33:36Z). A market "BTC above X at 14:05:00 UTC" can therefore be settled by a contract rule that accepts only a proof whose BTC entry has `round == 1796393100000` exactly (or, if nobody captured that second, the earliest round after it within a short grace window, with a challenge period in which anyone can submit an earlier qualifying round). The contract calls `verifyOracleProofV2` on Supra's pull contract (mainnet `0x41AB…A181`, testnet `0x6bf7…D7C0`), so anyone can check the settlement on HashScan. Because DORA serves only the latest round, an off-chain keeper (the settlement agent) must fetch the proof during that second and keep it; proofs stay verifiable minutes later, so it can be submitted afterwards. Cost ≈ 390k gas ≈ 0.68 HBAR (≈ $0.03) per single-pair verification at today's gas price (389,982 × 174 tinybar, reading the `eth_gasPrice` of 1,740,000,000,000 weibar as 174 tinybar at 10^10 weibar per tinybar; how much of an unused gas limit Hedera refunds was not checked).
2. **Live price and charts.** Poll DORA server-side once per second (one multi-pair request), decode the proof off-chain and stream it to the browser; then the chart shows the very numbers the contract will verify. Backfill history before the recorder started from Coinbase 1-minute candles for the `_USD` pairs (or Binance for the `_USDT` pairs), which sat within 0.12 % of DORA in today's snapshot, and SaucerSwap's minutely HBAR history. Use the USDT or the USD pair consistently: BTC_USD and BTC_USDT differed by ≈ 0.06 %.
3. **Chainlink's role.** Its rounds are 2 to 37 minutes apart, so it cannot settle a 5-minute market, but it is a good "reacts to oracle prices" signal and a sanity bound: refuse to settle if DORA and the latest Chainlink round differ by more than a set percentage, which also covers the Supra-verifier failure seen in the Bonzo incident.
4. **Assets on both networks:** BTC, ETH, HBAR first (DORA + Chainlink on both networks); SOL, XRP, DOGE, LINK, BNB are verifiable through DORA on both networks but have no Chainlink cross-check on testnet (LINK does). Avoid SAUCE for minute markets (HBAR-denominated, "Under Supervision", exploited pair).
5. **Pyth** is out (officially unsupported on Hedera, key-gated); **Chainlink Data Streams** is deployed on Hedera but paid with no free tier.
6. **News:** primary = the keyless RSS set (CoinDesk, The Block, Cointelegraph, Decrypt, Bitcoin Magazine, The Defiant), polled every 30–60 s with conditional GET and de-duplicated by link; show headline + source + link rather than full text. Backup/enrichment = CryptoPanic (needs an account and `auth_token`; its tagged `instruments` and votes save classification work) or Bluesky search (keyless) for social signal. NewsAPI's free tier is unusable (24 h delay); GDELT rate-limited this IP.
7. **On-chain triggers:** Hashio WebSocket `eth_subscribe logs` for the app's own contracts and SaucerSwap V2 `Swap` events (dev only; move to QuickNode/Hgraph/Validation Cloud or a self-hosted relay for production), mirror node REST polling every ~2–3 s as the fallback, gRPC for HCS topics.

## Open unknowns

- DORA REST rate limits, uptime/SLA and terms for automated 1 Hz polling: NOT FOUND (searched Supra oracle docs pages listed above and `oracle-pull-example`).
- Whether `verifyOracleProofV2` in a real (state-changing) transaction rejects a proof older than the S-value already stored for that pair: only `eth_call` simulations were run; the stored mainnet value (14:16:48Z) was older than every proof tested.
- Whether every second always gets a round (6 consecutive seconds observed; gaps under load unknown).
- CryptoPanic "developer" plan price and limits; CoinDesk Data API free tier; CoinGecko keyless limits; RSS reuse terms.
- From a US-hosted server Binance may refuse (binance.us returned 451 here; api.binance.com and data-api.binance.vision answered from this machine). Not tested from a US region.
- Hgraph and QuickNode free-tier limits for Hedera subscriptions/webhooks.
