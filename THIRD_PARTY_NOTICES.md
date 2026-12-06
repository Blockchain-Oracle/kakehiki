# Third-party notices

Kakehiki's own code is under the MIT licence in [`LICENSE`](LICENSE), except as listed here.

| Code | Where | Licence | How it is used |
|---|---|---|---|
| Morpho Blue v1.0.0 | `packages/contracts/lib/morpho-blue` (git submodule) | BUSL-1.1, now GPL-2.0-or-later after its Change Date (its own `LICENSE`) | Deployed unchanged on Hedera Testnet as the lending market |
| AdaptiveCurveIrm v1.1.0 | `packages/contracts/lib/morpho-blue-irm` (git submodule) | MIT (its own `LICENSE`) | Deployed unchanged as the market's interest-rate model |
| `MorphoArtifacts.sol` | `packages/contracts/src/MorphoArtifacts.sol` | GPL-2.0-or-later | Imports the two above so Foundry builds their artifacts |
| Solady, forge-std | `packages/contracts/lib` (git submodules) | MIT (their own `LICENSE`) | Libraries |
| Recurring Buy (retailbox-automation/recurring-buy) | `packages/contracts/src/DcaScheduler.sol` | MIT, notice below | Its scheduling pattern: the run as a self-call under try/catch, and gas pre-paid from the plan's deposit |
| saucerswap-limit-orders (Jagadeeshftw) | `packages/contracts/src/OrderVault.sol` | MIT, notice below | The starting point for the limit-order vault |

npm packages keep their own licences; `pnpm licenses list` prints them.

## Recurring Buy

```
MIT License

Copyright (c) 2023 BuidlGuidl
Copyright (c) 2026 hedera-dev
Copyright (c) 2026 RetailBox

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## saucerswap-limit-orders

```
MIT License

Copyright (c) 2023 BuidlGuidl
Copyright (c) 2026 hedera-dev
Copyright (c) 2026 Jagadeesh

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
