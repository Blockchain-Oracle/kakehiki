# 06 · Uniswap interface: design-system and product-pattern inventory

Source: `refs/uniswap-interface` (shallow clone, commit 675b2c9, 24 Nov 2026). Every path below is relative to that folder unless it starts with `/`. Read-only inventory: nothing in the repo was built, run or changed. Opinions are only under the headings "Analysis (not from the code)".

**Big picture first.** At this commit Uniswap has finished moving its web UI off Tamagui onto **Tailwind v4 + Radix/Base-UI + shadcn-style components**. The design tokens live in `packages/tailwind` ("@universe/tailwind"), and the component library is `packages/mycelium` ("@universe/mycelium", its README calls it "Uniswap's design system ... built on Tailwind v4"). `packages/ui` is "soft-deprecated" (`packages/mycelium/README.md` lines 5-6); the `*-compat` folders in mycelium are drop-in replacements under the legacy names (`Button`, `Flex`, `Text`). No `tamagui.config*` file exists any more (searched `rg --files -g 'tamagui.config*'`: none). This matters for us: a Next.js/Vite + Tailwind v4 + shadcn stack can take their token values almost line for line.

---

## 1. Licensing and assets

### 1.1 Licence per package

| Package | Licence field | Licence file | Notes |
|---|---|---|---|
| `apps/web` | `"license": "GPL-3.0-or-later"` (`apps/web/package.json`) | `apps/web/LICENSE` (GNU GPL v3 full text) | |
| `apps/mobile` | `"GPL-3.0-or-later"` | `apps/mobile/LICENSE` | |
| `apps/extension` | no `license` field | none | |
| `packages/ui`, `packages/uniswap`, `packages/wallet`, `packages/mycelium`, `packages/tailwind` | no `license` field, `"private": true` | none | Repo root has no LICENSE file (`find . -maxdepth 3 -iname 'LICENSE*'` found only the two app files). |

So the only explicit grant in the repo is GPL-3.0-or-later on the apps; the packages carry no stated licence at all (all rights reserved by default, though they're published in a public repo alongside GPL apps).

### 1.2 Fonts

- **Primary face: Basel Grotesk**, two cuts only: Book (weight **485**) and Medium (weight **535**). Files: `packages/tailwind/fonts/Basel-Grotesk-Book.woff(2)`, `Basel-Grotesk-Medium.woff(2)`; `@font-face` in `packages/tailwind/css/fonts.css` (registers family `"Basel Grotesk"` with `font-display: swap`, plus a legacy alias family `"Basel"` with `font-display: block`). The web app loads its own copy from `/fonts/...` in `apps/web/index.html` lines 23-57 (family `'Basel'`, `font-display: block`, preloaded). Note `apps/web/public/fonts/` in this clone holds only `Inter-Regular-Latin.woff2` and `Inter-normal.var.ttf`; the Basel files are served from the tailwind package.
- **Basel Grotesk is a commercial font.** It is by Chi-Long Trieu, published by **Optimo Sàrl** (Swiss foundry): single style CHF 150, collection CHF 1,440, sold under Optimo's EULA, not free or open source (Optimo's page, https://optimo.ch/typefaces/basel, fetched 4 Dec 2026). The repo itself calls it "licensed Basel Grotesk" (`apps/extension/src/app/fonts.parity.test.ts` lines 15-21; `apps/extension/src/entrypoints/sidepanel/index.html` line 34). No font licence file ships in the repo. **We must not ship these font files.**
- **Declared fallback stack:** `Basel, -apple-system, system-ui, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif` (`packages/mycelium/src/token-constants.ts` line 122-123, `WEB_BASEL_FONT_STACK`; same in `packages/mycelium/src/text-compat/text-compat.css` line 19 and `button-compat/button-compat.css` line 22). Tailwind token: `--font-basel: "Basel Grotesk", sans-serif` (`packages/tailwind/css/theme.css` line 8).
- **Mono:** `--font-mono: "InputMono-Regular", monospace` (`theme.css` line 9). InputMono is also a commercial face (DJR / Font Bureau). Font files exist only in the mobile app (`apps/mobile/src/assets/fonts/InputMono-Regular.ttf`, `apps/mobile/android/app/src/main/assets/fonts/InputMono-Regular.ttf`, `apps/mobile/android/app/src/main/res/font/inputmono_regular.ttf`); none ship with the web app. Don't copy them.
- **Inter** (SIL OFL, open) is shipped only for the Privy embedded-wallet watermark (`apps/web/index.html` lines 59-67: "Subsetted Inter Regular, fetched lazily only when the Privy watermark renders").
- Global type rendering (`apps/web/index.html` lines 91-100): `html { font-size: 16px; font-weight: 485; text-rendering: optimizeLegibility; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; -webkit-tap-highlight-color: rgba(0,0,0,0) }`; `button { user-select: none }`. Base layer (`packages/tailwind/css/base.css` lines 13-35): `body { text-wrap: pretty }`, `h1–h6 { text-wrap: balance }`, `* { border-color: border; outline-color: ring/50 }`.

### 1.3 Uniswap trademarks and brand assets we must NOT reuse

All under `packages/mycelium/src/assets/` (exported from `assets/index.ts`) unless noted:

- Uniswap logo / unicorn mark: `logos/png/uniswap-logo.png`, `uniswap-logo-large.png`, `uniswap-mono-logo-large.png` (`UNISWAP_LOGO*`), the nav's `NavIcon` (`apps/web/src/app/layout/NavBar/NavIcon.tsx`), app icons `apps/web/public/favicon.png`, `favicon.ico`, `public/images/192x192_App_Icon.png`, `512x512_App_Icon.png`.
- Unichain marks: `logos/png/unichain-logo.png`, `unichain-sepolia-logo.png`; brand colour `--color-network-unichain: #fc0fa4`.
- Product sub-brands: UniswapX (`--color-uniswapx-violet #4673fa`, `--color-uniswapx-purple #7d55fb`), Unitags (`graphics/unitag-*.png`, `unitags-*-banner*.png`), "Unicon" avatar system (`src/unicon/`), "froggy.png", "toucan-intro.png" (Toucan = their auction product), Rive animations in `apps/web/public/rive/`, the Landing page art in `apps/web/src/pages/Landing/`.
- The signature hot pink `#ff37c7` / `#fc72ff` used as `accent1` is Uniswap's brand colour. Using it as our accent would make us look like a Uniswap clone. (Copyright doesn't cover a hex value, but trade dress and confusion do.)
- Third-party logos in `logos/png|svg` (Ethereum, Base, Arbitrum, USDC, MoonPay, Etherscan, Privy...) belong to those projects, not Uniswap; take them from each project's own brand kit, not from this repo.
- Whitepapers / PDFs in `apps/web/public/*.pdf`.

### 1.4 What we may copy vs must recreate

| May take (patterns, values, structure) | Must recreate or replace |
|---|---|
| Token *values*: the neutral/surface/status scales, radii, spacing, z-index ladder, breakpoints, shadow recipes, animation durations and curves, type scale sizes/line-heights/tracking. These are facts/ideas, not expressive code. | Fonts: substitute an open face (see Analysis). |
| Layout ideas: 72px nav, right-anchored account panel (§3.4), mobile bottom sheet, modal anatomy, step-progress review modal, toast placement, table anatomy. | Logo, unicorn, Unicon avatars, Unitag, UniswapX, Unichain, Rive files, landing art, app icons. |
| Interaction patterns: button loading crossfade, skeleton shimmer, hover/press opacity, focus rings. | The pink accent as our brand: pick our own accent1 (keep the *structure* accent1 + accent2 = accent at 8% alpha). |
| Library choices (Radix, vaul, lightweight-charts, Legend List, lucide-react). | Any copy-pasted source file: GPL-3.0 means copying code verbatim would force our repo to be GPL-3.0 (and the packages have no licence grant at all). Re-type the patterns in our own code. |

### Analysis (not from the code)

- Best open substitute for Basel Grotesk: a neo-grotesk with a slightly squarish, humanist feel and good tabular figures. Candidates: **Inter** (OFL, they already ship it), **Geist** (OFL), **Manrope**, **"Instrument Sans"**. To mimic their exact feel, use a variable font and set weights **485 / 535** (Inter variable supports arbitrary weights), which reproduces their "book vs medium" contrast; avoid 600/700.
- Keep our own logo and our own accent colour; that keeps the fidelity in structure, spacing and motion, which is what a judge perceives as "polished", without trade-dress risk.

---

## 2. Design tokens

### 2.1 Where they live

| What | File |
|---|---|
| Raw palette, type scale, radii, icon/image sizes, spacing, z-index, breakpoints (single source) | `packages/tailwind/css/theme.css` (606 lines, `@theme { … }`) |
| Light/dark semantic aliases, shadows, shadcn compat vars | `packages/tailwind/css/variables.css` (`:root` = light, `.dark` = dark, `@theme inline` creates `bg-surface1` etc.) |
| Dark-mode variant, base resets, `font-basel-book/medium` utilities | `packages/tailwind/css/base.css` |
| Keyframes (dialog, sheet, overlay, button loading, view transitions, fade presence) | `packages/tailwind/css/animations.css` |
| Animation curve library (names → durations/springs + CSS equivalents) | `packages/tailwind/src/animations/curves.ts` |
| TS mirror of tokens | `packages/tailwind/src/tokens.ts`, `packages/mycelium/src/token-constants.ts` |
| Web entry that wires it all | `apps/web/src/tailwind.css` (imports `tailwindcss`, `@universe/mycelium/tailwind`, compat CSS; sets `--background: var(--surface1)`) |

Dark mode is class-based: `@custom-variant dark (&:is(.dark *))` (`base.css` line 3). Height variants: `h-short` = `max-height: 736px`, `h-mid` = `max-height: 800px` (`base.css` lines 10-11).

### 2.2 Colour: semantic tokens (light / dark)

From `packages/tailwind/css/theme.css` lines 85-179; aliased in `variables.css`.

