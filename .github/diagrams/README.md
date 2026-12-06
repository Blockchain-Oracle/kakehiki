# Diagrams

The pictures in the README and on the docs' Build pages are rendered from these Mermaid sources:

| Source | Picture | Shows |
|---|---|---|
| `readme-system.mmd` | `system-{light,dark}.png` | the whole system: people and outside agents, the web app, worker, MCP server, Hedera's services and the outside services |
| `readme-decision.mmd` | `decision-{light,dark}.png` | one agent decision, with House Guardian's first repay as recorded on its topic |
| `round.mmd` | `round-{light,dark}.png` | one live call, from the opening price to the payout |

`mermaid-light.json` and `mermaid-dark.json` hold the themes, taken from Kakehiki's own tokens (Inter, pink borders, grey lines; `#ffffff` and `#131313` canvases).

After editing a source, render light and dark PNGs into `.github/assets/` and copy them to `apps/docs/public/diagrams/`. If a picture's size changes, update `SIZE` in `apps/docs/components/diagram.tsx`.
