# S05 · Order cancelled by hand · 2026-12-06 16:08 UTC

Walked on https://kakehiki.xyz (testnet) in the built-in browser with test account `0.0.11764694`.

| Step | What happened | Link |
|---|---|---|
| Agent | Order manager Bidder7 (`0.0.11764994`, Careful, buy 3% under, $1 an order, grant 7 days, Ask me first) made through the Create steps; test read "Would place · Buy $1.00 at $0.04974 (4% under)" | https://kakehiki.xyz/agents/48027984-e52c-40b7-9b48-d9d161148f3b |
| Owner signs | USDC limit for buy orders and the grant on the order vault, signed with the test account | `0xa566c1c3912443968347ec0890c6eec97dd20e6029eb30d1963fc034661d9772` |
| Ask | Check now → "Bidder7 wants to Buy $1.00 at $0.05009 · Expires in 9:42" → Approve | agent page |
| Placed | the agent placed the order in the order vault (`0.0.11754337`) | https://hashscan.io/testnet/transaction/0xc3967380233f70a81947f5082b90ef8a1843217c85bd8dc605f18fffd2886a56 |
| Cancel by hand | Portfolio → Orders → Cancel → "Cancel this order" → `OrderVault.cancel` from the owner, SUCCESS | https://hashscan.io/testnet/transaction/0x94c0448abe6b8526fe04cd26efdcdf2a36180686755d636e395d053bb3a33434 |
| After | Orders: "No open orders"; This week: "Buy · Cancelled by you · Order vault · Bidder7"; the account holds 3.0 USDC again | page |

Before it, the first test read held ("Chainlink $0.05181, Pool $0.05048, 2.6% apart (≤ 2%)") after the Treasury agent's 14.83 HBAR sale and a 1% oracle rise; the House had $0.37 of USDC, under its $0.40 trade, so 1 test USDC went to it from the agents account and its own pool tick brought the gap to 25 bps within a minute.
