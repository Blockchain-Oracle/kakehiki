# The shared flow for anything that moves money or authority

Every consequential action goes through one flow module, on every surface: a trade, selling back, collecting, a top-up, allowing USDC, a spending limit, publishing an agent, a budget change, an agent's action, a DCA buy, an order, a borrow action, a guardian top-up, a proposal, a signature, a network switch to Mainnet, deleting an agent. Each surface draws the same states its own way.

```
draft ─► review ─► wallet ─► sending ─► accepted ─► done ── complete | partial | waiting | approved
  │        │         │          │           └─► failed
  │        │         │          ├─► failed (refused at once)
  │        │         │          └─► unknown ─► reconciled → done | failed
  │        │         └─► rejected in wallet ─► review
  │        ├─► expired (price or quote moved) ─► "Use new price" ─► review
  │        └─► cancelled
  ├─► refused (graph condition + its fix)
  └─► requested (needs the owner or co-owners) ─► approved ─► review | declined | expired
```

Hedera makes `unknown` rare and resolvable: a transaction's ID (payer account + valid-start time) is fixed before it is sent, so the reconciler looks it up on the mirror node by that ID.

| State | Web and phone | Voice | Push / API |
|---|---|---|---|
| **draft** | The inputs; the main button names the action ("Up · $1.00") or the reason (graph). Limits checked as you type, red line under the field | The spoken ask becomes a draft card on screen with its fields filled | API: `POST /drafts` returns the draft with its verdict |
| **refused** | The button reads the condition; the fix sits under it as a link to the exact step or place | Speaks the copy and the fix ("Say 'next round'") | API: `{ ok:false, condition, copy, fix }` |
| **requested** | "Sent to {owner} to approve" / "Waiting for 2 of 3 owners", with who and how they'll be told | "I've asked you to approve it · it's on screen" | Push to the approver: "{agent} wants to {action}"; tap opens the ask |
| **review** | Uniswap review modal: title "You're calling" / "You're allowing" / …; amount rows with logos (24 px heading, 40 px logo); detail rows: Network · Account · Price · Pays · You get if right · Max loss · Network fee · Spending limit left · Side effect; countdown ring when a price is held (20 s) | Reads the key line ("Up on BTC, one dollar, pays one ninety") and waits for the click | — |
| **wallet** | Step list under "Continue in your wallet": each step 40 px with a pulsing icon while waiting ("Allow USDC in HashPack" · "Approve spending in wallet" · "Confirm trade in wallet"), "Step 1 of 3" on the right; for a test account the steps sign in the browser and show as done | "Check your wallet" | — |
| **sending** | The step turns into a spinning ring; inputs locked; a double send is impossible (the client reference is stored before sending) | "Sending" | — |
| **accepted** | "Sent · waiting for Hedera" with seconds elapsed; the modal can be closed, the result still arrives as a toast | — | — |
| **done: complete** | The modal closes; a toast (348 px, logo, "Called Up · $1.00 on BTC 12:10", click → its page) and the object updates in place | "Done · it's on screen" | Push only if the person isn't on the page |
| **done: waiting** | "Placed · fills at the next oracle price" (live round), "Order resting at $0.051", "Proposal waiting for 1 more owner" | Speaks it | — |
| **done: partial** | "Bought $3.40 of $5.00 · pool depth ran out", with Retry the rest | Speaks it | — |
| **failed** | Inside the modal, beside the failed step: the provider's reason in plain words + "Nothing was charged" when known; Try again · Change it | Speaks the reason | API: `{ ok:false, provider_code, copy }` |
| **unknown** | "Hedera hasn't confirmed yet · checking" (never shown as failed); new actions on the same object refused: "Checking your last trade" | "Still checking" | — |
| **expired** | "Price moved · now 64¢ (was 61¢)" · Use new price | Reads the new price | — |
| **rejected in wallet** | "You declined in your wallet · nothing was sent", back to review | — | — |

## Every terminal state
- writes one Activity row naming the account, the network, the actor (you, test account, agent face) and the surface it came from;
- updates every open tab through the event stream (no refresh);
- reaches the person where they are: a toast in the open tab, else a push (if on for that kind); the bell keeps the history;
- links to HashScan for every transaction it caused.

## Server shape
1. Write the Activity row as `sending` with the client reference and the Hedera transaction ID.
2. Submit; race the receipt against a timeout (10 s for a trade, 30 s for a schedule).
3. Settle the same row. The reconciler runs on boot and every 15 s for `unknown` rows: late receipt → mirror node lookup by transaction ID → the side effects (position in the contract, balance change).

## Several side effects in one action
| Action | Steps in order | Compensation if a later step fails |
|---|---|---|
| First trade | Allow USDC → approve spending → enter | Earlier steps stay done and are shown as done; the next try starts at the failed step |
| Pay with HBAR (mainnet) | Swap HBAR→USDC on SaucerSwap → enter | If enter fails, the USDC stays in the wallet; the result says "Swapped 21.4 HBAR to $1.02 USDC · the trade didn't go through · Try again" |
| Publish an agent | Create account → create decision topic → write picture (HCS-1) → write profile (HCS-11) → set memo → ERC-8004 register (testnet) → owner grants budget | Each step is idempotent and resumes; a draft agent that stops halfway shows "Publishing paused at step 4 · Resume"; nothing is spent from the owner until the budget step |
| Delete an agent | Pause → cancel its orders / sell back nothing (positions run to their result) → revoke budget (owner signs) → return HBAR and tokens to the owner → delete the account | If the owner skips revoking, the agent account is deleted anyway (no spender left); the receipt lists what was returned |
| Guardian top-up | Pull USDC or WHBAR via budget → `repay` or `supplyCollateral` on behalf | If the second fails, the pulled funds are returned to the owner in the same worker job, and the alert says so |
