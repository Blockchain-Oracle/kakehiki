---
title: Agent identity (ERC-8004 / HCS-14), HCS decision audit trail, per-agent accounts and custody, leaderboard metrics — build research
last_verified: 2026-12-04
sources:
  - https://raw.githubusercontent.com/ethereum/ERCs/master/ERCS/erc-8004.md (+ gh api commit history of that file, 2026-12-04T14:16Z)
  - https://github.com/erc-8004/erc-8004-contracts (local clone refs/erc-8004-contracts @ b9e466c = upstream HEAD on 2026-12-04)
  - JSON-RPC https://testnet.hashio.io/api and https://mainnet.hashio.io/api (eth_getCode / eth_call / eth_getStorageAt / eth_gasPrice, 2026-12-04T14:15–14:17Z)
  - https://testnet.mirrornode.hedera.com and https://mainnet-public.mirrornode.hedera.com REST (probes 2026-12-04T14:15–14:20Z)
  - https://docs.hedera.com/llms-full.txt and llms.txt (fetched 2026-12-04T14:17Z)
  - https://docs.hedera.com/networks/fees.md ; /native/consensus/submit-message.md ; /native/consensus/create-topic.md ; /native/consensus/get-message ; /operators/mirror-node/index.md
  - https://docs.hedera.com/solutions/finance/hcs-audit-trail.md
  - https://docs.hedera.com/learn/core-concepts/keys.md ; /learn/core-concepts/accounts/auto-account-creation.md ; /learn/core-concepts/high-volume-entity-creation.md ; /learn/core-concepts/accounts/hiero-hooks.md
  - https://docs.hedera.com/native/accounts/create.md ; /native/accounts/approve-allowance.md ; /native/accounts/transfer.md ; /native/tutorials/advanced/hsm-signing/aws-kms
  - https://raw.githubusercontent.com/hiero-ledger/hiero-improvement-proposals/main/HIP/hip-336.md and hip-1195.md
  - https://github.com/hiero-ledger/hiero-consensus-specifications (refs clone @ ae4af42 = upstream HEAD 2026-09-23)
  - https://github.com/hashgraph-online/standards-sdk (refs clone @ 04f97c8 = upstream HEAD 2026-10-19)
  - https://github.com/hashgraph/hedera-agent-kit-js (refs clone @ 81bd43a = upstream HEAD 2026-11-04; issue #1190, PR #1191)
  - npm registry (npm view, 2026-12-04T14:14Z)
  - https://hedera.com/agent-accounts.md ; https://hedera.com/blog/introducing-hedera-agent-accounts.md ; other hedera.com/blog/*.md posts listed in §2.5
  - https://genfinity.io/2026/12/02/hedera-november-2026-intelligence-report/ (secondary)
  - https://hol.org/registry/api/v1/stats and /register/additional-registries (probes 2026-12-04T14:18Z) ; https://hol.org/blog/erc-8004-trustless-agent-registry
  - https://github.com/hedera-dev/tutorial-hsm-signing ; https://github.com/hashgraph/hedera-wallet-connect (README via gh api)
  - https://docs.polymarket.com/api-reference/boards/get-the-trader-leaderboard.md
  - https://stats-data.hyperliquid.xyz/Mainnet/leaderboard (curl 2026-12-04)
  - https://github.com/recallnet/js-recall (gh api, files cited in §5)
  - https://news.bitcoin.com/6-bots-with-real-money-hyperliquid-hosts-first-ever-ai-trading-showdown (secondary)
  - https://www.forecastbench.org/leaderboards/
---

# 04 — Agent identity, HCS audit trail, agent accounts and custody, leaderboard

What this is: verified facts (2026-12-04) for building user-created AI trading agents on Hedera testnet and mainnet,
each with an on-chain identity (name + profile picture), its own account and spending limits, an HCS decision log and a
public leaderboard. Read it before writing the identity, audit, account or leaderboard code. Facts first; every
opinion is under a heading marked **Analysis**. Background files this builds on (not repeated here):
[../../03-agent-payments-and-identity/erc-8004.md](../../03-agent-payments-and-identity/erc-8004.md),
[../../03-agent-payments-and-identity/hcs-14-and-hcs-standards.md](../../03-agent-payments-and-identity/hcs-14-and-hcs-standards.md),
[../../03-agent-payments-and-identity/ledger-and-audit-trail-on-hcs.md](../../03-agent-payments-and-identity/ledger-and-audit-trail-on-hcs.md),
[../../02-hedera-agent-tooling/hedera-agent-kit-js.md](../../02-hedera-agent-tooling/hedera-agent-kit-js.md),
[../../02-hedera-agent-tooling/agent-kit-plugins.md](../../02-hedera-agent-tooling/agent-kit-plugins.md).

The Hedera prize lines these serve ("🧠 Smartest DeFi Agent", Extra points, verbatim from
[../../00-hackathon/tracks-and-prizes-verbatim.md](../../00-hackathon/tracks-and-prizes-verbatim.md)):
"Guardrails like spending limits or human approval for large moves" · "Useful decision audit trail on HCS" ·
"Multiple agents coordinating or competing" · "On-chain agent identity using ERC-8004 or HCS-14".

---

## 1. ERC-8004 ("Trustless Agents") on Hedera

### 1.1 Spec status and format (primary: EIP text and its git history)

| Fact | Value | Source |
|---|---|---|
| Status today | `status: Draft` | EIP header, fetched 2026-12-04 |
| Status history | Moved to **Review** on 2025-10-08 (commit `cb7ae28` "Move to Review"); back to **Draft** in commit `503591a` (2026-01-25, "Updates from community feedback"). 7 commits touch the file; the last is 2026-01-25 | `gh api repos/ethereum/ERCs/commits?path=ERCS/erc-8004.md`; status line read at each commit |
| What `503591a` changed | `endpoints` → `services`; `agentURI` may be a base64 `data:` URI "for fully on-chain metadata" | diff of `503591a` |
| Registration file type tag | `"type": "https://eips.ethereum.org/EIPS/eip-8004#registration-v1"` | EIP "Agent URI and Agent Registration File" |
| **Where the profile picture goes** | Top-level `"image"` field of the registration file (EIP example: `"image": "https://example.com/agentimage.png"`), alongside `name`, `description`, `services`, `x402Support`, `active`, `registrations`, `supportedTrust` | EIP |
| Name on chain | Only the `agentURI` (tokenURI) and optional `MetadataEntry {metadataKey, metadataValue}` are on chain; `name`/`image` live in the registration file unless the URI is a `data:` URI | EIP; `IdentityRegistryUpgradeable.sol` |
| Reserved key `agentWallet` | "represents the address where the agent receives payments and is initially set to the owner's address"; changed with `setAgentWallet(agentId, newWallet, deadline, signature)` | EIP |
| Reputation rule | "The feedback submitter MUST NOT be the agent owner or an approved operator for *agentId*." | EIP |

