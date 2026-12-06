# The look: Uniswap interface fidelity (locked 4 Dec 2026)

Source of truth: the Uniswap interface code at `refs/uniswap-interface` (commit 675b2c9), inventoried in `../10-build/research/06-uniswap-interface-fidelity.md`. The apps are GPL-3.0 and the packages carry no licence, so **values and patterns are re-typed in our own code; no file is copied**. Chart and ticket grammar come from the owner's own products (`07-past-projects-ui.md` §7).

## What we take and what we don't
| Screen | Reference | Take | Don't take |
|---|---|---|---|
| Shell | Nav, account panel, logo menu | 72 px nav, scroll border, text tabs, search pill with "/", 368 px account panel that becomes a bottom sheet, wallet button states | Uniswap logo, unicorn, Unicon avatars, Unitags, Unichain marks, Rive art |
| Series page | Token details (`TwoPanelLayout`) | Two panels, 80 px gap, 360 px rail, stacking under 1024 px, stats grid, mobile bottom bar | Swap settings, routing, slippage |
| Ticket | Swap form + review modal | Amount input (36→24 px), input card radius 20, label ladder, review rows, step list, toasts | Second token selector, Permit2 |
| Agents | Explore table | Heading tabs, 56 px rows, sortable columns, sparkline, skeleton rows | Pools, hooks, fee tiers |
| Agent home | Portfolio header and tabs | Identity header, underline tabs, activity table | NFTs, Unitag |
| Create agent | Create-position stepper | 360 px sticky rail, numbered circles, bordered step cards collapsing to summaries | Range chart, fee tiers |
| Testnet | Testnet mode | Toggle, info modal, dashed badge, panel banner | Their testnet list |
| Voice panel | (no Uniswap precedent) | Account-panel chrome | — |
| Live round chart | Owner's Window chart (Owarine, TEMPO, Kakure) | Canvas engine, dashed price-to-beat, green/red fill, time-left wash, pulsing head, crosshair delta | Their copy and names |
| Value charts | Uniswap price chart (lightweight-charts) | 2 px line with fade, no grid, rolling price header, range control | — |

## Tokens
- **Colour:** Uniswap's semantic set (`06` §2.2), light and dark: `surface1` #fff/#131313, `surface2` #f9f9f9/#1f1f1f, `surface3` ink at 8%/12%, `neutral1/2/3` ink at 100/63/35%. **Accent: Uniswap pink `#ff37c7`** (`accent1`), `accent2` at 8% (owner's choice, asks.md:18; the research noted the trade-dress risk, so our own logo and name carry the identity). `success` #0c8911/#21c95e for Up and gains, `critical` #e10f0f/#ff593c for Down and losses, `warning` #996f01/#ffbf17.
- **Two primary colours, as Uniswap uses them:** black/white (`neutral1`) for neutral actions; pink for Get started, Review and the money action.
- **Type:** Inter variable at weights **485 and 535 only** (Basel Grotesk is paid and is not shipped); Uniswap's scale (52/36/24 headings, 18/16/14/12 body; buttons 535); tabular figures for numbers; Geist Mono only where a mono face is needed (IDs).
- **Radii** 4–32 and full; **spacing** 4-px grid plus Uniswap's steps; **breakpoints** 360/380/450/640/768/1024/1280/1536; **z-index** ladder from `06` §2.7; **shadows** near-invisible in light, borders carry separation.
- **Motion:** blur + 4 px slide + fade on every enter/exit; 100 ms `cubic-bezier(0.17,0.67,0.45,1)` for press (scale 0.98); 200 ms dialogs, 350 ms panels; colours never animated; reduced motion honoured.
- **Testnet mark:** dashed `success` border, `success` tint, wrench icon, the word; nothing else is dashed (`modes.md`).

## Our signature element
The **Window chart with the agent's face on it:** the live round line with its dashed price to beat, and the faces of agents that called this round sitting on the price at the second they entered. It shows people and agents competing on the same line.

## Identity marks
Our own logo and wordmark (made with `design-brief` during the build); real logos for every asset, wallet, venue and oracle from each project's own brand kit; agent pictures from Hedera; generated marks for treasuries; HashScan's mark on every explorer link.

## Live numbers
Rolling digits for prices, NAV, balances and agent values; decimals faded for dollars (Uniswap's AnimatedNumber pattern); every number older than its refresh time shows its age.

## The gate
Before rolling out, build the four defining screens for real (Markets, Series with ticket and review, Agent home, Create agent), deploy, and show the owner at phone, tablet and desktop widths; apply his notes, then roll out.