| Token | Light | Dark | Use |
|---|---|---|---|
| `surface1` (page/background) | `#ffffff` | `#131313` | page ground, modal bg |
| `surface1-hovered` | `#fcfcfc` | `#1a1a1a` | |
| `surface2` | `#f9f9f9` | `#1f1f1f` | cards, input wells, raised rows |
| `surface2-hovered` | `#f2f2f2` | `#242424` | |
| `surface3` (borders, hover fills, skeleton) | `rgba(19,19,19,0.08)` | `rgba(255,255,255,0.12)` | 1px borders everywhere |
| `surface3-hovered` | `rgba(19,19,19,0.10)` | `rgba(255,255,255,0.16)` | |
| `surface3-solid` | `#f2f2f2` | `#393939` | |
| `surface4` | `rgba(255,255,255,0.64)` | `rgba(255,255,255,0.20)` | glassy overlays |
| `surface5` | `rgba(0,0,0,0.04)` | `rgba(0,0,0,0.04)` | |
| `neutral1` (primary text) | `#131313` | `#ffffff` | |
| `neutral1-hovered` | `rgba(19,19,19,0.83)` | `rgba(255,255,255,0.85)` | |
| `neutral2` (secondary text) | `rgba(19,19,19,0.63)` | `rgba(255,255,255,0.65)` | labels, sub-values |
| `neutral3` (tertiary/disabled text) | `rgba(19,19,19,0.35)` | `rgba(255,255,255,0.38)` | placeholders |
| `neutral3-hovered` | `rgba(19,19,19,0.55)` | `rgba(255,255,255,0.58)` | |
| `accent1` (brand) | `#ff37c7` | `#ff37c7` | primary CTA, links |
| `accent1-hovered` | `#e500a5` | `#e500a5` | |
| `accent2` (brand tint) | `rgba(255,55,199,0.08)` | same | secondary/branded-soft buttons |
| `accent2-hovered` | `rgba(255,55,199,0.12)` | same | |
| `accent2-solid` | `#fff3fc` | `#261621` | |
| `accent3` (deprecated = neutral1) | `#131313` | `#ffffff` | "neutral fills" (black/white button) |
| `accent4` | `#fdaff0` / `accent4-light #fef4ff` | | |
| `success` | `#0c8911` | `#21c95e` | price up, success |
| `success-hovered` | `#06742c` | `#15863c` | |
| `success-secondary` | `rgba(15,194,68,0.06)` | `rgba(33,201,94,0.12)` | success tint bg |
| `warning` | `#996f01` | `#ffbf17` | |
| `warning-secondary` | `rgba(255,191,23,0.10)` | `rgba(255,191,23,0.08)` | |
| `critical` | `#e10f0f` | `#ff593c` | price down, errors |
| `critical-hovered` | `#bf0d0d` | `#ff401f` | |
| `critical-secondary` | `rgba(255,0,0,0.05)` | `rgba(255,89,60,0.12)` | error tint bg |
| `critical-secondary-hovered` | `rgba(255,0,0,0.10)` | `rgba(255,89,60,0.20)` | |
| `scrim` (modal backdrop) | `rgba(0,0,0,0.6)` | same | `theme.css` line 438 |
| `pattern-dots` | `rgba(252,116,254,0.2)` | `rgba(252,116,254,0.08)` | decorative |

