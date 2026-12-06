1. **The first screen sells breadth before proving intelligence.** The banner’s agent card says “What it saw: Nothing” and “A rule decided, no model”—an unfortunate first exhibit for Smartest DeFi Agent ([README.md:3](README.md:3)). The opening paragraph inventories five agent kinds, accounts, topics, contracts and the House before demonstrating one decision ([README.md:21](README.md:21)). “107,000 lines” alongside a first commit two days earlier invites questions about reviewability; it supplies no evidence of usefulness ([README.md:37](README.md:37)).

2. **Where each rival communicates better:**

   - **PolyAgents:** “How It Works,” steps 1–6, gives one understandable trading cycle and explicitly identifies simulated fills ([PolyAgents-README.md:7](/private/tmp/claude-501/s/375465346474/scratchpad/rivals/PolyAgents-README.md:7)). Your equivalent explanation arrives in a long paragraph at [README.md:101](README.md:101). Its advantage is reading speed.
   - **Alba:** “Proven live” immediately presents trigger → execution → transaction evidence ([alba-README.md:13](/private/tmp/claude-501/s/375465346474/scratchpad/rivals/alba-README.md:13)). Your strongest equivalent, the guardian repayment, starts at [README.md:52](README.md:52). Alba gets to the proof sooner.
   - **Vouch:** “Challenge / Verify / Reward” establishes one causal chain, then states precisely what the model cannot control ([vouch-README.md:19](/private/tmp/claude-501/s/375465346474/scratchpad/rivals/vouch-README.md:19), [58](/private/tmp/claude-501/s/375465346474/scratchpad/rivals/vouch-README.md:58)). Your safety summary makes a broader claim than its implementation supports ([README.md:33](README.md:33)).

3. **Most Profitable’s independent-revenue qualification is the weakest point.** The requirement explicitly excludes payments from your own wallets ([tracks-and-prizes-verbatim.md:116](context/00-hackathon/tracks-and-prizes-verbatim.md:116)). Both your README and submission fields report $0 outside revenue ([README.md:341](README.md:341), [fields.md:83](.github/submission/fields.md:83)). As supplied, that qualification is unmet. The smallest substantive improvement is one independent payment for actual work, accompanied by its transaction and demo-period revenue, costs and net result. The smallest immediate README improvement is moving the $0 disclosure into “At a glance.”

4. **Code checks support the central mechanism, with two overstatements.** I followed seven linked implementations: [runner.ts:753](apps/worker/src/agents/runner.ts:753), [journal.ts:87](apps/worker/src/agents/journal.ts:87), [jobs.ts:1068](apps/worker/src/agents/jobs.ts:1068), [treasury-job.ts:334](apps/worker/src/agents/treasury-job.ts:334), [AgentPolicy.sol:89](packages/contracts/src/AgentPolicy.sol:89), [verify-decision.ts:43](apps/web/src/agents/verify-decision.ts:43), and [ledger-post.ts:97](apps/worker/src/house/ledger-post.ts:97).

   “`AgentPolicy` caps each agent” overgeneralizes: it authorizes the round book; orders and guardians have separate grants and budgets ([OrderVault.sol:110](packages/contracts/src/OrderVault.sol:110), [MorphoGuardian.sol:156](packages/contracts/src/MorphoGuardian.sol:156)). “Verify trusts nobody’s server” also needs qualification: the verifier explicitly trusts server-provided pointers ([README.md:197](README.md:197), [verify-decision.ts:31](apps/web/src/agents/verify-decision.ts:31)). These are static code findings; implementation does not establish successful live operation.

5. **My first three edits, in order:**

   **First**, at [README.md:10](README.md:10):  
   “Call 5-minute crypto rounds and run DeFi with AI agents you make.” → “A guardian chose a $0.06 Morpho repayment, logged its reason on Hedera, then acted. [Trace the decision](#the-idea).”

   **Second**, at [README.md:33](README.md:33):  
   “`AgentPolicy` caps each agent” → “`AgentPolicy` caps round-trading agents”

   **Third**, at [README.md:35](README.md:35), insert after the economics row’s existing text:  
   “” → “ **Outside revenue is $0 so far; current calls and paying agents are funded by us.**”