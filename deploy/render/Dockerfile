# syntax=docker/dockerfile:1
# Whole app in one image for Render: api + 3 Next zones + Caddy on $PORT. Build context = repo root.
FROM node:22-alpine AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo
# rewrites are baked in at build time: every zone talks to its neighbours over loopback
ENV API_URL=http://127.0.0.1:4000 MATCH_URL=http://127.0.0.1:3001 PLAY_URL=http://127.0.0.1:3002
COPY . .
RUN pnpm install --frozen-lockfile
RUN for z in shell match play; do mkdir -p apps/$z/public && pnpm --filter $z build || exit 1; done
# api: compile to js, then a prod-only node_modules
RUN cd apps/api && pnpm exec tsc --noEmit false --outDir dist -p tsconfig.json && cp src/db/schema.sql dist/src/db/

# api prod-only node_modules (no tsx, no vitest)
FROM node:22-alpine AS apideps
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --prod --filter api...

FROM node:22-alpine
RUN apk add --no-cache bash
COPY --from=caddy:2-alpine /usr/bin/caddy /usr/bin/caddy
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
WORKDIR /srv
COPY --from=apideps /repo/node_modules ./node_modules
COPY --from=apideps /repo/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /repo/apps/api/dist ./apps/api/dist
COPY apps/api/package.json ./apps/api/
COPY --from=build /repo/apps/shell/.next/standalone ./shell
COPY --from=build /repo/apps/shell/.next/static ./shell/apps/shell/.next/static
COPY --from=build /repo/apps/shell/public ./shell/apps/shell/public
COPY --from=build /repo/apps/match/.next/standalone ./match
COPY --from=build /repo/apps/match/.next/static ./match/apps/match/.next/static
COPY --from=build /repo/apps/match/public ./match/apps/match/public
COPY --from=build /repo/apps/play/.next/standalone ./play
COPY --from=build /repo/apps/play/.next/static ./play/apps/play/.next/static
COPY --from=build /repo/apps/play/public ./play/apps/play/public
COPY deploy/render/Caddyfile deploy/render/start.sh ./
USER node
CMD ["/srv/start.sh"]
