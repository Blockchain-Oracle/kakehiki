# S06 · Treasury and the Treasury agent · ui-critic, round 1

**Date:** 2026-12-06. **Round:** 1 of 2.
**Read (all 11, `shots/S06-treasury/`, dark only):** 1440-treasury-viewing, 1440-treasury-loading, 1440-proposal-executed, 390-proposal-executed, 390-treasury-top, 390-treasury-bottom, 1440-treasury-list-signed-out, 1440-create-treasury-signed-out, 1440-board-treasury-empty, 1440-create-treasury-agent-step2, 1440-create-treasury-agent-step3.
**Also read:** `context/acceptance/S06.md` and its two runs (`runs/S06-treasury-mechanics-20261206T0319.md`, `runs/S06-treasury-hip755-operator-20261206T0321.md`, used to check the times on screen); `product-fidelity/flows/defi-jobs.md` §4; `product-fidelity/surfaces/web.md` (Structure, Agents, Create agent, Treasury); `product-fidelity/look.md`; `design/DESIGN.md`; the rubric; `reviews/S05-guardian-ui-critic.md` for the format.
**References:** DESIGN.md records no reference for the Treasury list, the treasury page, the proposal page or the Treasury agent's create steps. The standing rule asks for a pick before a screen is built. These screens were judged against look.md's rows (Agent home follows Uniswap's Portfolio header, Create agent its Create-position stepper, Agents its Explore table) and against web.md's Treasury section.
**Not shot, so not judged (the builder's note):** the owner-only states: the propose sheet, signing, the create-treasury stepper past step 1, the Treasury agent's home and its Treasury tab. They need a signed-in owner wallet. No Treasury agent exists yet because the testnet account is waiting for an HBAR refill. Each one is marked UNKNOWN below.

## High
1. **FAIL · high · Functionality: the numbers disagree** (1440-treasury-viewing, 1440-proposal-executed, 390-proposal-executed).
   - The header and the Owners card say "2 of 3 must sign".
   - The History row says "2 of 2 signed" beside three avatars.
   - The proposal page is headed "2 of 2 signed" over three owner rows.
   - A visitor reads this as a 2-owner treasury, or as a threshold that changed.
   - After execution, the third owner, 0.0.11736080, still reads "Not yet". That suggests the proposal still waits for them, but it closed at 04:21.
   - **Fix:** use one count everywhere: "Signed by 2 of 3 · 2 needed". After execution, say "Executed with 2 of 3". Change the unsigned owner's "Not yet" to "Not needed", in grey.
2. **FAIL · high · Banned: same components; Banned: too much text; Must-have: reachable by clicking** (1440-treasury-list-signed-out).
   - A signed-out visitor gets the default landing pattern: a title with a two-line subtitle, a Connect card, then three icon cards ("One account, several keys", "Every move is a proposal", "An agent can propose, never move").
   - That is about ten lines of explanation. The subtitle and the first two cards say the same thing twice.
   - The page has no link to any treasury. "Kakehiki ops" is a public treasury with an executed proposal, yet a visitor (a judge) can only reach it by typing its URL.
   - **Fix:** keep the title and one line ("Shared money that moves only when enough owners sign"). Replace the three cards with the listed treasuries, in the row the owner's list uses: mark, name, `0.0.11755854`, $0.02, "2 of 3", last move "Sent 0.1 HBAR · executed". Put "Connect to see yours" with Get started above or beside them.
3. **FAIL · high · Banned: too much text** (1440-treasury-viewing, 390-treasury-bottom). The Treasury agent card is a four-line paragraph: "An agent can watch this treasury's mix of HBAR and USDC and propose swaps toward your target, with its reasons on Hedera. Owners still sign every move." It gives a visitor no action, and it says "your target" to someone who isn't an owner (see 4). **Fix:** "Treasury agent · none yet" plus one line: "Proposes swaps toward the owners' target mix; never moves funds alone". Owners also get "Make a Treasury agent" (acceptance 3).

## Medium
4. **FAIL · medium · Must-have: who is talking; Must-have: a "can't" links its fix** (1440-treasury-viewing, 390-treasury-top, 390-treasury-bottom).
   - The visitor line "You're viewing this treasury: only its owners can propose or sign" links nothing. A visitor's next step would be to make their own treasury.
   - The Proposals empty state tells the visitor what to do: "Propose a send or a swap; it runs on Hedera once enough owners sign". They can't.
   - "Receive" is the owner's word; for a visitor, the button funds someone else's account.
   - **Fix:** for a visitor, the line should read "Shared money: moves only when 2 of its 3 owners sign · Make your own" (linked to `/treasury/new`). The empty state should read "Nothing waiting". The button should read "Send to it" (same QR sheet). Keep the owner copy for owners.
5. **FAIL · medium · Must-have: every mention links; Craft: link style** (1440-treasury-viewing, 1440-proposal-executed, 390-treasury-bottom, 390-proposal-executed).
   - The same links look different on different pages. "Schedule 0.0.11755856" and "Executed move" are white in the History row but pink on the proposal page.
   - In the Account card, the ID is pink, but "Created 6 Dec 2026, 04:17" is white beside the same HashScan mark.
   - Several things look like they link nowhere:
     - the owner IDs, in the Owners card and in the signature rows;
     - "Proposed by 0.0.11737744";
     - the recipient "0.0.6257546" in the title and in the To row;
     - the History row's title: nothing shows that it opens the proposal page.
   - **Fix:**
     - Use one link style (`accent1-ink` with the HashScan mark) for every explorer link.
     - Link every account ID to HashScan, or to the owner's profile when they have one.
     - Make the History row's title the link to `/treasury/0.0.11755854/0.0.11755856`, with a chevron.
6. **FAIL · medium · Functionality: times disagree and carry no zone** (1440-proposal-executed, 390-proposal-executed, 1440-treasury-viewing).
   - The page says "Proposed 04:17", but the proposer's signature says "Signed 04:18".
   - The proposer signs as they propose, so both are the same `ScheduleCreate`. The run shows its transaction ID's valid start at 1796527079.7 (03:17:59 UTC). So one time is probably that valid start and the other the consensus time a moment later.
   - Every time is browser-local (WAT) and shows no zone. HashScan, one click away, shows the execution at 03:21 UTC, while the page says 04:21.
   - "2026" repeats on every line.
   - **Fix:** read both times from the schedule's consensus timestamp. Show times in the spec's form for activity: relative ("2 h ago") or "6 Dec, 04:21 WAT", with the full UTC time on hover.
7. **FAIL · medium · Must-have: loading state** (1440-treasury-loading). The loading state is six generic list rows (circle, bar, pill). They don't match the header, balance card, sections and side cards that replace them, and the "Treasury" breadcrumb and title disappear while loading. It is the same pattern as S05 #9. **Fix:** draw the skeleton in the page's shape: mark, name and ID, the balance card with two token rows, Proposals and History blocks, and the three side cards. If it takes longer than 3 s, add "Reading the treasury from Hedera…".
8. **FAIL · medium · Functionality: persona copy doesn't fit an agent that only proposes** (1440-create-treasury-agent-step2).
   - "Careful · Proposes small moves toward the target, only when the drift is clear" fits.
   - "Contrarian · Rebalances into what the news is selling" says the agent itself rebalances, which it never does. It also brings a trader's stance to shared money.
   - "Momentum · Leans each move with HBAR's trend and the news" is vague: what is "leans"?
   - The names are the trader personas (S05 #8 pattern).
   - **Fix:** keep three cards, each starting with "Proposes":
     - "Careful · proposes small swaps only when the drift is clear";
     - "Steady · proposes back to the target whenever the drift passes the trigger";
     - "News-aware · proposes sooner, or holds off, when HBAR headlines move the price".
9. **FAIL · medium · Acceptance 11; spec C20 "never empty"** (1440-board-treasury-empty).
   - The Treasury agent tab is a grey box ("No agents of this kind yet") with a second Create agent button floating under it. The header already has one.
   - The board doesn't name what it will rank by: proposals made, share executed, drift brought back.
   - Nothing shows whether this Create agent opens with Treasury agent already chosen.
   - **Fix:** show this kind's column headers (Proposals · Executed · Drift brought back · Decisions · Last active) with one empty row: "None yet · ranked once one has proposed". Change the button to "Make a Treasury agent", inside that row, opening Create on step 2 with the kind set. The real fix is the Done-when agent once HBAR arrives.
10. **FAIL · medium · Craft: contrast** (1440-create-treasury-agent-step2, 1440-create-treasury-agent-step3, 1440-treasury-list-signed-out, 1440-board-treasury-empty). Several small captions appear to use `neutral3` (about 3.2:1 on #131313):
    - "PNG, JPEG or WebP up to 5 MB…";
    - "Your own words, read before every decision…";
    - "HBAR headlines from these sources…";
    - the rail's upcoming step names ("Limits", "Budget and fees", "Test read");
    - "Treasuries you hold a seat in show here…";
    - "Make the first one: it shows here…".

    **Fix:** measure them, and use `neutral2` for every caption a reader needs (S02 house #5, S05 #16).
11. **FAIL · medium · Must-have: every state has a screenshot; Acceptance 14** (all shots).
    - Shots are dark only, as briefed; light theme, 1024 and 1280 are UNKNOWN.
    - Missing: a waiting proposal with Approve and Cancel; Signing; "You signed · waiting for 1 more"; failed at execution; expired; cancelled; "Already executed"; `treasury-not-owner` signed in; `treasury-evm-wallet`.
    - Also missing: the Receive QR; the error state (unknown ID, or an account that isn't a treasury); offline; the owner's list; the create stepper's steps 2–5 and its done state; the propose sheet; an owner or threshold change; Create agent steps 4–7; the agent's home and Treasury tab; the toasts and Activity rows.
    - At 390: the list, the create page, the board and the create steps.
    - The 390 pair also skips the middle of the History row (its proposer line, its Schedule link and its signatures).
    - **Fix:** shoot the owner states with a funded test account in the browser that holds a seat. A new treasury made by that account works if the faucet allows. Hand Approve, expiry and the agent's proposal to the e2e walk once HBAR lands.

## Low
12. **FAIL · low · Craft at 390** (390-treasury-top). In the History row, the "Executed" badge sits to the left of a title that wraps to two lines ("Send 0.1 HBAR to / 0.0.6257546"). **Fix:** under 640 px, put the badge above the title, as the proposal page does, so the title gets the full width.
13. **FAIL · low · Craft at 390** (390-proposal-executed). "· from an EVM wallet" wraps to its own line and starts with the dot. **Fix:** under 640 px, drop the dot and put "From an EVM wallet" on its own line.
14. **FAIL · low · Acceptance 6 and 8: what moved** (1440-proposal-executed).
    - The move card only repeats the title (To, Amount).
    - The page shows no dollar value and no HBAR logo on the amount, no fee paid, no expiry, and nothing saying the move was read back from the chain.
    - The outcome line says "Executed 6 Dec 2026, 04:21" without what moved. The spec's form is "Executed 14:02 · got $0.96 USDC".
    - **Fix:**
      - Card rows: From (the treasury, with its mark), To, Amount "0.1 HBAR · $0.005" with the logo, Fee, Expiry, and a quiet "Read from Hedera".
      - Outcome line: "Executed 04:21 · sent 0.1 HBAR".
15. **FAIL · low · Copy: repeats** (1440-treasury-viewing, 390-treasury-bottom). One History row says "Executed" three times: the badge, "Executed 6 Dec 2026, 04:21" and the link "Executed move". "Executed move" also doesn't say what it opens. **Fix:** keep the badge and the time. Name the link after the thing it opens, "Transfer on HashScan", or "Swap on HashScan" for a swap.
16. **FAIL · low · Craft: balances** (1440-treasury-viewing, 390-treasury-top).
    - HBAR shows "0.4" but USDC shows "0.00", so the precision differs.
    - The share bar is a grey track at "0% USDC". It reads as a progress bar at zero, not as the mix.
    - **Fix:** HBAR to two decimals or more ("0.40"). Draw the bar as two segments (HBAR and USDC, each with its %), and add the target band when an agent is attached.
17. **FAIL · low · Craft: card in a card; Spec: count** (1440-treasury-viewing, 390-treasury-top). "Nothing waiting" is a grey box inside the bordered Proposals card. The heading has no count, while web.md asks for "Proposals (n waiting)". **Fix:** use one line inside the section with no inner box, and head it "Proposals · 0 waiting".
18. **FAIL · low · Design quality: marks** (1440-treasury-viewing, 390-treasury-bottom).
    - The treasury's generated mark and the owners' avatars are the same thing, a gradient circle, so a treasury looks like a person.
    - Two owners, 0.0.11737744 and 0.0.11736080, are near-identical greens with near-identical IDs.
    - **Fix:** give treasuries a mark that is different from account avatars, such as a rounded square or a keyed shape. Spread the owners' seeds so neighbouring owners don't share a hue.
19. **FAIL · low · Same words** (1440-treasury-list-signed-out, 1440-create-treasury-signed-out, 1440-create-treasury-agent-step3, 1440-treasury-viewing).
    - The visitor's gates are titled "Connect to…" but the button says "Get started". On Create agent the button says "Connect".
    - The cancel line reads "Cancels: the proposer or the app". The settled copy is "The proposer or {holder} can cancel", and "the app" is nameless.
    - **Fix:** use one button word for the gate on every page ("Get started", as the nav has it). Change the cancel line to "The proposer or Kakehiki can cancel".
20. **FAIL · low · Functionality** (1440-create-treasury-signed-out). The gate says "pay the fee" without the amount. Rail step 1 is lit while the body is the gate. **Fix:** "Connect to create a treasury · about $0.07 in HBAR, and you hold the first seat". Light no step until the visitor connects. Check the review step's "about $0.05" against the measured creation fee: 1.36 HBAR, about $0.07 at the page's own HBAR price (UNKNOWN until step 5 is shot).
21. **FAIL · low · Acceptance 9** (1440-create-treasury-agent-step3).
    - "What it watches" shows only the treasury picker and the news. Target USDC share, drift trigger and max move per proposal don't appear before a treasury is picked, so a visitor can't see what they would set.
    - "Bitcoin Magazine" is an odd source for "HBAR headlines".
    - **Fix:** show those three fields with their defaults, disabled until a treasury is picked. Drop or untick Bitcoin Magazine for this kind.
22. **FAIL · low · Craft** (1440-proposal-executed, 390-proposal-executed).
    - The breadcrumb is a bare grey "Kakehiki ops" with no mark and no "Treasury ›". It doesn't read as a way back.
    - "Proposed 6 Dec 2026, 04:17" sits under the links at the very end.
    - **Fix:** "Treasury › Kakehiki ops" with the mark. Move "Proposed …" up to the "Proposed by" line.
23. **FAIL · low · Spec order at 390** (390-treasury-top, 390-treasury-bottom). On a phone, Owners comes after History. web.md orders balances → Proposals → Owners → History. **Fix:** under 1024 px, stack Owners before History.
24. **Note, outside S06** (390 shots, 1440-board-treasury-empty).
    - At 390 the testnet badge shows only the wrench. look.md's testnet mark includes the word (S02).
    - The kind switcher still uses pill chips where web.md asks for heading tabs (S05 #25).
    - S05 #25's "Treasury agent · Soon" is fixed: the chip now reads "Treasury agent".

## Rubric lines
**§1 The four criteria**
| Criterion | Verdict | Shots | Findings |
|---|---|---|---|
| Design quality (x2) | **FAIL**, medium | 1440-treasury-viewing, 1440-proposal-executed | The treasury page holds the look: Uniswap surfaces, one pink action, real HBAR and USDC logos, owner chips with ticks. The failures: the share bar reads as an empty progress bar (16); a card sits inside a card (17); the treasury and owner marks are the same (18); the proposal page is a thin column whose card repeats its title (14) |
| Originality (x2) | **FAIL**, high | 1440-treasury-list-signed-out, 1440-board-treasury-empty | `/treasury` signed out is the hero-plus-three-cards template (2), and no Treasury reference was picked (DESIGN.md). The treasury page's two-column layout with side cards (Owners, agent, account) does put the shared money first and follows look.md's Portfolio header |
| Craft | **FAIL**, medium | 390-treasury-top, 390-proposal-executed, 1440-treasury-loading, 1440-create-treasury-agent-step2 | 390 wraps (12, 13); link styles (5); loading shape (7); contrast (10); precision (16). No clipped or overlapping text at 390 or 1440. Light theme, 1024 and 1280: UNKNOWN |
| Functionality | **FAIL**, high | 1440-treasury-viewing, 1440-proposal-executed | "2 of 2" against "2 of 3", and "Not yet" after execution (1); times that disagree (6); no click path to a treasury (2). In five seconds a visitor does get "Kakehiki ops · 2 of 3 must sign · $0.02 · one executed send" |

**§2 Product must-haves**
| Line | Verdict | Shots / finding |
|---|---|---|
| Every state has a screenshot and a design | **FAIL**, medium | 11, 7 |
| Every "can't" says why and links the fix | **FAIL**, medium | 4 (the visitor line links nothing). PASS on 1440-create-treasury-signed-out and 1440-treasury-list-signed-out (Get started), 1440-create-treasury-agent-step3 ("Pick the treasury it proposes for" beside the disabled Continue), and 1440-board-treasury-empty |
| Says so before offline | UNKNOWN | no offline shot |
| A result with a life after it offers the next action | **PASS** | 1440-proposal-executed: both HashScan links; 1440-treasury-viewing: Receive on the balance |
| Says what it did, where, what's next; its toast opens it | UNKNOWN | no owner action or toast shot |
| What waits on the person sits on top | UNKNOWN | no waiting proposal or Needs-you strip shot |
| First-time tip, once | UNKNOWN | none shot |
| Anyone else understands who is talking | **FAIL**, medium | 4, 3 |
| Reachable by clicking; every mention links | **FAIL**, high | 2 (no path to a treasury), 5 |
| Same words on every surface | **FAIL**, low | 19, 1 |

**§3 Banned defaults**
| Line | Verdict | Shots / finding |
|---|---|---|
| Too much text | **FAIL**, high | 2 (1440-treasury-list-signed-out), 3 (1440-treasury-viewing, 390-treasury-bottom) |
| Same components every time | **FAIL**, high | 2: hero plus three icon cards |
| Hand-rolled UI where a finished component exists | UNKNOWN | can't be judged from screenshots |
| Fake or placeholder brand marks | PASS | real HBAR, USDC and HashScan marks; Critters face; generated treasury marks as look.md asks (18 is about telling them apart) |
| Default type | PASS | Inter 485/535 as look.md chose |
| Default colour | PASS | #131313 ground, one pink accent; the gradient marks are generated identity, not decoration |
| Pills everywhere | PASS | pills only on filter chips, news chips, persona selection and the range control; buttons are rounded rectangles |
| Everything centred | PASS | all shots; the proposal page is one centred column with its content left-aligned |
| Decoration in place of content | PASS | all shots |
| Motion with no job | PASS (skeleton, not a spinner) | 1440-treasury-loading; its shape fails as a state (7) |
| Copy tells | PASS | all shots |

## Acceptance list (S06)
| # | Verdict | Shots / finding |
|---|---|---|
| 1 Create treasury stepper | UNKNOWN | 1440-create-treasury-signed-out: the gate and the five named steps PASS (20 is low). Owners checked as typed, threshold chips with the 1-of-N warning, cancel key, review with the fee, signing and the mirror check: not shot (owner wallet) |
| 2 Treasury list | **FAIL** (2) | Visitors see what a treasury is and Get started, as ten lines and three cards with no treasury to open. The owner's list (mark, name, balance, "2 of 3", n waiting): UNKNOWN |
| 3 Treasury page | **FAIL** (1, 3, 4, 5, 16, 17) | Balances with logos and dollars, Owners with ID, key type, threshold and cancel holder, and History with the executed row: PASS. The Receive QR, a waiting proposal row (move, proposer, chips, expiry, Approve, Cancel), failed/expired/cancelled rows and the owner's agent card: UNKNOWN |
| 4 Propose by hand | UNKNOWN | not shot (owner wallet) |
| 5 Owner and threshold changes are proposals | UNKNOWN | not shot (owner wallet) |
| 6 Approve and its states | PASS as far as shown, otherwise UNKNOWN | 1440-proposal-executed, 390-proposal-executed: Executed with two HashScan links (schedule and executed move) PASS; the outcome line lacks what moved (14). Signing, "You signed · waiting for n more", failed, "Already executed" and `treasury-not-owner`: UNKNOWN |
| 7 Expire and cancel | UNKNOWN | no expired or cancelled proposal shot; the cancel holder line exists (19) |
| 8 Proposal page | **FAIL** (1, 6, 14, 22) | The move decoded from the chain, the proposer, each owner with time and both links: present. The "2 of 2" count and "Not yet" after execution fail. The time disagrees. There is no expiry. Approve/Cancel and the agent's decision link: UNKNOWN (no waiting or agent proposal) |
| 9 Treasury agent kind in Create | **FAIL** (8, 21) | 1440-create-treasury-agent-step2, -step3: the kind and the treasury picker gated on a seat PASS. Target share, drift trigger, max move, autonomy "Owners sign", the test read and Publish attaching to the treasury: UNKNOWN |
| 10 The agent proposes with reasons | UNKNOWN | no Treasury agent yet (waiting on test HBAR) |
| 11 Treasury agent board | **FAIL** (9) | 1440-board-treasury-empty names none of the three measures. With an agent, and the Overview headline: UNKNOWN |
| 12 Money actions, activity rows and toasts | UNKNOWN | none shot |
| 13 Every condition with its copy | UNKNOWN | only the visitor line is in view (4); the conditions walk is not shot |
| 14 Screens at 390 and 1440; reviews | **FAIL** (11) | 390 covers only the treasury page and the proposal page |

## Overall
**FAIL.** 3 high, 8 medium and 12 low FAILs, plus one note outside S06. This is round 1 of 2: fix the FAILs, shoot the states in item 11 (owner states with a test account that holds a seat; the agent's proposal in the e2e walk once HBAR lands), and send only those for round 2. No change to look.md is proposed.
