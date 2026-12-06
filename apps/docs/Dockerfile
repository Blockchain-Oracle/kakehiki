# Kakehiki docs (PLAN S10): the static export, served by nginx. Built from the repository root:
#   docker build -f apps/docs/Dockerfile .
FROM node:26-alpine AS build
RUN npm install -g pnpm@11.24.0
WORKDIR /repo
COPY . .
# The docs need none of the app's packages (and so none of their install scripts).
RUN --mount=type=cache,id=kakehiki-pnpm,target=/var/cache/pnpm \
    pnpm install --store-dir /var/cache/pnpm --frozen-lockfile --filter @kakehiki/docs... --ignore-scripts
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @kakehiki/docs build

FROM nginx:1.29-alpine
COPY apps/docs/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/docs/out /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1/health || exit 1
