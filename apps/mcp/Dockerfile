# Built from the repository root: docker build -f apps/mcp/Dockerfile .
FROM node:26-alpine AS build
RUN npm install -g pnpm@11.24.0
WORKDIR /repo
COPY . .
RUN --mount=type=cache,id=kakehiki-pnpm,target=/var/cache/pnpm \
    pnpm install --store-dir /var/cache/pnpm --frozen-lockfile --filter @kakehiki/mcp...
RUN pnpm --filter @kakehiki/mcp build

# One bundled file: the SDK, zod and the core values it reads are inside it, so no node_modules ship.
FROM node:26-alpine
ENV NODE_ENV=production PORT=8080
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/mcp/dist ./dist
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/health || exit 1
CMD ["node", "--enable-source-maps", "--max-old-space-size=128", "dist/main.mjs"]
