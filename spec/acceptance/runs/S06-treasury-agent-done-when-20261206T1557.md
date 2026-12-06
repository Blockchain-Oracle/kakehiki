# S06 · Treasury agent Done-when · 2026-12-06 15:56 UTC

Walked on https://kakehiki.xyz (testnet) in the built-in browser with a test account; the second owner signed from the operator's key with `treasury-run.ts sign`.

| Step | What happened | Link |
|---|---|---|
| Treasury | `0.0.11764706`, 2 of 2: test account `0.0.11764694` and operator `0.0.6257546`, 25 HBAR, 0% USDC | https://hashscan.io/testnet/account/0.0.11764706 |
| Agent | Rebalancer `0.0.11764846` (Treasury agent, Steady, 60% USDC ±10, $5 a proposal), made through the Create steps; test read: "Would propose · swapping 14.83 HBAR ($0.76) for USDC" | https://kakehiki.xyz/agents/11d150ab-17d8-4279-b1f4-b9d79a30379e |
| Decision | #1 "Proposed a swap": "Selling 14.83 HBAR would raise USDC from 0.0% to 59.3%, near the 60% target. The pool matches the oracle…", on the agent's topic before the schedule | agent → Decisions |
| Proposal | ScheduleCreate by the agent, memo "Rebalancer · decision #1", schedule `0.0.11764851` | https://hashscan.io/testnet/transaction/0.0.11764846-1796572557-618626807 |
| Owner 1 | test account approved in the browser (ScheduleSign) | https://hashscan.io/testnet/transaction/0.0.11764694-1796572597-457961147 |
| Owner 2 | operator signed (ScheduleSign) | https://hashscan.io/testnet/transaction/0.0.6257546@1796572608.667457215 |
| Executed | scheduled CONTRACTCALL SUCCESS at 1796572615.919640105: 14.83 HBAR → 0.753189 USDC (minimum 0.75) | https://hashscan.io/testnet/schedule/0.0.11764851 |
| After | treasury 6.95 HBAR + 0.75 USDC, 68% USDC (band 50–70%); page History: "Executed · Executed with 2 of 2" | `S06-treasury-agent-executed-20261206T1557.jpg` |

Before the run: our testnet WHBAR/USDC pool (`0.0.11736691`) had been emptied by an outside account's swap at 15:36 UTC (5.14 WHBAR in, price at the lowest tick, liquidity 0), so the first test read held ("SaucerSwap reports $0.00000 per HBAR"). Restored with `apps/worker/src/spike/pool-restore.ts --serial 540 --usdc 0.45` (the House's `tradePoolTo`, capped at Chainlink's price: 0.365 USDC in, gap 10000 → 0 bps, tx `0x562e150b654412f88aca91c4f5126eb931581c5c62aa16cfc9ec705d352f6c51`) and `seed-pool --usdc 2.3 --range 5` (position #576 for the House, 2.3 USDC + 45.38 HBAR, $0.0488–$0.0539, mint `0x5e0b8c7d…`).

Open: the agent is left with 1.21 HBAR after one proposal (float 5, schedule 2.15), under the 2.3 HBAR it needs to propose again.
