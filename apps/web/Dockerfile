# Built from the repository root: docker build -f apps/web/Dockerfile .
FROM node:26-alpine AS build
RUN npm install -g pnpm@11.24.0
WORKDIR /repo
COPY . .
RUN --mount=type=cache,id=kakehiki-pnpm,target=/var/cache/pnpm \
    pnpm install --store-dir /var/cache/pnpm --frozen-lockfile --filter @kakehiki/web...
# Public values the browser needs are baked in at build time; secrets never are.
ARG NEXT_PUBLIC_REOWN_PROJECT_ID
ENV NEXT_PUBLIC_REOWN_PROJECT_ID=$NEXT_PUBLIC_REOWN_PROJECT_ID NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @kakehiki/web build && mkdir -p apps/web/public

FROM node:26-alpine
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
# Share cards read their font bytes from here at request time (file tracing can't see a runtime path).
COPY --from=build --chown=node:node /repo/apps/web/assets ./apps/web/assets
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "apps/web/server.js"]