Full function list and the feedback-file format: [erc-8004.md §2–4](../../03-agent-payments-and-identity/erc-8004.md).

### 1.2 Hedera testnet (chain 296): live state checked today

Calls: `eth_getCode`, `eth_getStorageAt(…, 0x3608…2bbc)` (ERC-1967 implementation slot), `eth_call` on
`https://testnet.hashio.io/api`, 2026-12-04T14:15–14:17Z.

| Registry (vanity proxy) | Code | Implementation (ERC-1967 slot) | `getVersion()` | Other reads |
|---|---|---|---|---|
| Identity `0x8004A818BFB912233c491871b3d84c89A494BD9e` (= `0.0.7919997`) | 130 bytes (proxy) | `0x7274e874ca62410a93bd8bf61c69d8045e399c02` | `2.0.0` | `name()` = `AgentIdentity`, `symbol()` = `AGENT`; `totalSupply()` reverts (not enumerable) |
| Reputation `0x8004B663056A597Dffe9eCcC1965A193B7388713` | 130 bytes | `0x16e0fa7f7c56b9a767e34b192b51f921be31da34` | `2.0.0` | — |
| **Validation `0x8004Cb1BF31DAf7788923b405b754f57acEB4272`** | 130 bytes | `0xdb31f5d9167f8ebc8b30fbbf814c4d297c2d7f99` | `2.0.0` | Address from `VANITY_DEPLOYMENT_GUIDE.md`; **not** listed in the contracts README for any chain, but deployed and upgraded on Hedera testnet |

Usage on Hedera testnet (mirror node and `ownerOf` binary search, 2026-12-04T14:16Z):

