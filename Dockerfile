# syntax=docker/dockerfile:1
# Tek Dockerfile, üç hedef: platform, web, mcp (docker build --target <ad> .).
# Canlıda Coolify docker-compose.yml ile derler (bkz. docs/DEPLOY.md).
FROM node:26-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1 ASTRO_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@12.21.0 && npm cache clean --force
WORKDIR /app

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
# Derlemede veritabanına bağlanılmaz; config yalnızca PAYLOAD_SECRET'ın tanımlı olmasını ister.
RUN PAYLOAD_SECRET=build-only pnpm --filter @bykus/platform build \
  && pnpm --filter @bykus/web build

# shortcut: imajlar tüm workspace'i (geliştirme bağımlılıkları dahil) taşır; boyut sorun olursa
# Next standalone çıktısı + `pnpm deploy --prod` ile küçült.

FROM base AS web
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4321
COPY --from=build --chown=node:node /app /app
WORKDIR /app/apps/web
USER node
EXPOSE 4321
CMD ["node", "dist/server/entry.mjs"]

FROM base AS mcp
ENV NODE_ENV=production MCP_PORT=3100
COPY --from=build --chown=node:node /app /app
WORKDIR /app/apps/mcp
USER node
EXPOSE 3100
CMD ["node_modules/.bin/tsx", "src/main.ts"]

FROM base AS platform
# OG görseli sistem fontlarıyla çizilir; yedek için sunucuyla aynı ana sürüm pg_dump (PGDG).
RUN apt-get update -q \
  && apt-get install -yq --no-install-recommends ca-certificates curl fontconfig fonts-dejavu-core \
  && install -d /usr/share/postgresql-common/pgdg \
  && curl -fsSo /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc \
  && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $(. /etc/os-release && echo "$VERSION_CODENAME")-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
  && apt-get update -q \
  && apt-get install -yq --no-install-recommends postgresql-client-18 \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production PG_BIN=/usr/lib/postgresql/18/bin
COPY --from=build --chown=node:node /app /app
WORKDIR /app/apps/platform
USER node
EXPOSE 3000
# Önce bekleyen migration'lar, sonra sunucu. Yedek: Coolify zamanlanmış görevi `pnpm backup`.
CMD ["sh", "-c", "node_modules/.bin/payload migrate && exec node_modules/.bin/next start -H 0.0.0.0 -p 3000"]
