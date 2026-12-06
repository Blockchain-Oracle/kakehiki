# Components per pattern

Stack (from the owner's usual stack, `../10-build/research/05-voice-brain-stack-wallets.md` §3): Next.js 16, Tailwind 4, shadcn on Base UI, motion, TanStack Query 5. Uniswap's own primitives are Radix/Base-UI + Tailwind v4 (`06` §0), so the shadcn primitives take Uniswap's token values directly. Final picks by eye happen at the start of each UI stage with `design-brief` (21st.dev, Mobbin) and are recorded here then; the column "Pick" holds today's default, or what was built.

| Pattern | Candidates (source) | Pick (default) | Why | Stack conflicts |
|---|---|---|---|---|
| Dialog / review modal | shadcn Dialog; Base UI Dialog; Uniswap `AdaptiveWebModal` pattern | **Built (S02):** Base UI Dialog styled to Uniswap (420 px, radius 16, blur-rise) as `Modal`, a bottom `Sheet` under 640 px (`apps/web/src/kit/sheet.tsx`) | Matches the reference; one component for both widths; Base UI directly, since shadcn's wrapper would only be restyled away | — |
| Bottom sheet | vaul (Uniswap's `drawer.tsx` uses it); Base UI Drawer | **Built (S02):** Base UI Drawer (`Sheet` in `src/kit/sheet.tsx`): grab handle, swipe down, Escape or a tap outside, `initialFocus` for a search box | Base UI 1.9 has its own drawer with swipe to dismiss, so every overlay comes from one primitive family and one focus model; one dependency fewer | — |
| Account panel (anchored dropdown → sheet) | Base UI Popover + a sheet | **Built (S02):** `Dropdown` (`src/kit/dropdown.tsx`): a Base UI Popover at 640 px and up, the `Sheet` below; used by the account panel (368 px `.panel`), bell, testnet badge and product menu (hover 75/150 ms) | Uniswap's `AdaptiveDropdown` behaviour | — |
| First-run tour (a card beside the thing it names) | react-joyride; driver.js; shepherd.js; Base UI Popover | **Built (S02):** Base UI Popover anchored to the named element, on the `.dropdown` surface (`surface2` in dark), a 2 px accent ring on the element itself (`[data-tour-active]`), Skip and Next/Done (`src/shell/first-run-tour.tsx`) | Two short steps need no tour library: the Popover already brings focus, Escape, outside-click and collision handling, and keeps the tour on the same surface as every menu; the libraries add their own overlay, styles and focus model to restyle away | — |
| Step list (wallet progress) | Uniswap `ProgressIndicator` pattern | Own component (re-typed) | No library equivalent | — |
| Stepper page (create agent, borrow, treasury) | Uniswap `PoolProgressIndicator` pattern | Own component | — | — |
| Segmented control (Up/Down, cadence, autonomy, window) | Base UI Toggle Group; Base UI Radio Group; Uniswap segmented control | **Built (S02):** Base UI Radio Group with a sliding `surface3` pill (`src/kit/segmented.tsx`) | One value is always chosen, so radio semantics (arrow keys move and select) fit better than a toggle group, which allows none | — |
| Tabs (heading tabs, underline tabs) | Base UI Tabs | Base UI Tabs, two styles | — | — |
| Data table (leaderboard, activity, past rounds) | TanStack Table (Uniswap uses it) | TanStack Table + virtualised rows for Activity | Same as reference | — |
| Live round chart | Owner's canvas Window chart (`07` §7.1) | Own canvas engine re-typed from the owner's design | lightweight-charts snaps ticks to seconds (owner's finding) | — |
| Value / NAV charts, candles | lightweight-charts 5 (Uniswap 5.2.1) | lightweight-charts 5 | Same as reference | TradingView attribution required |
| Sparklines | SVG | Own SVG component with dashed line | — | — |
| Rolling numbers | number-flow; Uniswap AnimatedNumber pattern | number-flow | Owner used it | — |
| Toasts | sonner (Uniswap uses it) | **Built (S02):** sonner 2.0.8, 348 px, top right under the nav, 10 s, unstyled with our classes (`src/shell/toaster.tsx`) | Same as reference | — |
| Command palette | cmdk; Base UI Autocomplete | **Built (S02):** Base UI Autocomplete (`open`, `inline`, `autoHighlight="always"`) inside a Base UI Dialog on desktop and the `Sheet` on phones (`src/shell/command-palette.tsx`); `/` and ⌘K/Ctrl K | Groups, highlight that follows typing and keyboard selection are built in, with the same focus and portal model as every other overlay; cmdk would bring a second dialog library | — |
| Tooltips | Base UI Tooltip | **Built (S02):** Base UI Tooltip (radius 12, 0 ms open, 500 ms close; `src/kit/tooltip.tsx`) | — | — |
| QR | `qrcode` | `qrcode` | — | — |
| Wallet connect | `HederaProvider` (WalletConnect) + wagmi `injected()` (`integrations.md` §9, PLAN D30) | Our own panel: wallet list, our QR, deep links on phones | Uniswap's connect lives in the account panel and draws its own QR; AppKit's modal can't be hidden on the free plan | Settled in the spike (spike.md #11) |
| Voice orb | Own canvas/SVG | Own | No precedent | — |
| Agent picture generator | DiceBear (MIT) styles; boring-avatars | Decide in the design gate (drawn faces, owner rule C22) | — | — |
| Icons | lucide-react (Uniswap lists it) | lucide-react | — | No sparkle icon (C26) |
