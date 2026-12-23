# All app images (docs/operations/DEPLOYMENT.md). Build from the repo root, one --target each:
#   api, worker, web, tools (migrations, seed, first admin)
FROM node:24-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/* \
  && npm install -g pnpm@12.28.0
WORKDIR /repo

FROM base AS build
ENV CI=1 TURBO_TELEMETRY_DISABLED=1 NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm turbo run build --filter=@brandloomia/api --filter=@brandloomia/worker
RUN pnpm --filter @brandloomia/api deploy --prod --legacy /out/api \
  && pnpm --filter @brandloomia/worker deploy --prod --legacy /out/worker

FROM build AS build-web
# Next.js bakes both into the build, so the web image belongs to one domain.
ARG ROOT_DOMAIN
ARG API_INTERNAL_URL=http://api:4000
ENV ROOT_DOMAIN=$ROOT_DOMAIN API_INTERNAL_URL=$API_INTERNAL_URL
RUN test -n "$ROOT_DOMAIN" && pnpm turbo run build --filter=@brandloomia/web --env-mode=loose

FROM node:24-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
USER node

FROM runtime AS api
COPY --from=build --chown=node:node /out/api ./
CMD ["node", "dist/server.js"]

FROM runtime AS worker
COPY --from=build --chown=node:node /out/worker ./
CMD ["node", "dist/index.js"]

FROM runtime AS web
ENV HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build-web --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build-web --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build-web --chown=node:node /repo/apps/web/public ./apps/web/public
CMD ["node", "apps/web/server.js"]

# Has the Prisma CLI and sources, so it is only run by hand or by deploy.sh.
FROM build AS tools
ENV NODE_ENV=production
CMD ["pnpm", "db:migrate"]
