# Built from the repository root: docker build -f apps/worker/Dockerfile .
FROM node:26-alpine AS build
RUN npm install -g pnpm@11.24.0
WORKDIR /repo
COPY . .
RUN --mount=type=cache,id=kakehiki-pnpm,target=/var/cache/pnpm \
    pnpm install --store-dir /var/cache/pnpm --frozen-lockfile --filter @kakehiki/worker...
RUN pnpm --filter @kakehiki/worker build
# Only the npm packages the bundle imports, installed flat so plain node finds them from dist/.
RUN --mount=type=cache,id=kakehiki-pnpm,target=/var/cache/pnpm \
    pnpm --filter @kakehiki/worker deploy --store-dir /var/cache/pnpm --prod --legacy \
      --config.node-linker=hoisted /out \
 && rm -rf /out/dist /out/src /out/scripts \
 && cp -R apps/worker/dist /out/dist \
 && node apps/worker/scripts/build.mjs --check /out

FROM node:26-alpine
ENV NODE_ENV=production HEALTH_PORT=8080
WORKDIR /app
COPY --from=build --chown=node:node /out/package.json ./
COPY --from=build --chown=node:node /out/node_modules ./node_modules
COPY --from=build --chown=node:node /out/dist ./dist
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/health || exit 1
# One image, two processes: WORKER_ENTRY=main (the keeper, default) or archiver. `exec` keeps node as PID 1.
CMD ["sh", "-c", "exec node --enable-source-maps --max-old-space-size=384 dist/bundle/${WORKER_ENTRY:-main}.mjs"]