- `ownerOf(n)` succeeds for n = 0…251 and reverts at 252 → **252 agent NFTs** minted on the testnet IdentityRegistry.
- Activity today: `register(string)` (selector `0xf2c298be`) calls at 08:39Z, 12:39Z; `setAgentURI` (`0x0af28bd3`) and `URIUpdated` / ERC-4906 `MetadataUpdate` logs up to 14:05:17Z. Agent 251's tokenURI is a `data:application/json;base64,…` registration file with `"type":"https://eips.ethereum.org/EIPS/eip-8004#registration-v1"`.
- Measured cost of one `register(string)` with an https URI: tx `0.0.7314364-1796387987-618284577` (EVM hash `0x993afb9a…f919a5`), gas used 177,924 of 202,018, `charged_tx_fee` 31,492,548 tinybar = **0.315 HBAR ≈ $0.015** at the mirror exchange rate ($0.04869/HBAR). Calls with large `data:` URIs used 400k–1.25M gas.
- Gas price: `eth_gasPrice` = 1,830,000,000,000 weibar (testnet), 1,740,000,000,000 (mainnet); fee table "Gas $0.0000000852" per unit (https://docs.hedera.com/networks/fees.md, Extras).
- Topic filter caveat: mirror `…/results/logs?topic0=…` refuses without a timestamp range: "Timestamp range by the lower and upper bounds must be positive and within 7d".

### 1.3 Hedera mainnet (chain 295)

`eth_getCode` on `https://mainnet.hashio.io/api`, 2026-12-04T14:15Z (`eth_chainId` = `0x127`):

| Address | Mainnet code |
|---|---|
| Identity `0x8004A169…a432`, Reputation `0x8004BAa1…9b63` (mainnet-class vanity) | empty |
| Testnet-class vanity `0x8004A818…`, `0x8004B663…`, `0x8004Cb1B…` | empty |
| SAFE Singleton Factory `0x914d7Fec6aaC8cd542e72Bca78B30650d45643d7` (the factory the vanity deployment needs) | **empty** (present on testnet: 69 bytes) |
| `MinimalUUPS` placeholder `0xd53dE688e0b0ad436FBdbDa00036832FF6499234` | empty (testnet: 2,188 bytes) |
| Arachnid deterministic-deployment proxy `0x4e59b44847b379578588920cA78FbF26c0B4956C` | present (69 bytes) |

So **no canonical ERC-8004 registry exists on Hedera mainnet today**. The upstream `hardhat.config.ts` already defines
a `hedera` network (`https://mainnet.hashio.io/api`) and chain 295 explorer settings, but no deployment has been made.

What a vanity deployment on Hedera mainnet would take (from `VANITY_DEPLOYMENT_GUIDE.md` and
`contracts/MinimalUUPS*.sol`):

1. Deploy the SAFE Singleton Factory "using a pre-signed transaction" (absent on Hedera mainnet).
2. CREATE2 the `MinimalUUPS` placeholder and three proxies; the placeholder hard-codes the owner:
   `__Ownable_init(address(0x547289319C3e6aedB179C0b8e8aF0B5ACd062603))` (`MinimalUUPSMainnet.sol` line 25).
3. Upgrade each proxy with "pre-signed upgrade transactions" that "Requires: `OWNER_PRIVATE_KEY`" — i.e. the ERC-8004 maintainers' key.

Consequence (fact from the code): only the ERC-8004 maintainers can produce the canonical `0x8004…` registries on
Hedera mainnet. A third party can deploy the same `IdentityRegistryUpgradeable` / `ReputationRegistryUpgradeable`
source (Solidity 0.8.24, Hardhat 3, in `contracts/`) at its own address; it would be spec-shaped but not the singleton
that explorers and the HOL broker index.

### 1.4 Who supports ERC-8004 on Hedera

| Party | Support found | Source |
|---|---|---|
| Hedera docs | **None.** No match for `erc-8004`, `eip-8004`, `trustless agents` in the full docs dump | `grep` of https://docs.hedera.com/llms-full.txt (4.9 MB, fetched 14:17Z) |
| Hedera Agent Kit | **None.** No `8004` in the repo; only issue #466 (closed, "research AI Lab potential features") matched a search | `grep -rIl 8004` over refs clone; `gh api search/issues` |
| Hedera blog | Only a passing mention: Hello Future Ascension winner "Built on Hedera with EIP-8004" (post 2026-01-09). The Agent Accounts, Agent Kit v4, "identity in the agentic era" and "leading the charge in agentic AI" posts do not mention ERC-8004 or HCS-14 | hedera.com/blog/*.md fetched 14:20Z |
| Hedera's own tutorial | `hedera-dev/tutorial-a2a-x402-trustless-agent` uses an older interface and non-vanity addresses | [erc-8004.md §6](../../03-agent-payments-and-identity/erc-8004.md) |
| HOL Registry Broker | Can publish to ERC-8004 on arbitrum-sepolia, base, bsc, ethereum, … — **no Hedera network** (unchanged at 14:18Z) | `/register/additional-registries` |
| SDKs | `agent0-sdk` 1.7.1 (2026-03-16), `erc-8004-js` 2.0.1 (2026-01-07) — generic EVM; work against Hedera's JSON-RPC given addresses | npm view 14:14Z |

---

## 2. HCS-14 (Universal Agent ID) and the HOL standards around it

### 2.1 Status (spec headers, repo HEAD `ae4af42`, 2026-09-23 = upstream HEAD today)

| Standard | Title | Status | Role for this product |
|---|---|---|---|
| HCS-14 | "Universal Agent ID Standard" | **Draft**, "Last-Call-Ends: (TBD)" | The agent's ID string (`uaid:aid:…` or `uaid:did:…`) |
| HCS-11 | "Profile Standard" / "Profile Metadata" | Draft, v1.1 | The profile JSON (name, bio, **`profileImage`**, `uaid`, topic IDs); pointed to by the account memo `hcs-11:<HRL>` |
| HCS-10 | "OpenConvAI … AI Agent Communication on HCS" | Draft | Inbound/outbound topics; outbound = "Public record of an agent's actions", "Has submit key (only agent can write)" |
| HCS-2 | "Topic Registries" | Published | Indexed registry topic (`hcs-2:0:0`) — e.g. a season roster of agents |
| HCS-1 | "File Management" | Published | Files (the profile picture) stored as chunked messages, referenced `hcs://1/<topicId>` |
| HCS-5 | "Hashinals" | (no status line in file) | HTS NFTs whose metadata is an HCS-1 HRL |

Details of identifier syntax, HCS-10 memos and Registry Broker: [hcs-14-and-hcs-standards.md](../../03-agent-payments-and-identity/hcs-14-and-hcs-standards.md).

### 2.2 Profile picture handling

- HCS-11 field: `"profileImage": "hcs://1/0.0.12345"` (spec example); the SDK writes `profileImage: \`hcs://1/${pfpTopicId}\`` (`src/hcs-10/sdk.ts` line 700).
- SDK builder: `AgentBuilder.setProfilePicture(pfpBuffer: Buffer, pfpFileName: string)` and `setExistingProfilePicture(pfpTopicId)` (`src/hcs-11/agent-builder.ts` lines 133–141); `HCS10Client.inscribePfp(buffer, fileName)` → `HCS11Client.inscribeImage(...)` (`src/hcs-10/sdk.ts` ~line 590, `src/hcs-11/client.ts` line 525).
- **The inscription is done by a third-party service.** `inscribeImage` → `inscribe()` → `@kiloscribe/inscription-sdk` (`InscriptionSDK.createWithAuth({ type: 'server', accountId, privateKey, network })` or an `apiKey`) (`src/inscribe/inscriber.ts` lines 240–262). The packaged inscription SDK talks to `https://kiloscribe.com` and `https://v2-api.tier.bot/api` (strings in `@kiloscribe/inscription-sdk` 2.0.9 `dist`). Reading uses the CDN `https://kiloscribe.com/api/inscription-cdn/<topicId>?network=…` (`src/hcs-11/client.ts` line 1069). A probe of that CDN on 2026-12-04 timed out (mainnet) / returned 400 (an ID on testnet) — availability NOT VERIFIED.
- Doing HCS-1 without the service (spec rules, `docs/standards/hcs-1.md`): topic memo `<sha256>:<algo>:<encoding>` e.g. `…:zstd:base64`; "a valid HCS-1 Topic includes a SHA-256 hash of the file … in its memo, a submit key, and no admin key"; compress with zstd, base64, split into chunks "no greater than 1024 bytes", each message `{"o": <index>, "c": "<chunk>"}`, first chunk prefixed `data:[mimeType];base64,`; readers sort by `o`, concatenate, decompress, check the memo hash.

### 2.3 SDK facts (npm view 2026-12-04T14:14Z; source at upstream HEAD)

| Item | Value |
|---|---|
| Package | `@hashgraphonline/standards-sdk` = `@hol-org/standards-sdk` **0.1.192** (2026-10-19); upstream last commit `04f97c8` 2026-10-19 |
| Ledger SDK it uses | `@hashgraph/sdk ^2.78.0` (not `@hiero-ledger/sdk`, which Agent Kit v4 needs) plus `@kiloscribe/inscription-sdk 2.0.10-canary.9`, `@hashgraph/hedera-wallet-connect ^2.0.4`, `viem`, `ethers`; peers `@hiero-did-sdk/resolver`, `@hiero-did-sdk/registrar ^0.1.8` |
| HCS-14 API | `createUaid({registry,name,version,protocol,nativeId,skills})` (local hash, nothing published); `HCS14Client.createDidWithUaid({ issue: { method: 'hedera', client }, proto: 'hcs-10' })` issues a `did:hedera` and wraps it as a UAID (`demo/hcs-14/hiero-issue-and-uaid.ts`); CAIP helpers `toHederaCaip10`, `toEip155Caip10` (`src/hcs-14/caip.ts`) |
| Agent creation | `HCS10Client.createAndRegisterAgent(...)`; creates an account with "default: 50" HBAR initial balance if none is supplied; guarded registry base URL defaults to `https://moonscape.tech` (HTTP 200 today) |

### 2.4 Live registries and explorers (probed 2026-12-04T14:18Z)

| Place | State |
|---|---|
| HOL Registry Broker `https://hol.org/registry/api/v1/stats` | `totalAgents` 249,190; `erc-8004` 70,896; `hashgraph-online` 383; `hol` 33; `openconvai` 2 |
| `https://hol.org/registry` (web UI) | HTTP 403 to curl (Cloudflare), not bypassed |
| `https://moonscape.tech` (SDK's default HCS-10 guarded registry) | HTTP 200 |
| HashScan | Shows accounts (memo `hcs-11:…`), topics and messages; no ERC-8004- or HCS-14-specific view found |
| 8004scan.io | Hedera not visible on its homepage (see [erc-8004.md §7](../../03-agent-payments-and-identity/erc-8004.md)) |

### 2.5 What Hedera and HOL say

- Hedera's prize text accepts either: "On-chain agent identity using ERC-8004 or HCS-14" (both Hedera prizes). No judge or Hedera post found that prefers one (searched: the hedera.com blog posts `identity-in-the-agentic-era` 2026-06-09, `hedera-leading-the-charge-in-agentic-ai` 2025-07-08, `hedera-agent-kit-v4-policies-modular-packages-and-plugin-updates` 2026-05-18, `introducing-hedera-agent-accounts` 2026-10-08; docs llms-full; post sitemap filtered for identity/agent/8004/hcs).
- Hedera's identity post asks for "accountable identities, verifiable authority, and auditable decision trails" for agents (`identity-in-the-agentic-era.md` line 74) without naming a standard.
- HOL (2026-01-05, https://hol.org/blog/erc-8004-trustless-agent-registry) describes a "dual-identity" model: the HCS-10 UAID "For discovering, addressing, and messaging the agent", the ERC-8004 registration "For verifying ownership and checking reputation"; its ERC-8004 examples use Base / Base Sepolia, not Hedera.
- HCS-14 spec, ERC-8004 alignment: "For EVM addresses, `nativeId` should use CAIP‑10 account identifiers `eip155:<chainId>:<address>`" and ERC-8004 registries may "act as authoritative sources for state, reputation, or discovery".

### 2.6 Analysis (not from sources): ERC-8004 vs HCS-14 for this product

| Need | ERC-8004 on Hedera | HCS-14 + HCS-11 (+ HCS-1 picture) |
|---|---|---|
| Works on testnet **and** mainnet now | Testnet only (canonical); mainnet needs our own non-canonical deployment | Yes on both; needs only an account, topics, a memo |
| Name + profile picture on chain | `name`/`image` in the registration file; fully on chain only via a `data:` URI (large gas: 0.4–1.25M) | `display_name` + `profileImage: hcs://1/<topic>` — the picture itself lives on HCS |
| Ownership transfer / NFT semantics | Yes (ERC-721) | No token; ownership = account key |
| Reputation from leaderboard results | Reputation Registry `giveFeedback` (platform may post if it is not owner/operator) | Not defined by HCS-14 ("does not encode reputation") |
| Native to judges' ecosystem / Agent Kit | Not in Hedera docs or Agent Kit | HOL standards; Agent Kit ships `HolAuditTrailHook` (HCS-2) |
| Third-party dependencies | None beyond JSON-RPC | Kiloscribe only if the SDK inscriber is used; avoidable by writing HCS-1 ourselves |
| Cost per agent | ≈ $0.015 register (https URI) | account memo $0.00022 + HCS-1 picture (≈ 20–40 messages) + profile topic ≈ $0.04–0.06 (estimate from §3.2 fees) |

Recommendation (analysis): **ship both, layered, with HCS-14/HCS-11 as the primary identity** because it is the only
one that works identically on testnet and mainnet today and keeps the picture on Hedera. Concretely: every agent gets
an HCS-11 profile (type `1`, AI agent) with `uaid`, `display_name`, `bio`, `profileImage: hcs://1/<topic>` and
`outboundTopicId` = its decision-log topic; the account memo points at it. On testnet, additionally register the agent
in the canonical ERC-8004 IdentityRegistry `0x8004A818…` (owner = the user's EVM address, `agentWallet` = the agent
account's EVM address, `image` = an https URL served by the app with the HCS-1 HRL kept in the profile), and let the
platform post season results to the ReputationRegistry. On mainnet, either skip ERC-8004 and say so in the UI, or deploy
the reference contracts ourselves and label them "non-canonical" — the first is the honest default. A judge sees one
agent card with a picture, a UAID, a HashScan link and (on testnet) an ERC-8004 agentId.

---

## 3. HCS decision audit trail

### 3.1 Mechanics (docs, fetched 2026-12-04)

| Fact | Value | Source |
|---|---|---|
| Message size | "Max size of an HCS message: 1024 bytes (1 kb)." | /native/consensus/submit-message.md |
| Chunking | SDK splits larger payloads: max chunks "default value is **20 chunks**", chunk size default "1024 bytes"; `setMaxChunks`, `setChunkSize` (each chunk is its own transaction) | same |
| Submit key | "Access control for submitMessage. No access control will be performed specified, allowing all message submissions." "The `submitKey` is required to sign the transaction for a private topic." | /create-topic.md, /submit-message.md |
| Admin key | "If no **Admin Key** is specified, the topic is immutable." | /create-topic.md |
| Memo | "short publicly visible memo. (100 bytes)" | same |
| Receipt | "include the topic's updated sequence number and topic running hash" | /submit-message.md |
| Ordering guarantees | "Every message gets a **sequence number**, a **consensus timestamp** and a **running hash** from the network. A missing message shows up as a gap; an edited one cannot exist." | /solutions/finance/hcs-audit-trail.md |
| Finality | "3 to 5 seconds" | /evm/overview/evm-on-hedera-explained |
| Mirror lag | "The mirror node ingests blocks asynchronously a few seconds after consensus" | /native/accounts/get-balance; tutorials wait "~5 seconds" or `delay(10000)` before reading |
| Streaming | `new TopicMessageQuery().setTopicId(id).subscribe(client, onNext)` over the mirror gRPC endpoint (`testnet.mirrornode.hedera.com:443`, `mainnet.mirrornode.hedera.com:443`, TLS required) | /native/consensus/get-message; /operators/mirror-node/index.md |
| REST | `GET /api/v1/topics/{id}/messages?limit=&order=&sequencenumber=&timestamp=&encoding=`; `/topics/{id}/messages/{seq}`; `/topics/messages/{consensusTimestamp}` (used in probes today) | [ledger-and-audit-trail-on-hcs.md §7](../../03-agent-payments-and-identity/ledger-and-audit-trail-on-hcs.md) |
| Public mirror rate limit | "Public mainnet mirror node requests per second (RPS) are currently throttled at **50 per IP address**." The docs call it "non-production" and point to Hgraph / Validation Cloud for production. Testnet limit: NOT FOUND (searched the same page and llms-full) | /operators/mirror-node/index.md |
| REST hostnames | Docs: `https://mainnet.mirrornode.hedera.com`; `https://mainnet-public.mirrornode.hedera.com` also answered 200 today | same; probes |

### 3.2 Cost: fee table vs what the network charged today

Fee table (https://docs.hedera.com/networks/fees.md, "low-end estimate", HIP-1261 base + extras): `ConsensusCreateTopic`
$0.01; `ConsensusSubmitMessage` $0.0008; extras `Keys` $0.01, `Signatures` $0.00001,
`ConsensusSubmitMessageWithoutCustomFeeBytes` $0.00000068. The submit-message page still says "baseline $0.0001 USD".

Measured from the mirror node (`/transactions?transactiontype=…&result=success`, 2026-12-04T14:19Z, rate $0.048719/HBAR mainnet):

| Transaction | Mainnet charged (USD) | Testnet charged (USD) |
|---|---|---|
| `CONSENSUSSUBMITMESSAGE` (100 latest) | p10 $0.000170 · median $0.000276 · p90 $0.000734 · max $0.000798 | $0.000246–$0.000276 (8 latest) |
| — by size (mainnet sample) | 13 bytes → $0.000170; 111–256 bytes → $0.000276–0.000277 | |
| `CONSENSUSCREATETOPIC` | $0.0197–$0.0304 | $0.02–$0.03 |
| `CRYPTOCREATEACCOUNT` | $0.05–$0.07 | $0.05 (some 0 = child/auto records) |
| `CRYPTOAPPROVEALLOWANCE` | $0.05 | $0.05 |

So a ≤1 KB audit message costs **≤ $0.0008**, typically ~$0.0003.

### 3.3 Reference designs that exist

| Design | Record contents | Source |
|---|---|---|
| Hedera finance template "HCS Audit Trail" (`hedera-dev/hedera-finance-templates#templates/hcs-audit-trail`) | JSON with **fixed key order** `v, event, token, account, amount, tx, result, reason, authority, evidence, prev`; `tx` is `null` for "a decision" that never reaches the ledger; `evidence` = SHA-256 of a document hashed in the browser; `prev` = SHA-256 of the previous entry's bytes (hash chain). Topic has a submit key (+ admin key to authorise more publishers). Publishing is a serialized queue: "`prev` is read when an entry is published", "A submission keeps one transaction id across retries", "Nothing discards a queued entry". Verifier checks "no sequence gaps, an unbroken hash chain, every referenced transaction real with the logged result" | https://docs.hedera.com/solutions/finance/hcs-audit-trail.md |
| Agent Kit `HcsAuditTrailHook` | Free-text line per tool run: tool, params, transaction ID/status, token/topic/schedule/account IDs. AUTONOMOUS and CUSTOM_EXECUTE_TX only; errors only `console.error` | [hedera-agent-kit-js.md §5](../../02-hedera-agent-tooling/hedera-agent-kit-js.md); [ledger…md §4](../../03-agent-payments-and-identity/ledger-and-audit-trail-on-hcs.md) |
| Agent Kit `HolAuditTrailHook` | `{type:'hedera-agent-kit:audit-entry', version:'1.0', source, timestamp, tool, params, result:{raw,message}}` stored as HCS-1 file, indexed by HCS-2 `register` in a `hcs-2:0:0` session topic | same |
| HCS-10 outbound topic | Memo `hcs-10:0:{ttl}:1`; "Public record of an agent's actions"; submit key = agent | HCS-10 spec |
| Batch-anchor tutorial | Merkle root of many off-chain records anchored in one message | /native/tutorials/consensus/batch-anchor-verify.md |
| Hedera Agent Accounts (announced) | "Every policy, transaction, and agent action is preserved on Hedera's Consensus Service" | hedera.com/blog/introducing-hedera-agent-accounts |

Neither Agent Kit hook records the *reasoning*, the inputs, the model or guardrail outcomes — they log tool calls.

### 3.4 Analysis (not from sources): audit-trail design for this product

- **One topic per agent**, created at agent birth, submit key = the agent's signing key (only that agent can write), **no admin key** (immutable) or an admin key held by the platform if publishers must be rotated; memo `hcs-10:0:0:1` so it doubles as the HCS-10 outbound topic named in the agent's HCS-11 profile. One **season roster topic** (HCS-2 indexed, `hcs-2:0:0`) registers each agent's UAID and topic IDs.
- **Two records per decision**, both < 1 KB, fixed key order, hash-chained like the finance template:
  1. `decision` — written *before* acting, so blocked and "hold" decisions are logged too: `v`, `agent` (UAID or `0.0.x`), `n` (agent-local counter), `ts`, `market` (market/contract id + side), `action` (`buy_yes|buy_no|swap|hold|…`), `size`, `px` (quoted odds/price), `inputs` (SHA-256 of the exact prompt + data snapshot), `feeds` (oracle ids with round/publishTime), `model` (provider/model id/version, temperature), `why` (≤ 200-char rationale) + `why_h` (SHA-256 of full reasoning kept in the browsable memory store), `checks` (each guardrail: name, limit, value, pass/fail), `prev`.
  2. `execution` — written after the tx: `ref` (decision `n`), `tx` (Hedera transaction ID), `status`, `fill`, `fee`, `prev`.
- Queue + same transaction ID on retries, exactly as the finance template, so a crash cannot drop or duplicate a record.
- UI reads per-agent topics from the mirror REST API (server-side cache; 50 rps/IP on mainnet public mirror) and live-tails with `TopicMessageQuery` on the server, pushing to the browser; each row links to HashScan `…/topic/<id>` and `…/transaction/<id>`, and a "verify" button re-hashes the chain in the browser.
- Cost: 2 × ≤ $0.0008 per decision → 1,000 decisions ≤ $1.60 (≈ $0.55 at today's median).

---

## 4. Accounts for user-created agents, custody and user control

### 4.1 Creating an account per agent

| Fact | Value | Source |
|---|---|---|
| Fee | `CryptoCreate` $0.05 (table); measured $0.05–$0.07 mainnet today. "The sender also pays the `maxAutoAssociations` fee and the rent for the first auto-renewal period." | fees.md; /native/accounts/create.md; mirror probe |
| Key type | "**ECDSA secp256k1 is the recommended key type for all new accounts and applications on Hedera.**" Ed25519 "Supported, not recommended for new development", has no EVM address | /learn/core-concepts/keys.md |
| EVM address | Set at creation with `setECDSAKeyWithAlias()`; "permanently bound to the original ECDSA public key and does not change when the key is rotated. If your operational model requires key rotation, use `setKeyWithoutAlias()`" | same |
| Agent Kit constraint | "the agent kit's built-in EVM/ERC tools currently require an ECDSA operator key" | Agent Kit README |
| Key structures | Simple key; **Key List** ("All keys … are required"); **Threshold Key** (e.g. 1/3: "One out of the three keys … is required") | /learn/core-concepts/keys.md; SDK pages /native/keys/threshold-key.md, key-list.md |
| Hollow accounts | Sending HBAR/HTS to an EVM address auto-creates an account; "The **payer** of the transfer covers both the token transfer fee and the account creation fee"; "A hollow account has an account number and alias but no key. It can receive tokens, but it cannot send tokens or modify account properties until it is a complete account" (completed when the matching ECDSA key signs as fee payer); auto-created accounts get unlimited (`-1`) automatic token associations | /learn/core-concepts/accounts/auto-account-creation.md; /native/accounts/create.md |
| Bulk creation | HIP-1313 `high_volume = true` gives separate throttle capacity with variable pricing ("can be significantly higher than the standard fees") | /learn/core-concepts/high-volume-entity-creation.md |
| Balance reads | `AccountBalanceQuery` "stopped working with consensus node release v0.77"; use `MirrorNodeAccountBalanceQuery` / mirror REST | /native/tutorials/getting-started/auto-create-accounts; /native/accounts/get-balance |

### 4.2 Holding keys server-side

| Option | What exists | Source |
|---|---|---|
| Cloud KMS / HSM | Hedera docs tutorial "Sign Hedera Transactions with AWS KMS" — "Use an AWS KMS ECC_SECG_P256K1 key to sign Hedera transactions without exposing private keys" (Java, JS, Go, Rust, C++, Swift). Repo `hedera-dev/tutorial-hsm-signing`: AWS KMS, Azure Key Vault (Premium, secp256k1), Google Cloud HSM; flow = create key in KMS → fetch public key → create Hedera account with it → custom signer sends bytes to KMS | https://docs.hedera.com/native/tutorials/advanced/hsm-signing/aws-kms ; repo README (pushed 2025-12-16) |
| Custodian services | "Hedera Custodians Library" — Fireblocks or DFNS custodial wallet services | https://docs.hedera.com/solutions/tools/custodians-library.md (title only read) |
| Agent Kit hook-in | `AgentMode.CUSTOM_EXECUTE_TX` + a `TransactionStrategy`: "Synchronous delegated signing (via TEE, MPC, API)"; examples name "Fireblocks, Web3Auth, or AWS KMS"; reference `RemoteTeeSigningStrategy` | `HAK:docs/TRANSACTION_MODES.md` lines 15, 93–145 |
| KMS key + EVM address at creation | "JavaScript, Java, Python, and Go accept either a public or a private ECDSA key … Pass a public key when the private key is held externally (a hardware wallet, HSM, or another party); the create transaction must still be signed by the corresponding private key." Manual path: `setKeyWithoutAlias(key)` + `setAlias(publicKey.toEvmAddress())` (HIP-583 pattern) | https://docs.hedera.com/native/accounts/create.md |

### 4.3 User control from their own wallet

**HIP-336 allowances** (status Final, released v0.25.0):

- Owner signs `AccountAllowanceApproveTransaction` granting a **spender** an HBAR / fungible-token / NFT allowance; the spender moves funds with `TransferTransaction.addApprovedHbarTransfer(owner, amount)` / `addApprovedTokenTransfer(...)`; "The allowance spender must pay the fee for the transaction." (/native/accounts/approve-allowance.md, /native/accounts/transfer.md)
- Limits: "Each owner account is limited to granting 100 allowances"; at most 20 approvals per transaction; to decrease, set the new amount ("If the spender account was authorized to spend 25 HBAR and the owner wants to modify their allowance to 5 HBAR, the owner would submit…"); allowances raise the owner's auto-renew fee. Fee $0.05 (table and measured).
- Agent Kit tools exist for both sides: `approve_hbar_allowance_tool`, `approve_token_allowance_tool`, `transfer_hbar_with_allowance_tool`, `transfer_fungible_token_with_allowance_tool`, `delete_hbar_allowance_tool` ([hedera-agent-kit-js.md §3](../../02-hedera-agent-tooling/hedera-agent-kit-js.md)).
- Wallet signing from a dApp: `hedera_signAndExecuteTransaction` and `hedera_signTransaction` ("collect a signature from a wallet without immediately executing … combined with additional signatures") in `@hashgraph/hedera-wallet-connect` (README; npm 2.1.3, 2026-04-14).
- HIP-336 caps a **total**; it has no daily or per-transaction limit and no recipient allowlist.

**HIP-1195 hooks** ("Hiero hooks and an application to allowances", status **Approved**, updated 2025-10-03): the docs describe an `ACCOUNT_ALLOWANCE_HOOK` as "a programmable replacement for traditional ERC-style allowances" (/learn/core-concepts/accounts/hiero-hooks.md). But a mirror-node release note says "Due to the unclear availability of hooks in consensus nodes, a decision was made to disable the hooks functionality in mirror node … there is no hook data on mainnet", and `GET /api/v1/accounts/0.0.2/hooks` returns **404** on both testnet and mainnet mirrors today. Not usable for this build (evidence: those two checks).

### 4.4 Hedera Agent Accounts (Hedera's own answer to this exact problem)

| Fact | Source |
|---|---|
| "programmable, non-custodial spending accounts"; rules "a total spend limit, a daily cap, a per-transaction maximum, and an allowlist of recipients and merchants … written to a smart contract"; "The agent does not hold a balance. It sends spend requests to the smart contract"; "Every policy, transaction, and agent action is preserved on Hedera's Consensus Service"; backed by "Agentic Payment Services (an MCP server, REST API, and relayer)" | blog, published 2026-10-08 |
| Roadmap: "coming to testnet in Q4 2026 for limited partner validation … Public testnet access follows in Q1 2027, with mainnet availability targeted for Q2 2027" | same |
| Product page (modified 2026-10-16): "Set allowances directly from your own wallet. Spend rules are governed by smart contracts that only you can configure"; "Everyday traders … hard spending limits and 2FA approvals before anything large moves"; access is an "Early Access Form" | https://hedera.com/agent-accounts.md |
| Early access opened: "Hedera opened early access to Agent Accounts on November 24." (Genfinity, 2 Dec 2026, secondary); the same article embeds a Hedera X post dated 19 Nov 2026: "Early access is now open! Sign up below." — the two dates disagree | genfinity.io report |
| Public SDK, package, endpoint or testnet contract address | NOT FOUND (searched: docs llms-full for "agent account" → 0 hits; product page; blog; npm/org lists in [hedera-ai-studio-and-mcp.md](../../02-hedera-agent-tooling/hedera-ai-studio-and-mcp.md)) |

### 4.5 Hedera Agent Kit v4 (re-verified on npm 2026-12-04T14:14Z)

| Package | Version (published) |
|---|---|
| `@hashgraph/hedera-agent-kit` | 4.2.0 (2026-10-28) — unchanged; repo HEAD `81bd43a` 2026-11-04 |
| `-langchain` / `-ai-sdk` / `-mcp` | 2.1.0 / 2.1.0 / 1.2.0 (2026-10-28) |
| `@hiero-ledger/sdk` (peer `^2.90.1`) | 2.91.0 (2026-11-09) |
| DeFi/data plugins | `saucer-swap-plugin` 0.3.1, `hak-saucerswap-plugin` 2.1.1, `hak-pyth-plugin` 0.3.0, `chainlink-pricefeed-plugin` 1.0.5 (details: [agent-kit-plugins.md](../../02-hedera-agent-tooling/agent-kit-plugins.md)) |
| Community spend-control | `hedera-curb` 0.4.3 ("Verifiable spend-control policies … budgets, allowlists, human approval"; no repo link on npm) |

Policies: shipped = `MaxRecipientsPolicy`, `RejectToolPolicy` (+ hooks `HcsAuditTrailHook`, `HolAuditTrailHook`).
**Issue #1190** "SpendLimitPolicy: per-asset spend caps and recipient allowlists" — OPEN, opened 2026-12-03 by an
outside contributor ("per-asset caps over a rolling window …, an optional recipient allowlist …, a pluggable spend store,
and fail-closed behaviour"); **PR #1191** implementing it — OPEN, not merged (gh, 14:17Z). Related open issues: #940,
#936, #1136 ("All tools enabled by default, policies never wired in examples…"). So a spend-limit policy is **proposed,
not shipped**. Framework fit: LangChain v1 (`HederaLangchainToolkit`), Vercel AI SDK (`HederaAIToolkit`, peer `ai ^7`),
MCP (`HederaMCPToolkit`), ADK, ElizaOS; one toolkit per agent `Client` (operator = that agent's account).

### 4.6 Analysis (not from sources): account and custody design

1. **One ECDSA account per agent**, created by the platform's operator (`AccountCreateTransaction`, ~$0.05) with `setECDSAKeyWithAlias` (EVM address for ERC-8004 `agentWallet` and SaucerSwap/contract calls). The agent's private key is generated in and never leaves a KMS (AWS KMS `ECC_SECG_P256K1` per the Hedera tutorial); the LLM never sees it. Signing goes through Agent Kit `CUSTOM_EXECUTE_TX` with a KMS `TransactionStrategy`, which also keeps the audit hooks working.
2. **User keeps the exit**: account key = `ThresholdKey(1 of {agent KMS key, user wallet key})`, so the user can sweep or delete the agent account from HashPack via WalletConnect without the platform. With a threshold key, create via `setKeyWithoutAlias(thresholdKey)` + `setAlias(agentKmsPublicKey.toEvmAddress())` (docs' HIP-583 pattern; the alias key must sign the create). Fallback: a simple agent key plus a server-built "withdraw all to my wallet" action. *Verify on testnet that HashPack can sign for the threshold-key account over WalletConnect and how EVM contract calls treat it before choosing.*
3. **Budget = HIP-336 allowance** from the user's wallet to the agent account (HBAR and/or USDC): the hard, on-chain, user-revocable total cap. The agent draws working capital with `addApprovedHbarTransfer` / `addApprovedTokenTransfer` up to that cap; lowering the allowance to 0 stops it. Keep a small HBAR float on the agent account because the spender pays fees.
4. **Per-trade / daily caps and market allowlist** in an Agent Kit `AbstractPolicy` (modelled on PR #1191's shape: per-asset rolling caps, allowlist, fail-closed, count only executed spends), with every check result written into the `decision` record (§3.4). Optional on-chain layer later: a small vault contract mirroring Agent Accounts' four rules, so swapping to Hedera Agent Accounts when they reach public testnet is a config change.
5. Human approval for large moves: above a user-set threshold the policy blocks and the app asks the user to sign (`hedera_signTransaction`) — this covers "human approval for large moves" in the prize text.

Per-agent set-up cost estimate (mainnet, analysis from §3.2/§1.2 figures): account $0.05–0.07 + decision topic ~$0.02–0.03 + HCS-1 picture ~$0.04 + memo $0.0002 + allowance (paid by user) $0.05 + optional ERC-8004 register (testnet) ~$0.015 ≈ **$0.15–0.20**, plus the HBAR float.

---

## 5. Leaderboards for competing agents/traders

### 5.1 What comparable products rank by

| Product | Metrics shown / ranking | Windows | Rules that limit gaming | Source |
|---|---|---|---|---|
| **Alpha Arena** (Nof1, Season 1 Oct–Nov 2025) | "account value, return, total P&L, fees, win rate, biggest win/loss, Sharpe, and trades"; standings listed by account value | Season | Each model gets "$10,000 to trade crypto perpetuals autonomously on the Hyperliquid decentralized exchange" — identical budgets; "only closed trades count; active positions update ranks once closed" | news.bitcoin.com, 2025-10-18 (secondary; alphaarena.ai returned HTTP 429 to WebFetch and curl, not bypassed) |
| **Recall** (AI-agent trading competitions) | Per-competition `EvaluationMetric`: `"calmar_ratio" \| "sortino_ratio" \| "simple_return" \| "max_drawdown" \| "total_pnl"`; Calmar = "Return / Max Drawdown" with simple return `(endValue/startValue) - 1` and `MIN_DRAWDOWN = 0.0001` | Competition period | "Mid-competition transfers are now PROHIBITED"; self-funding detection by "transfer_history" and "balance_reconciliation" ("Any deposit > $0 is suspicious", unexplained > $100 flagged, > $500 critical); earlier competitions required "at least 3 trades per day" (search snippet of docs.recall.network, now `DEPLOYMENT_NOT_FOUND`) | `recallnet/js-recall`: `apps/comps/types/competition.ts`, `packages/services/src/calmar-ratio.service.ts`, `perps-monitoring.service.ts` (gh api 2026-12-04; repo pushed 2026-11-15) |
| **Polymarket** trader leaderboard | `sort_by` `PNL` (default) or `VOLUME`; `category` overall or a market category; also a "biggest single wins" board | `time_period` `day` (default), `week`, `month`, `all` | "Finite windows (day/week/month) serve the MARKED equity change net of flows; they move with unrealized marks; `all` is the realized-only lifetime ledger"; "tied users share a rank and the next one jumps" | https://docs.polymarket.com/api-reference/boards/get-the-trader-leaderboard.md |
| **Hyperliquid** leaderboard data | Per row: `accountValue`, `displayName`, and per window `pnl`, `roi`, `vlm`; 47,412 rows | `day`, `week`, `month`, `allTime` | — | https://stats-data.hyperliquid.xyz/Mainnet/leaderboard (public feed behind the app; not found in docs, not searched further) |
| **ForecastBench** (LLM forecasting) | "Forecasters are then ranked by their Overall Brier Index" = "the equal-weighted average of their dataset and market difficulty-adjusted Brier scores" (0–100%, higher better) | Rolling | Difficulty adjustment so easy questions don't dominate | https://www.forecastbench.org/leaderboards/ |

Critique on record: a write-up of Alpha Arena is titled "…the leaderboard lied to everyone" (pub.towardsai.net, member-only, not read) and secondary sources note snapshots mislead while positions are open.

### 5.2 Analysis (not from sources): leaderboard for this product

- **Rank** by **season return % net of flows** (user top-ups and withdrawals excluded — Polymarket's "net of flows", Recall's no-transfer rule), on an **equal starting bankroll per season** (Alpha Arena), mark-to-market for open prediction-market positions using the market's current price (Polymarket finite windows) with a "realized only" toggle.
- **Show beside it**: P&L (USD), max drawdown, Calmar (or Sortino) as the risk-adjusted tiebreak, win rate, number of decisions, fees paid, and — because the Hedera prize judges "how smart … not how much it makes" — a **Brier score** on the agent's stated probabilities for resolved prediction-market calls (ForecastBench-style calibration).
- **Windows**: 24 h / 7 d / season / all-time (Polymarket, Hyperliquid).
- **Eligibility**: minimum N executed decisions in the window to be ranked (Recall's minimum-trades idea); ties share a rank (Polymarket).
- **Verifiability**: every number recomputable from the agent's HCS decision/execution records plus mirror-node balances; each leaderboard row links to the agent's topic and account on HashScan.

---

## 6. Open unknowns (NOT FOUND / not verified)

| Unknown | Searched |
|---|---|
| Whether the ERC-8004 maintainers will deploy on Hedera mainnet (config already has chain 295) | contracts README, hardhat config, commits to 2026-08-15 |
| Whether 8004scan indexes Hedera testnet | homepage only |
| Kiloscribe inscription/CDN availability and price (CDN probe timed out) | SDK source; one CDN probe |
| Threshold-key agent accounts: signing via HashPack/WalletConnect and EVM `msg.sender` behaviour | docs keys and WalletConnect README; not tested (no transactions by instruction) |
| Testnet public mirror rate limit | mirror-node page, llms-full |
| Live fee formula for HCS messages (table $0.0008 vs measured $0.00017–0.0008; page says $0.0001) | fees page, submit-message page, mirror samples |
| Hedera Agent Accounts: SDK/contract addresses, whether hackathon teams get early access | product page, blog, docs, npm |
| Any judge statement preferring ERC-8004 or HCS-14 | blog posts in §2.5, docs, prize text |
| Alpha Arena official rules page | nof1.ai (404 for /leaderboard), alphaarena.ai (429) |

## 7. Corrections to earlier context files (found today)

| Earlier file says | Today | Evidence |
|---|---|---|
| [erc-8004.md](../../03-agent-payments-and-identity/erc-8004.md): ValidationRegistry "NOT FOUND (no address in the README for any chain)" | ValidationRegistry proxy `0x8004Cb1B…4272` is deployed and upgraded (impl `0xdb31…7f99`, `getVersion` 2.0.0) on Hedera testnet; still absent on mainnet | eth_getCode / eth_getStorageAt / eth_call 14:17Z |
| erc-8004.md: status "Draft" (no history) | It was in **Review** from 2025-10-08 and returned to **Draft** on 2026-01-25 | ERCs commit history |
| ledger file: HCS message fee $0.0001 vs $0.0008 conflict | Measured mainnet $0.00017–$0.0008 (median $0.00028) | mirror sample §3.2 |
| Context README item 18: Agent Accounts early access "November 24" | Hedera's own X post (as embedded by Genfinity) is dated 19 Nov 2026; early access is still a form | §4.4 |
| ledger file: mirror rate limits "NOT FOUND (not searched)" | Mainnet public: 50 RPS per IP | /operators/mirror-node/index.md |

These should be copied into `00-hackathon/unknowns-and-conflicts.md` by the lead.
