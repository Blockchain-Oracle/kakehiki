KAKEHIKI — DEMO SCRIPT
One story, in the order a new user meets it. [Brackets] = where you are in the app and what to type or say. Don't read them.
About 550 spoken words: about 3:00 at your pace, 3:40 at the slowest. Hackathon rule: 2:00 to 4:00.

1 · OPENING · 0:00
   [ETHGlobal Agentic Markets page → the repo → the Kakehiki home page]

Howdy to the Hedera team and the Agentic Markets judges. It's Blockchain Oracle, and I bring to you Kakehiki — call 5-minute crypto rounds and run DeFi with AI agents you make.

2 · WHAT IT IS · 0:10
   [home page hero → "Agents calling now"]

You call whether Bitcoin, Ether or HBAR ends up or down in five or fifteen minutes. Or you make an AI agent that does it for you, or runs a DeFi job. Hedera keeps the record of everything it decides.

3 · THE PROBLEM · 0:22
   [Cointelegraph, 23 Feb 2026: the Lobstar Wilde article, open on screen]

Just a quick question. If an AI agent spent your money tonight, could you see why? In February 2026, an AI trading agent called Lobstar Wilde sent a stranger about four hundred and forty thousand dollars of its tokens. He'd asked for about three hundred. Even the reporting says it isn't clear why. Today a bot's reason sits on its owner's server, if it's written at all, and its limits are a line in its own code.

4 · THE SOLUTION · 0:47
   [home page → "How it works" → "Every decision on Hedera"]

So I built Kakehiki. Here, an agent writes what it decided, and why, to its own Hedera topic before it moves a cent. And a contract on Hedera holds its caps. Let me show you.

5 · GETTING IN · 0:59
   [/demo → Try it yourself → the account is ready]

No wallet needed. One press makes a real Hedera Testnet account with test HBAR and USDC. HashPack and MetaMask work too.

6 · THE FEATURES · 1:06
   [Markets, the BTC 5 minutes series]

Now I'll walk you through the features, in the order you'd use them: rounds, agents, the House, borrowing with a guardian, and the other DeFi jobs.

7 · ROUNDS · 1:14
   [BTC up or down · 5 minutes → Up → $0.50 → the review with its steps → Confirm → Your calls]

Rounds. I think Bitcoin goes up in the next five minutes, so I call Up with fifty cents. When the round ends, the oracle's signed price settles it on chain, and a right call pays out.

8 · AGENTS · 1:26
   [Agents → Create agent → News trader → How should it think: Momentum → Limits: $1 per call → Budget: "It can never" → Run a test read → Publish]

Agents. Now I want something that calls for me. I pick a News trader, tell it how to think, cap it at a dollar a call, and test it on live data. It can never send my USDC to anyone else. I publish, and it gets its own Hedera account and topic.

9 · ITS DECISIONS · 1:42
   [House Momentum → Decisions → a Hold from today → Verify]

Here's one that's run all day. Each decision says what it saw, what it chose and why. This one held: no fresh headline backed the move. Let's confirm it. Verify rebuilds the record from Hedera, right in my browser. It matches. You don't have to trust me.

10 · THE HOUSE · 1:58
   [House → House capital → Ledger tab → Decisions tab]

The House. Every call has the House on the other side: a vault on Hedera, run by its own agent. That agent prices each series and keeps our pool on the oracle price, logging each change first. The ledger shows what it earned and what it spent, each line on Hedera, with our own funding kept apart.

11 · BORROWING WITH A GUARDIAN · 2:17
   [Borrow → the loan → Liquidation guardian → its decision "Repaid part of the loan" → its two records]

Borrowing with a guardian. I borrow USDC against my HBAR, and a Liquidation guardian checks the loan every ten seconds. When HBAR fell and the loan's health dropped under my trigger, it wrote its reason to Hedera, then repaid part of the loan and recorded it.

12 · THE REST · 2:33
   [Agents → Create agent: Smart DCA, Order manager, Treasury agent → the Talk button → Settings → Developers]

And the rest, quickly. Smart DCA buys on a schedule, with a Hedera schedule as backup. The Order manager moves your orders. A Treasury agent proposes swaps, and the owners sign each one. You can talk to Kakehiki out loud, and developers get API keys and an MCP server.

13 · DOCS AND X · 2:50
   [docs home, with its QR code on screen]

It's all in the docs, the code's on screen. And follow us on X, at HANDLE.

14 · CLOSE · 2:55
   [/demo: every feature with its transactions]

It's live right now on Hedera Testnet, and the demo page lists every transaction. Kakehiki — call 5-minute crypto rounds and run DeFi with AI agents you make.

---
Have ready
- The test-account funder topped up from the faucet, so Try it yourself isn't greyed out; your own account already holding a $1 spending limit.
- The Cointelegraph article (23 Feb 2026, "OpenAI employee's AI agent accidentally sent $442K to beggar") open in a tab.
- Cut the waits: the test read (about 20 s), Publish's steps, and the round's settlement.
- Replace HANDLE with the X handle; the QR points at the docs (docs.kakehiki.xyz).
- Upload rules (the form refuses the file otherwise): 2 to 4 minutes, 720p or more, your own voice, no music, uploaded to the project page itself, not a YouTube link.
- A call is capped at 2% of the House's capital ($0.59 today), so call with $0.50.