Note the system: neutrals are **one ink colour (#131313 or #fff) at different alphas** (100 / 63 / 35 %), and surface3 is the same ink at 8% / 12%. That is why their UI looks so calm and consistent in both themes.

Page background: dark = `rgb(19,19,19)`; light = white (with a radial gradient whose stops are both transparent) (`apps/web/index.html` lines 107-117). `<meta name="theme-color" content="#fff">`.

Full palettes (gray 50–950, pink, red, orange, yellow, brown, green, lime, turquoise, cyan, blue, gold, magenta, purple, violet) are at `theme.css` lines 225-388. Network colours (mode-independent) lines 181-195, e.g. Ethereum `#627eea`, Base `#0052ff`, Arbitrum `#12aaff`, Optimism `#ff0420`, Polygon `#8247e5`; mode-dependent lines 197-219. **There is no Hedera network colour** (searched `rg -i hedera packages/tailwind`: none).

Unicon (generated-avatar) colours, 10 per mode, `theme.css` lines 397-419, with background tint opacity `--unicon-bg-opacity: 0.1216` light / `0.1608` dark (`variables.css` lines 121, 234).

### 2.3 Typography scale

Web scale (`theme.css` lines 25-83), all in rem at 16px, weights 485 (book) and 535 (medium):

| Class | Size | Line height | Weight | Tracking |
|---|---|---|---|---|
| `text-heading-1` | 52px | 50px | 485 | -0.02em |
| `text-heading-2` | 36px | 40px | 485 | -0.01em |
| `text-heading-3` | 24px | 28px | 485 | -0.005em |
| `text-subheading-1` | 18px | 24px | 485 | – |
| `text-subheading-2` | 16px | 24px | 485 | – |
| `text-body-1` | 18px | 24px | 485 | – |
| `text-body-2` | 16px | 22px | 485 | – |
| `text-body-3` | 14px | 18px | 485 | – |
| `text-body-4` | 12px | 16px | 485 | – |
| `text-button-1` | 18px | 24px | 535 | – |
| `text-button-2` | 16px | 24px | 535 | – |
| `text-button-3` | 14px | 20px | 535 | – |
| `text-button-4` | 12px | 16px | 535 | – |

Legacy variants also kept (`theme.css` lines 545-605): `body-5` 10/12px; `button-label-1..4` 18/20.7, 16/18.4, 14/16.1, 12/13.8 px; `monospace` 12/16px. Native adds +1px ramp and line-height scale 1.15 (`token-constants.ts` line 126).

Key observation: **headings are not bold**. Everything is weight 485; only buttons/emphasis use 535. Large numbers (balances, prices) are big and light.

### 2.4 Spacing, radii, sizes

- Spacing scale (px): 0, 1, 2, 4, 6, 8, 12, 16, 18, 20, 24, 28, 32, 36, 40, 48, 60 (`theme.css` lines 496-514, `--ui-spacing-*`; they keep Tailwind's own 4px grid for `p-*` utilities).
- Radii (px): 0, 4, 6, 8, 12, 16, 20, 24, 28, 32, full=999999 (`theme.css` lines 440-451). shadcn compat `--radius: 0.625rem` (10px) with sm/md/lg/xl = 6/8/10/14px (`variables.css` lines 20, 239-242).
- Icon sizes (px): 8, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 56, 64, 70, 100 (`theme.css` lines 465-482).
- Image sizes (px): 12, 16, 20, 24, 32, 36, 40, 48, 64, 100 (lines 484-494).
- Nav height: `--height-interface-nav: 72px` (line 517).

### 2.5 Shadows (`variables.css` lines 10-17, 128-134)

| Token | Light | Dark |
|---|---|---|
| `shadow-short` | `0 1px 6px 2px rgba(0,0,0,.03), 0 1px 2px 0 rgba(0,0,0,.02)` | `0 1px 3px 0 rgba(0,0,0,.12), 0 1px 2px 0 rgba(0,0,0,.24)` |
| `shadow-medium` | `0 6px 12px -3px rgba(19,19,19,.04), 0 2px 5px -2px rgba(19,19,19,.03)` | `0 10px 15px -3px rgba(19,19,19,.54), 0 4px 6px -2px rgba(19,19,19,.4)` |
| `shadow-large` | `0 10px 20px -5px rgba(19,19,19,.05), 0 4px 12px -3px rgba(19,19,19,.04)` | `0 16px 24px -6px rgba(0,0,0,.6), 0 8px 12px -4px rgba(0,0,0,.48)` |
| `shadow-color` / hover | `rgba(0,0,0,.15)` / `.2` | `rgba(0,0,0,.4)` / `.5` |

Shadows are near-invisible in light mode; borders (`surface3`) carry the separation.

### 2.6 Breakpoints (`theme.css` lines 15-23)

`xxs 360` · `xs 380` · `sm 450` · `md 640` · `lg 768` · `xl 1024` · `xxl 1280` · `xxxl 1536` (px, min-width). Height: `h-short ≤736`, `h-mid ≤800`. Web `html { overflow-x: hidden }` only at ≥768px (`index.html` lines 80-85).

### 2.7 Z-index ladder (`theme.css` lines 519-537)

negative -1 · background 0 · default 1 · mask 10 · dropdown 970 · header 980 · sidebar 990 · sticky 1020 · fixed 1030 · modal-backdrop 1040 · offcanvas 1050 · modal 1060 · popover-backdrop 1065 · popover 1070 · tooltip 1080 · overlay 100010 · toast 100020.

### 2.8 Motion

CSS keyframes (`packages/tailwind/css/animations.css`):

| Name | Duration / easing | Motion |
|---|---|---|
| Dialog open | 200ms `cubic-bezier(0.6,0,0.8,1)` | opacity 0→1, translateY 4px→0 (lines 59-89) |
| Dialog close | 150ms same curve | reverse |
| Overlay/backdrop open | 300ms `cubic-bezier(0.4,0,0.2,1)` | opacity + `backdrop-filter: blur(0→4px)` (lines 383-410) |
| Overlay close | 200ms | reverse |
| Sheet in (left/right) | 350ms `cubic-bezier(0.4,0,0.2,1)` | translateX ±100px, opacity, blur 4px→0 (lines 236-301) |
| Sheet out | 250ms | reverse |
| View transition (page) | old: 200ms hide (opacity, +8px, blur 4px); new: 300ms appear after 80ms delay | lines 3-35 |
| Blur-fade-in (mount) | 200ms | opacity, translateY -4→0, blur 4→0 |
| Blur-fade-out (exit) | 300ms with height collapse | |
| Button loading crossfade | text: 200ms out (opacity, +4px, blur 4px); spinner: 200ms in, 50ms delay | lines 183-217 |
| Button state spinner → success check | 200ms crossfade | lines 219-236 |
| Accordion | 170ms `cubic-bezier(0.25,0.46,0.45,0.94)` | `packages/mycelium/tailwind.css` |
| Spinner | 2s linear infinite rotate | `.rotating-svg` |
| Fade presence | 250ms ease-in-out (fade / scale / translate 10px) | lines 412-466 |

Named curves (`packages/tailwind/src/animations/curves.ts` lines 104-133, CSS equivalents): `fast 100ms cubic-bezier(0.17,0.67,0.45,1)` (the hover/press default), `fastHeavy 120ms`, `fastExit 80ms`, `simple 80ms ease-in-out`, `100ms/125ms/200ms/300ms ease-in-out`, `quick 200ms cubic-bezier(0.25,0.46,0.45,0.94)`, `quicker 180ms`, `quickLong 300ms`, `stiff 150ms cubic-bezier(0.17,0.67,0.45,1)`, `bouncy 400ms cubic-bezier(0.34,1.56,0.64,1)`, `semiBouncy 350ms cubic-bezier(0.25,1.25,0.5,1)`, `lazy 500ms cubic-bezier(0.25,0.1,0.25,1)`.

Signature move: **blur + 4px translate + opacity** on every enter/exit (dialogs, sheets, button label swaps, list items). Durations are short: 80–200ms for interaction, 300–350ms for panels.

---

## 3. Layout chrome

Media semantics first: their JS `useMedia()` and the `media-*:` Tailwind variants are **max-width** queries (desktop-first): `media-xl` = `≤1024px`, `media-lg` = `≤768px`, `media-md` = `≤640px`, `media-sm` = `≤450px` (`packages/tailwind/css/compat.css` lines 9-19; `packages/mycelium/src/theme-hooks-compat/tokens.ts` lines 14-31). Plain Tailwind `md:` etc. are min-width.

### 3.1 App shell (`apps/web/src/app/layout/`)

- `Layout.tsx`: CSS grid, rows `auto auto 1fr`, areas `header / main / mobile-bar`; `min-h-[100vh]`. Body column: `max-width: MAX_CONTENT_WIDTH_PX = 1200px` (`apps/web/src/theme/index.tsx` line 1), centred, mobile gutter `APP_BODY_MOBILE_GUTTER_PX = 16px` at ≤640px (`apps/web/src/constants/layout.ts`), plus `padding-bottom: var(--mweb-bottom-inset)` (= `env(safe-area-inset-bottom)`, `apps/web/src/global.css` lines 8-10).
- `Chrome.tsx`: global layers mounted once: `PopupRenderer` (toasts), `ClaimPopup`, `RedirectAfterConnect`, `OnboardingChecklist`, `TopLevelModals`.
- Global scrollbar (`global.css` lines 12-28): 6px wide, transparent track, thumb `gray` radius 8px; `overscroll-behavior: none`.

### 3.2 Header / top nav

`apps/web/src/app/layout/Header.tsx` + `NavBar/index.tsx`.

- Sticky, `z-index: fixed (1030)`; nav row height **72px** (`--height-interface-nav`), horizontal padding 12px (16px at ≤640).
- **Transparent at page top, turns `surface1` with a 1px `surface3` bottom border once scrolled** (`border-bottom-color 0.2s ease-in-out`), except on Portfolio/Explore where it's always opaque (`Header.tsx` lines 27-30, 58-66).
- Three-column grid `minmax(0,1fr) auto minmax(0,1fr)`:
  - **Left**: `CompanyMenu` = logo (+ "Uniswap" wordmark in `accent1`, `subheading1`, hidden ≤1280px) + a 12px chevron that opens a hover dropdown (Products / Protocol / Company / legal / socials) (`NavBar/CompanyMenu/index.tsx`, `MenuDropdown.tsx`: 400px wide, `surface2` bg, radius 12, padding 16). Then `Tabs`: "Trade", "Explore", "Launches", "Pool" in `subheading1` (18px), colour `neutral2` → `neutral1` on hover/active, each opening a hover popover (open delay 75ms, close 150ms) whose items are 48px rows, radius 12, `surface2` bg (`NavBar/Tabs/Tabs.tsx`). Tabs collapse into the company menu at ≤640px (or ≤680px when disconnected) (`NavBar/ScreenSizes.tsx`); the chevron becomes a 24px hamburger.
  - **Centre**: search bar only in the "legacy" variant: a pill **320×40px**, `surface2` bg, 1px `surface3` border, radius 20, search icon 20px `neutral2`, placeholder `neutral2` weight 485, and a `/` keycap hint (20×20, radius 4, `surface3` bg, 12px/535, 60% opacity). Below `min-width: 1560px` it collapses to a 40px round icon button. `/` opens the search modal globally (`NavBar/SearchBar/index.tsx`, `useNavSearchVariant.ts`).
  - **Right**: search (when not centred), preferences menu (disconnected only), testnet badge (when testnet mode is on), then the wallet button `Web3Status`. Gap 12px.
- Nav icon buttons: 40px circle (48px on mobile web), transparent → `surface1-hovered` on hover, 100ms bg transition (`NavBar/NavIcon.tsx`).
- `NAV_CONTROL_HEIGHT = 36px`: search input and wallet button share this height (`constants/layout.ts`).
- Nav dropdowns (`NavBar/NavDropdown/NavDropdown.tsx`): radius 16, 1px border, `surface1` bg, max height `100dvh − 92px`, enter/exit `scale 0.95 + opacity` with the `fast` curve (100ms); **at ≤450px every nav popover becomes a bottom sheet** (`Popover.Adapt when="sm"` → `WebBottomSheet`).

### 3.3 Wallet button states (`apps/web/src/features/wallet/components/Web3Status/index.tsx`)

| State | Look |
|---|---|
| Disconnected | `Button size="small" variant="branded" emphasis="primary"` = filled accent pill, label "Connect" (or "Get started" for new-user flow) (lines 96-121). |
| Connecting | text-only button with `loading` (spinner crossfade) and the identifier at 50% opacity (lines 147-163). |
| Connected | text-only button, transparent bg, `hover:bg-surface5-hovered`: **24px avatar** (`StatusIcon`) + identifier in `body2` (16px). Identifier priority: Unitag → ENS name → `0x1234...abcd` (`useAccountIdentifier.ts`; `shortenAddress` = `0x` + 4 … 4 chars with "..." in `packages/utilities/src/addresses/index.ts` lines 29-121). Address text hidden at ≤1024px, leaving just the avatar. |
| Connected (new-user UX flag) | a "balance pill": 36px tall, radius full, 1px `surface3` border, shows portfolio value in `buttonLabel3`, skeleton placeholder "$0,000.00" while loading (lines 64-91). |
| Pending tx | button swaps (fade in/out presence) to spinner + "N Pending" (`activity.pending`); only shown after a delay so fast L2 txs don't flash: 5s L2 / 10s L1 (`useShowPendingAfterDelay.ts`, `constants/misc.ts` lines 9-10). |

Avatar `StatusIcon` (`features/wallet/components/StatusIcon/index.tsx`): account icon (ENS avatar or generated Unicon) with a 16px **wallet-app mini-icon badge bottom-right** (offset −4px, 2px `surface1` outline), or a 10px green `statusSuccess` dot when two wallets are connected.

### 3.4 Account drawer / "mini portfolio" (`features/wallet/components/AccountDrawer/`)

Not a full-height side drawer any more: it is a **fixed dropdown panel anchored under the nav at the right**: width **368px**, `right: 12px`, `top: header height`, radius **20**, 1px border, max height `100vh − header − 16px`, `z-index: sidebar (990)`; **becomes a bottom sheet at ≤640px** (`index.tsx` lines 16-58, `AdaptiveDropdown adaptWhen="md"`). Enter/exit slides ±20px with opacity, `fastHeavy` 120ms (`components/Dropdowns/AdaptiveDropdown.tsx`). Escape closes it only if it's the top layer. Body scroll locked on mobile web.

Contents when connected (`AuthenticatedHeader.tsx`), padding 16px × 20px:
1. Testnet banner (if on), data-outage banner (if any).
2. Row: **48px avatar** left; right: Settings icon button (24px gear, `neutral2`, hover `surface2`, radius 32) and Power icon button (disconnect; hovering it opens a small menu: "Switch wallet", "Connect Solana wallet", "Disconnect", rows 36px min, radius 8, hover `surface2`) (`DisconnectButton.tsx`).
3. Address display with copy (`AccountDetails/MultiBlockchainAddressDisplay.tsx`).
4. **Total balance**: `AnimatedNumber` (big, digit-roll animation, decimals faded for USD/EUR) + `RelativeChange` (arrow + %/$ change in `success`/`critical`; grey while refreshing, wrapped in `Shine`) (lines 182-205).
5. Two equal action tiles: **Send** / **Receive** (`components/ActionTiles/`).
6. "View portfolio" full-width button → `/portfolio`; "Recent activity" (`subheading2`) with the **3 latest activity rows**; "View all activity" → `/portfolio/activity` (`MiniPortfolio/MiniPortfolio.tsx`, `MAX_RECENT_ACTIVITY_ITEMS = 3`).
7. Unfunded wallet → `EmptyWallet`: "Welcome" title + cards for Buy / Receive / CEX transfer (`MiniPortfolio/EmptyWallet.tsx`).

Sub-pages slide inside the same panel (`DefaultMenu.tsx`): a menu-state machine (MAIN → SETTINGS → LANGUAGE / CURRENCY / PASSKEYS / STORAGE / NETWORK_COST …), animated forward/backward by depth index with a 100ms `TransitionItem`; menu resets to MAIN 250ms after close. Each sub-page uses `SlideOutMenu.tsx`: back arrow 24px left, title `subheading1` centred, optional right icon, 24px gap below.

Settings page (`SettingsMenu.tsx`): sections "Preferences" (theme toggle, language, currency, balances & activity), "Privacy & security" (login methods, recovery phrase, privacy toggles), "Advanced" (network costs auto/custom, storage, **Testnet mode toggle**), then "Log out".

### 3.5 Testnet mode (our mainnet/testnet switch maps here)

- Toggle row in Settings → Advanced, wrench icon (`AccountDrawer/TestnetsToggle.tsx`). Turning it on opens an info modal (wrench in a `surface3` 12-radius tile, title "Testnet mode", description, Close button) (`packages/uniswap/src/features/testnets/TestnetModeModal.tsx`).
- Nav badge while on: 24px-ish tile, **`statusSuccess2` (green tint) bg, 1px dashed `statusSuccess` border, radius 8**, green wrench 16px; tooltip "You are in testnet mode. Toggle this off in settings."; click opens Settings in the drawer (`NavBar/TestnetMode/TestnetModeTooltip.tsx`).
- Banner at the top of the drawer: 44px high, green tint, dashed bottom border, wrench + "You are in testnet mode" in `body3` green (`packages/uniswap/src/components/banners/TestnetModeBanner.tsx`; height constant in `packages/uniswap/src/features/settings/hooks.ts` line 26).
- Disconnect resets testnet mode to off (`DisconnectButton.tsx` `useOnDisconnect`).

### 3.6 Mobile

- **No bottom tab bar.** Navigation on mobile is the company-menu hamburger → bottom sheet (`CompanyMenu/MobileMenuDrawer.tsx`).
- `MobileBottomBar` (`components/MobileBottomBar/MobileBottomBar.tsx`) is a **contextual action bar** shown at ≤1024px on token/pool detail pages (e.g. Buy/Sell): fixed bottom, padding 12/16px + safe-area inset, max height 100px, `z-index: dropdown`, slides out on scroll via `bottom` transition 500ms `cubic-bezier(0.25,0.1,0.25,1)`.
- Popovers, menus, the account drawer and selectors all **adapt to bottom sheets** at ≤450px or ≤640px.

### 3.7 Footer

Only on the landing page (`pages/Landing/sections/Footer.tsx`); app pages have **no footer** (those links live in the company-menu dropdown). Footer anatomy: socials row (32px icons, colour wiggle on hover), 4 link columns 130px wide (`buttonLabel2` title, `body2` `neutral2` links, gap 5px), separator, then "© year - Uniswap Labs" (`body3`) + policy links (`body3` `neutral2` → `neutral1` hover, 100ms). Padding 0 48 40 (40 at ≤768, 24 at ≤450).

---

## 4. Wallet connection flow

Entry: the Connect button toggles the **same account panel** (§3.4). When disconnected, `MainMenu` renders `WalletModal` inside it (`AccountDrawer/MainMenu/MainMenu.tsx`), so "connect" is a dropdown panel on desktop and a bottom sheet on phones, never a centred modal.

Files: `apps/web/src/features/wallet/components/WalletModal/*`, ordering in `apps/web/src/connection/hooks/useOrderedWalletConnectors.ts`, connect mutation `connection/hooks/useConnectWallet.ts`, chain switch `connection/hooks/useSelectChain.ts`.

### 4.1 Standard modal (`StandardWalletModal.tsx`, `WalletModalLayout.tsx`)

- Panel `surface1`, padding 16, gap 16. Title "Connect a wallet" (`subheading2`, 16px).
- First block: Uniswap's own wallet options (`UniswapWalletOptions.tsx`, branded rows; skip for us).
- A divider toggle "Other wallets" with chevrons-in/out (separator — label `body3 neutral2` — separator) that expands/collapses the list (max-height + opacity transition, `transitions.duration.medium`).
- Wallet list (`WalletOptionsGrid.tsx`): a single block with **radius 16 and overflow hidden**, rows separated by 1px `Separator` (or 2px `surface1` gaps in the embedded-wallet variant) → it reads as one grouped card.
- Row (`WalletConnectorOption.tsx` lines 200-256): `surface2` bg → `surface2-hovered`; padding 12px × 18px (12 × 12 in embedded variant); **icon 40px** (32px embedded variant) radius 8 with 1px `surface3` border; name in `body2`; right side shows, in priority: **16px accent spinner while pending → "Recent" in `accent1` `body4` → "Detected" in `neutral2` 12px** (hidden ≤360px). Pending row is disabled; others dim to 50% only when disabled and not pending.
- Footer: legal line "By connecting a wallet, you agree to … Terms of Service … Privacy Policy" in `body4 neutral3`, centred (`PrivacyPolicyNotice.tsx`).

### 4.2 Ordering (`useOrderedWalletConnectors.ts`)

1. Recent wallet first (sorted by `recentConnectorId`; if the Uniswap-mobile row is shown, the recent wallet is lifted above it, `WalletOptionsGrid.tsx` lines 27-44, 85-88).
2. Detected injected (EIP-6963) wallets, own extension prioritised; Coinbase's injected entry hidden (reached via SDK instead).
3. Then WalletConnect → MetaMask SDK → Coinbase SDK → Binance (desktop shows these under "Other wallets"; mobile web inlines them).
4. On mobile web with exactly one injected wallet (in-app browser), only that one is shown.
5. Wallets already connected on the requested platform are filtered out.

### 4.3 Embedded wallet / passkey variant (`EmbeddedWalletModal.tsx`)

Connect view: centred title → wallet grid (with "Other wallets" row: 32px `accent2` tile + wallet glyph `accent1`, chevron right) → "or" divider (separators + `body4 neutral3`) → **"Create account"** full-width `branded` medium button → "Log in" text link with passkey icon in `accent1` (hover `accent1-hovered`).
Log-in view: back arrow + bordered "Help" chip (radius 12) → 48px `accent2` tile with person icon `accent1` + "Log in" `subheading1` → "Continue with passkey" branded button (spinner while pending) → "or" → grouped rows (radius 16, 2px gaps): Apple, Google, Email. Privy powers this (`features/wallet/privy/`).

### 4.4 Pending / error states

- Pending: the row's own spinner (4.1). For dual-VM wallets a small modal `PendingWalletConnectionModal/PendingWalletConnectionModal.tsx`: close X top-right, **48px wallet icon with a pulsing accent1 ripple (scales to 1.5×)** (`WalletIconWithRipple.tsx`), title "Connect to {wallet}" `subheading1`, "Complete connection in your wallet" `body2 neutral2`; content crossfades between steps; height animates 200ms (`HeightAnimator`).
- Error: `ConnectionErrorView.tsx` → `WarningModal` severity Low: "Connection error" / "Connection attempt failed. Please try again, following the steps to connect in your wallet." with **"Try again"** (retries the same wallet) and "Close".
- After connect: the panel closes and returns to MAIN; a "recently connected" popover anchored under the wallet button may show (`Web3Status/RecentlyConnectedModal.tsx`, offset 8px).

### 4.5 Account switching, disconnect, wrong network

- Switch: hover the power icon → "Switch wallet" (opens `SwitchWalletModal.tsx` in the panel) / "Connect {platform} wallet"; disconnect row last (`DisconnectButton.tsx` lines 80-200).
- Disconnect: also signs out passkey session, turns testnet mode off, closes the panel (`useOnDisconnect`).
- **Wrong network is not a blocking screen.** They switch the wallet's chain **on demand at action time** (`useSelectChain.ts`: `wallet_switchEthereumChain` with a 60s timeout); on failure (not user rejection) they push a `FailedSwitchNetwork` toast. Chain choice lives in the swap form / network filter, not in the header. There is **no "Switch network" CTA** in the swap form's label priority (`useSwapFormButtonText.ts`, see §8.2): the button keeps reading "Review" / "Swap" and the switch request fires when the user presses it. The only platform-mismatch label is "Connect to {platform}" (e.g. an EVM wallet connected but a Solana token selected).

---

## 5. Modals, sheets, review flow, toasts

### 5.1 Base modal (web) — `packages/uniswap/src/components/modals/Modal.web.tsx` → `packages/ui/src/components/modal/AdaptiveWebModal.web.tsx`

- Radix Dialog underneath. Desktop: centred card, **max-width 420px**, `width: calc(100vw − 32px)`, margin 16, max-height `calc(100vh − 32px)`, **radius 16**, `surface1` bg, **1px `surface3` border**, `shadow-short`, padding **24px horizontal × 16px vertical** (Modal passes `p=$spacing24` by default; `$spacing12` at ≤640), inner gap 4. Overflow scrolls with the thin scrollbar.
- Scrim: `$scrim` = `rgba(0,0,0,0.6)` at **opacity 0.5** by default.
- Motion (`AdaptiveWebModalInternals.web.tsx` lines 17-52): overlay fade 300ms ease-in-out; content enters **from 12px below, 100ms `cubic-bezier(0.17,0.67,0.45,1)`**, exits 10px down in 80ms. Top-aligned variant (`alignment="top"`, 16px from top) slides from above. Children unmount only after the 200ms close animation (`WEB_MODAL_ANIMATION_MS`).
- **≤640px it becomes a bottom sheet** (`WebBottomSheet.web.tsx`): `surface1`, top corners radius 16, handlebar **32×4px `neutral3` pill**, padding 24/16, sheet slides up 200ms ease-in-out, scrim fades 500ms `cubic-bezier(0.25,0.1,0.25,1)`, drag to dismiss; max height `100dvh − 72px`. Close X is hidden in sheet mode (`ModalCloseIconCompat.web.tsx`: hidden below `sm`).
- Focus: Radix focus trap, focus restored to the opener on close (`useRestoreFocusOnClose`), visually hidden `Dialog.Title` for a11y, Escape closes, scroll locked (`RemoveScroll`). Nested modals stack one z-layer above their host (`EffectiveModalOrSheetZIndexContext`).
- Close icon: X **24px `neutral2` → `neutral2-hovered`** (`packages/mycelium/src/modal-close-icon/props.ts` lines 35-38).
- Header pattern `GetHelpHeader` (`packages/uniswap/src/components/dialog/GetHelpHeaderContent.tsx`): [back arrow 24 `neutral2`] [title `body2`] … ["Get help" chip: 1px `surface3` border, radius 12, 8×6 padding, envelope icon 16 + `buttonLabel4`] [X].
- Info/confirm dialog body `DialogContent.tsx`: **48×48 icon tile, radius 12, `surface2` bg** → title `subheading1` → body `body3 neutral2` → optional "Learn more" link; buttons row `DialogButtons.tsx`: secondary (left) + primary (right), `size="small"`, min-height 36, gap 8, equal width.
- Warning severities (`packages/uniswap/src/components/modals/WarningModal/getAlertColor.ts`): None/Low → neutral text on `surface2`; Medium → `statusWarning` on `statusWarning2`; High → `statusCritical` on `statusCritical2`; Blocked → `neutral1` on `surface3`.
- Newer shadcn-style primitives in mycelium (for new code): `components/dialog.tsx` (radius 20, `px-6 pt-4 pb-6`, gap 16, title `text-subheading-1`, description `text-body-3 text-neutral2`, close 24px hit-area `active:scale-90`, overlay `bg-black/50` with 4px backdrop blur, enter 200ms opacity + 4px rise), `components/sheet.tsx` (side sheets: title `text-heading-3`, 350/250ms blur-slide), `components/drawer.tsx` (vaul bottom drawer: `rounded-t-20`, `bg-surface1 border-surface3`, 32×6px `surface3` handle, overlay blur 4px).

### 5.2 Transaction review + progress (approve → sign → submit)

Product-neutral building blocks live in **`packages/transactions-ui/src/common/`** (`ReviewSummary`, `DetailRow`, `NetworkCostRow`, `ExchangeRate`, `WarningLine`, `ErrorView`, `AmountInput`, `CurrencyInputPanel`, `TokenSelectButton`, `SettingsSheet`, …). This is the best single folder to study.

1. **Summary header** (`ReviewSummary/ReviewSummary.tsx`): title "You're swapping" `body2 neutral2` + 20px close X; then **amount row**: amount + symbol in **`heading3` (24px)** with **40px token logo on the right**, fiat below in `body2 neutral2`; a 20px `neutral3` arrow-down; output row the same. States: `indicative` (amount `neutral2`), `dimmed` (stale quote, `neutral3`). Loading: skeleton bars 96×28 and 72×18; whole row skeleton 60px. Cross-chain: network logo 16 + network name in brand colour `buttonLabel3` above the amount.
2. **Detail rows** (`DetailRow/DetailRow.tsx`): label `body3 neutral2` left, value `body3 neutral1` right, gap 12; optional struck-through old value, one-line caption, trailing 16px chevron when pressable (e.g. network cost opens gas editor); skeleton while indicative. Rows used: Rate, Fee, Network cost, Max slippage, Order routing, Price impact.
3. **CTA**: full-width large button "Swap"; while submitting a "Submitting…" label (`SwapReviewFooter/DelayedSubmissionText.tsx`, adds "keep this window open" after a delay); critical `body4` line if a wallet action is pending.
4. **Progress steps** (`packages/uniswap/src/components/ConfirmSwapModal/ProgressIndicator.tsx` + `steps/StepRowSkeleton.tsx`): appears (opacity fade, `quicker` 180ms) below a divider labelled "Continue in your wallet" (`body3 neutral2` between separators). Each step row is **40px tall** with a **24px icon** (token logo or step icon):
   - `Preview` (future): grey `neutral3` placeholder circle, title `body3 neutral2`.
   - `Active` (waiting for wallet): icon with **pulsing `accent1` ripple**, title `body2 neutral1` (e.g. "Approve in wallet", "Sign message in wallet", "Confirm swap in wallet"), optional `accent1` "Why do I have to approve…" link, right side "Step 1 of 3" in `body4 neutral3`.
   - `InProgress` (submitted): icon inside a **spinning border ring** (`SpinningBorderIcon`), title e.g. "Approval pending" / "Swap pending…".
   - `Complete`: placeholder + **20px green check** (`statusSuccess`) on the right, title past tense ("Approved USDC").
   - `Failed` / `Replaced`: small "Failed" badge (radius 6, `statusCritical` on `statusCritical2`).
   - Steps are joined by a **2px vertical dotted line in `neutral3`** (`StepRowSeparator`). Optional countdown timer `mm:ss` (14px/500) for steps with deadlines.
   - Step titles per status: `steps/Approve.tsx` lines 22-28, `steps/Swap.tsx` lines 50-54.
5. **Error** (`transactions-ui/src/common/ErrorView/ErrorView.tsx`): 48px tile (radius 12, `neutral1` at 12% alpha) with alert triangle 24 → title → message `body3 neutral2` centred → `accent1` "Learn more" → full-width secondary "Try again".
6. **Success** on web: modal closes; the pending → success toast (5.4) and the wallet button's "1 Pending" state carry the feedback.

### 5.3 Token selector (`packages/uniswap/src/components/TokenSelector/TokenSelector.tsx`)

- Modal **400×700px max** (v2 revamp 640×536, `TokenSelectorV2/constants.ts`), padding 0, full-height sheet on mobile web.
- Header: "Select a token" `subheading1` + close X; search field (`features/search/SearchTextInput.tsx`): **min-height 48, radius 16, `surface2` bg, 1px `surface5` border, padding 12/16, 20px search icon `neutral2`, placeholder "Search tokens" `neutral2`**.
- Sections (`components/lists/SectionHeader.tsx`): header row 40px, `subheading2 neutral2` with a 16px icon (clock = recent, trend-up = trending, coins = your tokens), padding 12/4/20. Recent searches max 4, trending max 8 (`TokenSelector/constants.ts`).
- Row (`components/lists/items/OptionItem.tsx`): padding 8 inside 12px side gutter, **radius 16, hover `surface1-hovered`**, logo (40px) + title `body1 neutral1` (ellipsized) + subtitle `body3 neutral2/neutral3` (symbol, shortened address), right: balance `body1` + fiat `body3 neutral2`, or price + `RelativeChange` 1d %; selected token shows a 20px `accent1` check. Full keyboard nav (↑/↓/Enter) with the focused row painted `surface1-hovered`. Disabled rows 50% opacity.
- Loading: 7 skeleton rows (~64px each) so the sheet doesn't jump. Empty: `NoResultsFound.tsx`.

### 5.4 Toasts / popups (`apps/web/src/app/layout/Popups/`)

- Library: **`sonner`**, `position="top-right"`, `expand`, top margin 32px, pause when page hidden (`PopupRenderer.tsx`). Default auto-dismiss **10s** (`DEFAULT_TXN_DISMISS_MS`), 5s for L2.
- Activity toast (`PopupContent.tsx` lines 111-190): **width 348px** (`utils/popups/constants.ts`), row height 68, `surface1`, 1px `surface3` border, **radius 16**, padding 12/16; left = token/portfolio logo (pending variant shows a spinner ring; on success the thumbnail pops in with scale 0.75→1, `bouncy` 400ms `cubic-bezier(0.34,1.56,0.64,1)`); title `body2 neutral1` ("Swapped", "Approved"), descriptor `body3 neutral2` ellipsized ("1 ETH for 3,000 USDC"); 16px X top-right (hidden while pending); **click opens the block explorer** for the hash. Opacity/transform transitions 300ms; full width centred at ≤450px.
- Generic `Toast.tsx`: same chrome with `shadow-medium`, gap 20, title `subheading2`, description `body3 neutral2`, action text `body3 accent1`, close X 16. Types: Transaction, Plan, Order, FailedSwitchNetwork, SwitchNetwork, Bridge, Error, Success, Unhide (`PopupItem.tsx`).

---

## 6. Data display

### 6.1 Price chart (`apps/web/src/components/Charts/`)

- Library: **`lightweight-charts` 5.2.1** (`apps/web/package.json` line 225). Also in the tree: `d3` 7.6.1 and `@visx` (older charts). Attribution logo turned **off** (`attributionLogo: false`); note that lightweight-charts' Apache-2.0 licence still asks for TradingView attribution, see Analysis.
- Base options (`ChartModelCore.ts` lines 226-278): text colour `neutral2`, transparent background, **all grid lines hidden**, time scale without border or ticks (`timeVisible`, fixed left/right edges), right price scale **only on large screens**, no border, `scaleMargins` top 0.32 / bottom 0.15 (lines 20-21) so the header overlay never covers the line. Crosshair mode **Magnet**, vertical/horizontal lines solid 1px `surface3`, crosshair labels hidden. Mouse-wheel pans, wheel-zoom off, pinch-zoom on.
- Line/area series (`PriceChart/PriceChartModel.ts` lines 350-380): line colour = the token's colour (`accent1` fallback), **width 2**, **stepped when fewer than 20 points, curved otherwise**; area gradient from the line colour at top to transparent `surface1` at the bottom; no price line, no last-value label.
- Candles: up `statusSuccess`, down `statusCritical`, rounded bodies, no border/wick outline.
- Min/max markers: dashed 2px `surface3` price lines with a `surface3Solid` axis label.
- Hover marker (`CustomHoverMarker.tsx`): **16px halo at 20% alpha + 10px dot with 2px `surface1` border**, in the line colour.
- Live dot (`LiveDotRenderer.tsx`): 10px dot + two pulse rings scaling 1→3, opacity 0.5→0, **2s ease-in-out infinite**, second ring delayed 0.5s.
- Header overlay (`ChartHeader.tsx`): absolutely positioned top-left; price as `AnimatedNumber` in `heading2` (36px); below it the delta (`PriceChart/PriceChartDelta.tsx` + `components/DeltaArrow/DeltaArrow.tsx`: 16px arrow, up `statusSuccess` (rotated 180°), down `statusCritical`, zero `neutral3`); while scrubbing, the hovered date shows in `subheading2 neutral2` and the number roll animation is disabled.
- Tooltip (`ChartTooltip.tsx`): `surface5` bg, `backdrop-filter: blur(8px)`, radius 8, 1px `surface3`, padding 8.
- Controls (`pages/TokenDetails/components/chart/ChartControls.tsx`): left = chart-type toggle (price / volume / TVL) + line/candle toggle; right = time-range `SegmentedControl` with `HOUR / DAY / WEEK / MONTH / YEAR / MAX` (`timeLabels.ts` `ORDERED_TIMES`); prefetches a range on hover; re-selecting the active range refits the view. ≤768px the time selector goes full width; ≤640px both controls become `DropdownSelector`s.
- Other charts in the folder: `SparklineChart/` (table column), `VolumeChart/` (bars), `StackedLineChart/`, `BandsIndicator/`.

### 6.2 Chart states (same folder)

| State | Look | File |
|---|---|---|
| Loading | Static SVG skeleton (viewBox width 726): price bar 180×32 r4, delta bar 80×13 r4, x-axis ticks 7%×6 r3, y-axis ticks 24×6 r3 at fifths, plus a faded placeholder line | `LoadingState.tsx` lines 84-140 |
| Missing data | Centred card over the skeleton: radius 20, **1.3px border**, padding 12 (right 20), gap 12, `ChartBarCrossed` icon tile, title **"Missing chart data"** `subheading2 neutral1`, body `body3 neutral2`, fades in (`animate-spore-enter-fade-in`) | `LoadingState.tsx` lines 40-72; string `chart.missingData` (`en-US.json` line 289) |
| Unavailable | Disabled skeleton (no axes) + small pill: radius 8, `backdrop-filter: blur(2px)`, `ChartBarCrossed` 16 `neutral2` + **"Chart unavailable"** `body4 neutral2` | `ChartUnavailableOverlay.tsx`; `chart.unavailable` line 303 |
| Stale | Pill pinned 40px above the chart bottom: radius 16, padding 12, `surface4` bg, 1px `surface3` border in light mode only, `ChartBarCrossed` 16 + **"Data may be outdated"** `body3 neutral1` | `StaleBanner.tsx`; `common.dataOutdated` line 464 |

### 6.3 Tables (`apps/web/src/components/Table/`, built on `@tanstack/react-table`)

- Row height **56px desktop / 48px mobile**, **2px gap between rows**, sticky-header spacer 12px (`constants.ts`).
- Rows are **separate rounded tiles, radius 12**, background transition 0.1s, hover `surface1-hovered`, selected `surface3`; header cells padding-y 12 (`styled.tsx`).
- Sortable header (`shared/SortableHeader.tsx`): text `body3 neutral2` → `neutral1` when it's the active sort; arrow up/down in `neutral1`, at 50% opacity on hover, 80ms.
- Filter dropdown (`Filter.tsx`): **240px wide, padding 8, radius 12, `surface2` bg, 1px `surface3`**, rows padding 10/8, radius 8, hover `surface3`; becomes a bottom sheet ≤640px.
- Loading: skeleton rows that keep each column's shape (`TableBody.tsx`); on error fewer skeleton rows are drawn under the error card.
- Error (`ErrorBox.tsx`): centred card **320px**, radius 20, `surface5` bg + `blur(24px)`, `ChartBarCrossed` icon tile, title `subheading2`, body `body3`, a "Retry" button.
- Empty cell: an **em dash** in `body3 neutral2` (`pages/Portfolio/EmptyTableCell.tsx`).

### 6.4 Stats grid (token page; `pages/TokenDetails/components/info/StatsSection.tsx`)

Title "Stats" in `heading3`. Each stat: label `body3 neutral2` (with a hover tooltip when it has a description), value 8px below as `AnimatedNumber` in **`heading3` (24px)**. Wrapped flex grid, gap 20, row gap 24; fades in (`fadeIn` preset). Skeleton per tile: 80×16 bar over a 116×32 bar radius 8. No data → text in `neutral3`.

### 6.5 Number formatting (`packages/utilities/src/format/localeBasedFormats.ts`, enum in `types.ts`)

Called through `useLocalizationContext()` (`convertFiatAmountFormatted(value, NumberType.X)`, `formatCurrencyAmount`, `formatPercent`), all `Intl.NumberFormat` with the user's locale and currency.

| NumberType | Rules (value → format) | Lines |
|---|---|---|
| `TokenNonTx` (balances in lists) | 0 → "0"; <0.001 → "<0.001"; <1 → 3 decimals; <1M → 2 decimals; <1e15 → compact 2 decimals ("1.23M"); else ">999T" | 518-531 |
| `TokenTx` (amounts in review/tx) | 0 → "0"; < floor 0.00001 → "<0.00001"; <1 → 2–5 decimals; <10,000 → 6 sig figs, 2 decimals; else 2 decimals | 534-547 |
| `FiatTokenPrice` | 0 → "$0"; <$0.00000001 → "<$0.00000001"; <$1 → 3 sig figs; <$1M → 2 decimals; <1e15 → compact 2 decimals ("$1.23M"); else ">$999T" | 618-631 |
| `FiatTokenStats` (TVL, volume, market cap) | **0 → "-"** (treated as missing); <$0.01 → "<$0.01"; <$1,000 → 2 decimals; then compact 1 decimal ("$1.2M"); cap ">$999,999T" | 636-658 |
| `PortfolioBalance` | 0 → "$0"; everything else 2 decimals (never compact) | 721-726 |
| `Percentage` | whole number or 2 decimals | 728-731 |

- Faded decimals (`apps/web/src/components/ValueWithFadedDecimals/ValueWithFadedDecimals.tsx`): the integer part in the text colour, **decimal separator + decimals in `neutral2`** (with a custom colour: decimals at 60% opacity, `AnimatedNumber/utils/getCharDisplayColor.ts`).
- Subscript zeros (`apps/web/src/components/SubscriptZeroPrice.tsx`): from **4 leading zeros**, `0.00001024` renders as `0.0₄1024`; subscript offset 3px (5px in headings).
- `RelativeChange` (`packages/uniswap/src/components/RelativeChange/RelativeChange.tsx`): caret `n`/`s` + absolute %, optional "$x (y%)"; colours `statusSuccess` / `statusCritical`; grey while refreshing.
- `AnimatedNumber` (`packages/uniswap/src/components/AnimatedNumber/`, `animationConfig.ts`): per-digit roll, **180ms ease-in-out, 40ms stagger per character, slide 50% of digit height** with opacity; balance change flashes green/red (fade in 250ms, hold 50ms, fade out 310ms); no stagger on first mount; `prefers-reduced-motion` turns the roll off (`web/keyframes.ts`); tabular numerals when animation is disabled.

### 6.6 Logos (`packages/uniswap/src/components/CurrencyLogo/`)

- Token logo (`TokenLogo.tsx`): circle (default 40px), image cropped to the circle, a 96% white disc behind it once the image loads (so transparent PNGs don't show the page through).
- **Fallback when the image fails: a circle filled with a colour derived from the token name/symbol (`useColorSchemeFromSeed`) with the first ≤3 characters of the symbol**, font 17px × (2/n for 3 characters), weight 500, horizontal padding 8 (capped at size/4) (lines 44-64, 197-260).
- **Network badge**: bottom-right (offset bottom −2, right −3), **40% of the logo size** (`STATUS_RATIO = 0.4`, `constants.ts`), squircle radius = 30% of its outer size, **1.5px `surface1` border** cutting it out of the token logo (`badgeSizeUtils.ts`, `NetworkLogo.tsx`).
- **Testnet token**: a **dashed `neutral3` ring** of width size/15 around the logo, logo shrunk by 4px (lines 46-47, 178-191, 302-316). Useful precedent for marking testnet assets.
- Loading: a round skeleton box the size of the logo.
- Others: `SplitLogo.tsx` (two halves), `TokenLogoPair.tsx`, `LogoWithTxStatus.tsx` (activity rows: logo + status badge).

### 6.7 Times and dates (activity)

`packages/uniswap/src/components/activity/hooks/useFormattedTime.ts`: under an hour → "**12m**" (ceil minutes, refreshed every minute); under 24h → short time ("3:41 PM"); older → "Month Day". On row hover the cell swaps to weekday-date + time on two lines (`pages/Portfolio/Activity/ActivityTable/TimeCell.tsx`). All `body3 neutral2`.

### Analysis (not from the code)

- The chart recipe is cheap to reproduce exactly with lightweight-charts: no grid, magnet crosshair, 2px line with a fade-to-transparent area, top-left overlay header with a rolling number. For an outcome-probability chart, swap the price for "62% YES" and keep everything else.
- lightweight-charts is Apache-2.0 and its NOTICE asks for TradingView attribution; Uniswap turns the logo off, so if we do the same we should credit TradingView in the README/about page.
- `FiatTokenStats` "0 → -" is a judgement worth copying for agent stats (zero trades = "-" not "$0.00").

---

## 7. States

### 7.1 Skeletons

- **Shimmer** (`packages/mycelium/src/shimmer/shimmer.css`, `Shimmer.web.tsx`): a CSS mask gradient at −75°, stops 0.5 / 1 / 0.5 alpha, mask size 200%, **1s linear infinite**, sets `aria-busy`.
- **Text placeholders** (`text-loader-wrapper/TextLoaderWrapper.web.tsx`, `text-compat/compile.ts` lines 93-94): the real text is rendered invisible to size the box, and a **pill bar (radius full, `surface3`, inset 5% top and bottom)** sits on it. `Text loading` + `loadingPlaceholderText="$0,000.00"` is the idiom (the wallet balance pill uses exactly that).
- Ready-made loaders (`loader-compat/loaders.tsx`): `TokenLoader` (logo circle + two bars), `TransactionLoader`, `WalletLoader`; `flex-loader-compat` default `neutral3` radius 12; `Loader.Box` for arbitrary shapes. Lists reserve the final row count (token selector: 7 rows) so nothing jumps.
- Page skeletons mirror the real layout (token page: `pages/TokenDetails/components/skeleton/Skeleton.tsx`, `LoadingBubble` blocks).

### 7.2 Empty

- Table cells: em dash. Stats: "-". Search: "No results found." (`common.noResults`, `en-US.json` line 611).
- Unfunded wallet in the account panel: `EmptyWallet` ("Welcome" + Buy / Receive / CEX-transfer cards) (§3.4).
- **Disconnected portfolio** (`pages/Portfolio/ConnectWalletBanner.tsx`, `components/AnimatedStyledBanner/AnimatedStyledBanner.tsx`): a **216px-high banner, `accent2` background with a grid SVG, radius 24, margin-top 40**; centred "**Connect a wallet** to view your portfolio" (`body2`, first half `neutral1`, second half `neutral2`) above a **branded primary medium "Connect" button, 164px wide** that opens the account panel. Decorative emblems (71px, `accent1`) rotate in with 300ms ease-out, staggered 50ms; hidden ≤640px.

### 7.3 Error

Every error surface follows the same anatomy: **icon tile → title → one-line explanation → one recovery action**.
- Data: table `ErrorBox` (Retry), chart "Missing chart data" card (§6.2).
- Transaction: `ErrorView` with "Try again" (§5.2).
- Connection: `ConnectionErrorView` with "Try again" + "Close" (§4.4).
- Async failures: error toasts (`PopupItem.tsx` type `Error`, `FailedSwitchNetwork`); "Failed to copy to clipboard" notification (`notification.copied.failed`, line 1929).
- Inline warnings in forms: `WarningLine` (`transactions-ui/src/common/WarningLine/`): 16px (or 20px) icon + `body3` text, coloured by severity (§5.1 severity table).

### 7.4 Disabled reasons: the CTA explains itself

The main button never sits disabled without saying why. Label priority in `packages/uniswap/src/features/transactions/swap/components/SwapFormButton/hooks/useSwapFormButtonText.ts` (strings from `packages/uniswap/src/i18n/locales/source/en-US.json`):

1. Permissioned pool → "Verify identity" (`permissionedPool.verifyIdentity.cta`).
2. New-user flow → "Get started" (line 522).
3. Geo-blocked review → "Review".
4. A blocking warning's own text (e.g. insufficient gas, unsupported token).
5. Empty wallet nudge → "Add funds to swap" (line 936).
6. Quote still finalising → "Finalizing quote..." (line 3928).
7. Disconnected → "Get started" / "Connect" / "Connect wallet" (lines 443, 451).
8. Wallet on the wrong platform → "Connect to {{platform}}" (line 450).
9. No token → "Select a token" (line 688).
10. No amount → "Enter an amount" (line 609).
11. Balance (or gas) short → "Not enough {{tokenSymbol}}" (line 550).
12. Otherwise → "Review" (line 3869).

Colours (`useSwapFormButtonColors.ts`): **disabled → default variant (grey `surface2` fill, `neutral2` text)**; **disconnected → branded (accent)**; enabled → token colour or branded. There is no greyed-out button with a tooltip: the label is the reason.

### 7.5 Pending

- Wallet button: "N Pending" with spinner, shown only after 5s (L2) / 10s (L1) (§3.3).
- Review modal: step rows Active → InProgress (spinning ring) → Complete (§5.2).
- Button: label crossfades to a spinner (200ms, blur + 4px), `pointer-events: none`, grey fill (§2.8, §8.1).
- Activity row: `SpinningLoader` 16px `accent1` + pending label in `body3` (`pages/Portfolio/Activity/ActivityTable/TransactionTypeCell.tsx` lines 93-94); "likely to fail" variant with a 16px `statusWarning` triangle (lines 78-79).
- Toast: pending variant with spinner ring around the logo, no close button until it resolves (§5.4).

### Analysis (not from the code)

- The disabled-reason ladder is the single most "Uniswap-feeling" behaviour after the visual tokens. Our trade panel should build the same ladder: Connect wallet → Switch to Hedera testnet/mainnet (we need one; they don't) → Select outcome → Enter an amount → Not enough HBAR/USDC → Associate token (Hedera-specific) → Review.
- Pending states are spread over four surfaces (button, step list, wallet pill, toast). For agent-run trades the same four map cleanly: the agent card's own spinner, the decision-log row, a header "1 running" pill, and a toast with the HashScan link.

---

## 8. Buttons, inputs, tabs, toggles, dropdowns, tooltips, segmented controls, badges

### 8.1 Buttons (`packages/mycelium/src/button-compat/compile.ts`, `variantEmphasisHash.ts`)

Variants `default | branded | critical | warning` × emphasis `primary | secondary | tertiary | text-only`.

| Size | Gap | Radius | Padding (x × y) | Text (size/line, weight 535) | Icon | Height (computed, mine) |
|---|---|---|---|---|---|---|
| xxsmall | 4 | 12 | 6 × 6 | 12 / 13.8 | 13.8 | ≈27 |
| xsmall | 4 | 12 | 12 × 8 | 12 / 16.1 | 16.1 | ≈34 |
| small | 8 | 12 | 12 × 8 | 14 / 16.1 | 16.1 | ≈34 |
| medium | 8 | 16 | 16 × 12 | 16 / 20.7 | 20.7 | ≈47 |
| large | 12 | 20 | 20 × 16 | 18 / 20.7 | 20.7 | ≈55 |

| Variant / emphasis | Background | Text | Hover |
|---|---|---|---|
| default primary | `neutral1` | `surface1` | `neutral1-hovered` |
| default secondary | `surface3` | `neutral1` | `surface3-hovered` |
| default tertiary | transparent + 1px `surface3` border | `neutral1` | border/bg hovered |
| branded primary | `accent1` | white | `accent1-hovered` |
| branded secondary | `accent2` | `accent1` | `accent2-hovered` |
| critical primary | `statusCritical` | white | hovered |
| critical secondary | `statusCritical2` | `statusCritical` | hovered |
| warning primary | `statusWarning` | `surface1` | hovered |

- Always a 1px border (transparent unless tertiary) so heights match across variants.
- Motion: `transform, filter` 100ms `cubic-bezier(0.17,0.67,0.45,1)`; **press = scale 0.98**; focus-visible = 1px outline, offset 2, scale 0.98. Colours are not transitioned (repo rule).
- Disabled and loading share a look: bg `surface2`, text `neutral2`, cursor default, `pointer-events: none`. Spinner `sbtn-spin` 1s `cubic-bezier(0.83,0,0.17,1)`.
- `fill` defaults to true (button grows to fill a row); full-width CTAs are just `size="large"`.
- Icon buttons / pressable rows: `TouchableArea` (`packages/mycelium/src/touchable-area/resolve.ts`): **press scale 0.98, focus scale 0.98 with a 1px `neutral3` outline offset 1**; variants `filled` (`surface3`), `raised` (1px `surface3` border + soft shadow), `floating` (`surface5` + `blur(12px)`).

### 8.2 Inputs

- **Amount field** (`packages/transactions-ui/src/common/AmountInput/`): font **auto-shrinks from 36px to 24px** as the number gets longer (compact panel 18→12), line-height 1.2× (`amountFontSize.ts`); placeholder "0" in `heading2 neutral3`; fiat value below in `body3 neutral2` (tap to flip token/fiat); red text when balance is insufficient.
- **Input panel card** (`CurrencyInputPanel/CurrencyInputPanel.tsx` lines 160-200): `surface2` bg, **radius 20**, padding-x 16; header label ("Sell"/"Buy") `subheading2 neutral2`; token chip on the right; balance + percentage presets (25/50/75/Max) row below.
- Search field: §5.3 (48px, radius 16, `surface2`, 1px `surface5`).
- Generic text input (`packages/mycelium/src/components/input.tsx`): **height 56, radius 20, 1px `surface3`, `surface2` bg, padding-x 20, `body2`**, placeholder `neutral2` turning `neutral3` on focus, focus ring 1px `surface3`, disabled 50% opacity.

### 8.3 Tabs

- **Page section tabs** (Explore "Tokens / Pools / Transactions", `pages/Explore/index.tsx` lines 85-106, sizes in `exploreHeadingStyles.ts`): plain text headings **24px / 28.8 (20px ≤768, 18px ≤450), weight 485**, `neutral2`, active `neutral1`; hover opacity 0.8, press opacity 0.6, 100ms; gap 24 (16 ≤768). No underline, no pill.
- **Sub-page tabs with underline** (Portfolio "Overview / Tokens / Pools / Activity", `pages/Portfolio/Header/Tabs.tsx` lines 45-80): `body2` weight 400, `neutral2` → `neutral1` active, **2px bottom border `neutral1` when active**, `neutral2` border on hover, padding-bottom 12, gap 24 (12 ≤450), a full-width `Separator` under the row.
- Nav tabs: §3.2.

### 8.4 Segmented control (`packages/mycelium/src/segmented-control-compat/style-classes.ts`)

Container padding 4, transparent (or `outlined` 1px `surface3`). Sizes: xsmall min-h 30 gap 4 radius full · small 30 / gap 6 / r16 · default min-h 34 gap 8 r20 · large 44 / gap 12 / r24. Options are pills (min-h 24, padding 2×8; large 36, 8×12), labels 12px/13.8 (large 14/16.1) weight 535, `neutral2` → `neutral1` on hover/active, disabled `neutral3`. **A single `surface3` pill indicator slides between options** (hover `surface3-hovered`), animating transform/width/height with `fast` 100ms. Focus-visible 2px `neutral1` outline offset 2 (`SegmentedControl.web.tsx` line 38).

### 8.5 Switch (`packages/mycelium/src/switch-compat/SwitchCompat.web.tsx`, `props.ts`)

Track **60×32**, thumb **24px**, padding 4, travel 28px, radius full. Unchecked track `neutral3`; checked track `neutral1` (default) or **`accent1` (branded)**; thumb white / `surface1`, with a 14px check icon when on. Track colour 80ms ease-in-out, thumb transform 80ms ease-in-out, icon 100ms. Disabled + checked → opacity 0.6. Hover darkens the track (`*-hovered`). (The shadcn `components/switch.tsx` is a smaller 36×20 variant; the settings rows use the compat one.)

### 8.6 Dropdowns and menus

- Nav dropdown (§3.2): radius 16, 1px border, `surface1`, scale 0.95 + opacity, 100ms; bottom sheet ≤450px.
- Table filter (§6.3): 240px, `surface2`, radius 12, rows radius 8.
- Account panel (§3.4): `AdaptiveDropdown`, slides ±20px 120ms, sheet ≤640px.
- Dropdown selector for chart ranges on mobile (§6.1).
- Pattern: **every menu becomes a bottom sheet on phones**.

### 8.7 Tooltips (`packages/mycelium/src/tooltip-compat/compile.ts`)

Content: `surface1` bg, **radius 12, 1px `surface3` border, padding 12, max-width 350**, gap 8; light-mode shadow `0 6px 12px` `surface3` at 4% (none in dark). Timing: **open delay 0, close delay 500ms, rest 200ms** (cursor must rest before opening); offset 16px from the trigger (lines 24-26, 56-71). `InfoTooltip` (16px info icon) and `MouseoverTooltip` (wraps any text; `TooltipSize.Small` + `fitContent` for numbers) are the two wrappers. Stats labels get tooltips only when there's a description.

### 8.8 Badges and chips

- Status badge "Failed": radius 6, `statusCritical` on `statusCritical2` (§5.2).
- Testnet badge: green tint, dashed `statusSuccess` border, radius 8 (§3.5).
- Wallet row tags: "Recent" `accent1 body4`, "Detected" `neutral2` 12px (§4.1).
- Count badge on logos: `surface3Solid`, font ≤13px (`TokenLogo.tsx` lines 65-110).
- "Get help" chip: 1px `surface3`, radius 12 (§5.1).

### Analysis (not from the code)

- Two primary colours exist: **black/white (`default primary`) for neutral actions and pink (`branded primary`) for the money action and Connect**. Keeping that split is what makes screens look like Uniswap rather than "a pink app".
- For YES/NO outcome selection, the segmented control (large, sliding `surface3` pill) is the closest native pattern; colouring the selected YES/NO with `statusSuccess2`/`statusCritical2` would be our addition, not theirs.

---

## 9. Mapping our surfaces to Uniswap screens

Breakpoints below use their max-width `media-*` meaning (§3).

| Our surface | Closest Uniswap screen (files) | Take | Leave out (swap-only) |
|---|---|---|---|
| **Market page (chart + trade panel)** | Token details page: `pages/TokenDetails/components/TokenDetails.tsx` inside **`features/Explore/layout/TwoPanelLayout.tsx`**: row, **gap 80, margin-top 32, padding-bottom 48**; left column flex gap 40 (32 ≤768); **right panel 360px** ("the swap component width"); at ≤1024 the panels stack and the right panel goes full width, max 780; side padding 40 (≤1280), 20 (≤768), 0 (≤640). Right panel = `swap/TDPSwapComponent.tsx`. Header `header/TokenDetailsHeader.tsx` + breadcrumb `TDPBreadcrumb.tsx`. Chart §6.1, stats §6.4, description `info/TokenDescription.tsx`, activity below. Mobile: `MobileBottomBar` with the actions (§3.6). | Two-panel layout, chart header with rolling price, time-range segmented control, stats grid, sticky trade card, mobile bottom action bar. | Routing, UniswapX, slippage/deadline settings, price impact, wrap/unwrap, Permit2 approvals, the second token selector, bridging, "Buy with card". |
| **Markets list** | Explore: `pages/Explore/index.tsx` (heading tabs §8.3, `NetworkFilter.tsx`, `SearchBar.tsx`, `ExploreTableFilters.tsx`) + `components/Table/` (§6.3) with sparkline column; stats strip `ExploreStatsSection.tsx`. | Heading-tab switcher, sortable 56px rounded rows, filter dropdown, sparkline, skeleton rows, ErrorBox. | Pools/hooks/auction tabs, "New position" button, fee tiers. |
| **Agent builder** | Create-position flow: `pages/CreatePosition/CreatePosition.tsx`, `features/Liquidity/Create/FormWrapper.tsx`, `Container.tsx`, **`features/Liquidity/PoolProgressIndicator/PoolProgressIndicator.tsx`**. Left: **sticky 360px step sidebar**, radius 24, 1px `surface3`, padding 16×20; each step = **32px circle** (`neutral1` + number in `surface1` when active, `surface3` otherwise), caption "Step N" `body3`, title `subheading2`, joined by 2×32px `surface3` bars. Right: step cards, **radius 20, 1px `surface3`, padding 24 (16 ≤768), gap 32**; completed steps collapse to an "Edit" summary (`EditStep.tsx`); next step fades in down after 210ms; height animates 200ms. Review in a confirm modal (`ConfirmCreatePositionModal.tsx`). | Stepper sidebar + bordered step cards + collapse-to-summary + review modal. | Fee tiers, price-range chart, hooks, V2/V3/V4 protocol choice. |
| **Agent profile (memory, decision log)** | Portfolio header + tabs: `pages/Portfolio/Header/Header.tsx`, `Header/PortfolioAddressDisplay/`, `Header/Tabs.tsx` (underline tabs §8.3), `SharePortfolioButton.tsx`; decision log = `Activity/ActivityTable/` rows (§6.7, §7.5). | Identity header with avatar + copyable address + balance, underline sub-tabs, activity-table rows with type/time/amount cells. | Unitags, Unicon generator (it's Uniswap's own identicon), NFTs tab. **Memory view: NOT FOUND** (searched `pages/`, `features/`; no long-text/journal UI). |
| **Leaderboard** | Explore token table (ranked rows, sortable columns, sparkline) (§6.3). | Rank column + sortable 56px rows, `FiatTokenStats`-style compact numbers, `RelativeChange` deltas. Uniswap's own e2e test calls this table the "token leaderboard" (`pages/Explore/TokenExplore.e2e.test.ts` line 24); tables carry a 1-based rank per row (`pages/Explore/rwa/table/ExpandableAssetTable.tsx`). | No separate leaderboard page exists (searched `rg -il leaderboard apps/web/src packages/uniswap/src packages/mycelium/src`: only that e2e test). |
| **Portfolio / positions** | `pages/Portfolio/` (`Overview/`, `Tokens/`, `Pools/`, `Activity/`), disconnected banner (§7.2), account panel mini-portfolio (§3.4). Positions list: `pages/Positions/`. | Overview with total + `RelativeChange`, token table, positions as cards, connect banner. | LP range status, fee collection, migrate. |
| **Activity** | `pages/Portfolio/Activity/Activity.tsx`, `ActivityFilters.tsx`, `ActivityTable/*`, `PaginationSkeletonRow.tsx`; latest 3 also in the account panel. | Type cell with icon + label, relative time with hover full date, address cell, pending spinner rows, skeleton pagination. | Limit-order cancel, NFT rows. |
| **Onboarding** | Embedded-wallet connect (§4.3), `EmptyWallet` (§3.4), `OnboardingChecklist` mounted in `app/layout/Chrome.tsx`. | Welcome card set for an empty wallet, "Create account"/"Log in" split. | Uniswap mobile app promo, passkey specifics unless we use them. |
| **Connect wallet** | §4 (`WalletModal/*` inside the account panel). | Grouped wallet list card, Recent/Detected tags, row spinner, error with Try again, legal line. | Uniswap wallet rows, Solana/dual-VM flow. |
| **Voice-agent panel** | **NOT FOUND** (searched `rg -il "microphone|speechrecognition|getUserMedia|voice" apps/web/src packages/mycelium/src`: only accessibility/native files, no voice feature). Closest chrome: the account panel (368px anchored dropdown, sheet ≤640) or mycelium side `sheet.tsx` (350/250ms blur-slide). | Panel chrome, header with back/close, `body3 neutral2` secondary text. | — |
| **Testnet/mainnet switch** | Testnet mode (§3.5): settings toggle + info modal + nav badge + 44px drawer banner + reset on disconnect. | All of it, with green-tint testnet badge and dashed borders. | Their testnet list (Sepolia, Unichain Sepolia…); **no Hedera chain anywhere in the repo** (searched `rg -il "hedera|hashscan" packages apps`: no results). |
| **Trade/agent notifications** | Toasts §5.4. | 348px toast, logo + title + descriptor, click → explorer, 10s auto-dismiss. | — |

### Analysis (not from the code)

- The market page is the anchor: TwoPanelLayout's 80px gap and 360px right rail are the measurements a judge's eye recognises as "Uniswap token page". Put the YES/NO trade card exactly there.
- The agent builder borrowing the liquidity-creation stepper is a strong fit: Uniswap users already know "Step 1 / Step 2" with a sticky left rail.
- The leaderboard can be the Explore table with agents in place of tokens (rank, agent avatar + name, PnL, win rate, 7d sparkline). The voice panel has no Uniswap precedent, so its chrome should borrow the account panel's (368px, radius 20, anchored under the nav, sheet on phones) so it still looks native.

---

## 10. Micro-interactions, focus, accessibility, addresses, copy, explorer links

### 10.1 Hover and press

- Interactive surfaces darken to the `*-hovered` token (e.g. rows `surface1-hovered`, nav icons transparent → `surface1-hovered`, 100ms background).
- Text links/tabs: opacity 0.8 on hover, 0.6 on press, 100ms (`pages/Explore/index.tsx` lines 98-105).
- Buttons and pressables: **scale 0.98 on press**, 100ms `cubic-bezier(0.17,0.67,0.45,1)`.
- **Colour is never animated** except where explicitly set; transitions are scoped to transform/opacity/filter so the theme toggle doesn't fade every element (stated in the copy-icon file header, `packages/mycelium/src/animatable-copy-icon-compat/AnimatableCopyIconCompat.web.tsx` lines 1-13, referencing the repo's CLAUDE.md rule).
- Enter presets (`packages/mycelium/src/compat/animations.ts` lines 43-51): `fadeIn`, `fadeInDown`, `fadeInLeft`, `fadeInRight`, `fadeInBelow`; fade-presence keyframes translate 10px, 250ms (`packages/tailwind/css/animations.css` lines 378-430).

### 10.2 Focus

- Pressables: focus-visible = **scale 0.98 + 1px outline (`neutral3` on surfaces), offset 1** (`touchable-area/resolve.ts` lines 28-29, 107-114).
- Buttons: 1px outline offset 2 + scale (§8.1). Segmented control: 2px `neutral1` outline offset 2. shadcn primitives: `focus-visible:ring-1 ring-ring` (`--color-ring: #222222`, `theme.css` line 424). Global base: `outline-ring/50` (`packages/tailwind/css/base.css` line 36).
- Modals trap focus and restore it to the opener; Escape closes the topmost layer only (`useDismissLayer`); `/` focuses search (§3.2, §5.1).

### 10.3 Accessibility

- Visually hidden dialog titles; icon-only copy buttons get `aria-label="Copy"` (`CopyHelper.tsx` lines 144-145); shimmer sets `aria-busy`; token-selector rows support ↑/↓/Enter.
- Reduced motion: honoured in AnimatedNumber (`web/keyframes.ts`), button/dialog animations and ~24 other places (`rg -c "prefers-reduced-motion|useReducedMotion|reduceMotion"` across `apps/web/src`, `packages/mycelium/src`, `packages/uniswap/src`).
- Tabular numerals when numbers don't animate.

### 10.4 Long addresses and names

- `shortenAddress` (`packages/utilities/src/addresses/index.ts` lines 29-121): **`0x` + first 4 … last 4, joined with "..."** (`0x1234...abcd`).
- Identity priority: Unitag → ENS → short address (`Web3Status/useAccountIdentifier.ts`).
- Names truncate with ellipsis (`EllipsisTamaguiStyle`) rather than wrapping; the address text is hidden ≤1024px in the nav, leaving the avatar.

### 10.5 Copy to clipboard

- `CopyHelper` (`packages/uniswap/src/components/CopyHelper/CopyHelper.tsx`): text + copy icon; **with text, the icon on the right appears only on hover** (always on touch); icon-only shows always (lines 136-200). Icon sizes 12 next to `body3` addresses, 16 in rows (`AccountDetails/MultiBlockchainAddressDisplay.tsx` lines 65-133).
- Feedback: **the copy icon (`neutral2`) crossfades to a `statusSuccess` check that rises 5px**, 200ms out / 200ms in after a 200ms delay (`animatable-copy-icon-compat/AnimatableCopyIconCompat.web.tsx`, `props.ts` lines 28-29); state resets after **1s** (`useCopyClipboard(1000)`; default 500ms in `packages/utilities/src/react/useCopyClipboard.ts`).
- Variant with a popover: "Copied" in `body3`, `surface1`, radius 12, 1px `surface3`, padding 8, 12px arrow, scale 0.95 + opacity enter, placed 8px below (`CopyHelper.tsx` lines 26-66).
- Optional notification toast: "Address copied", "Link copied", … (`notification.copied.*`, `en-US.json` lines 1926-1933); "Copied" (line 453).

### 10.6 Explorer links

- `getExplorerLink({ chainId, data, type })` (`packages/uniswap/src/utils/linking.ts` lines 159-210): types `transaction`, `token`, `address`, `block`, `nft`, `native`; builds `${explorer.url}tx/${hash}` etc. from chain info.
- Label: **"View on {{blockExplorerName}}"** (`account.wallet.action.viewExplorer`, `en-US.json` line 152), generic "View on Explorer" (line 786). External links via `apps/web/src/theme/components/Links.tsx` (`ExternalLink`, new tab).
- Toasts and activity rows open the explorer on click (§5.4).

### Analysis (not from the code)

- For Hedera, the same helper shape works with HashScan (`/transaction/`, `/account/`, `/token/` paths and `0.0.x` account IDs). A shortener for `0.0.1234567` should not use the 0x 4…4 rule; showing the full ID (it's short) and the EVM alias shortened is the natural adaptation.
- Copy-on-hover with the check crossfade is cheap and very recognisable; use it on every address, tx hash, topic ID and agent ID.

---

## Files to open first (in this order)

1. `packages/tailwind/css/theme.css` + `packages/tailwind/css/variables.css`: every token (colours light/dark, type scale, radii, spacing, z-index, shadows).
2. `packages/tailwind/css/animations.css` + `packages/tailwind/src/animations/curves.ts`: all motion.
3. `packages/mycelium/src/button-compat/compile.ts` + `variantEmphasisHash.ts`: button sizes and colour matrix.
4. `apps/web/src/features/Explore/layout/TwoPanelLayout.tsx` + `apps/web/src/pages/TokenDetails/components/TokenDetails.tsx`: the market-page layout.
5. `apps/web/src/components/Charts/ChartModelCore.ts` + `PriceChart/PriceChartModel.ts` + `ChartHeader.tsx`: the chart.
6. `apps/web/src/app/layout/NavBar/index.tsx` + `features/wallet/components/AccountDrawer/index.tsx` + `WalletModal/StandardWalletModal.tsx`: header and connect flow.
7. `packages/ui/src/components/modal/AdaptiveWebModal.web.tsx` + `packages/uniswap/src/components/ConfirmSwapModal/ProgressIndicator.tsx`: modal + step progress.
8. `apps/web/src/components/Table/` + `apps/web/src/app/layout/Popups/PopupContent.tsx`: tables and toasts.
9. `packages/utilities/src/format/localeBasedFormats.ts`: number formats.
10. `packages/uniswap/src/features/transactions/swap/components/SwapFormButton/hooks/useSwapFormButtonText.ts`: the disabled-reason ladder.

