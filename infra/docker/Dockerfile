# syntax=docker/dockerfile:1
# Единый образ для api, bot и сборки фронтенда. Многоэтапная сборка.

FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable && corepack prepare pnpm@12.5.1 --activate
WORKDIR /repo

# ---- зависимости (кэшируются, пока не меняются package.json / lockfile) ----
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY apps/bot/package.json apps/bot/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

# ---- сборка ----
FROM deps AS build
COPY tsconfig.base.json ./
COPY packages ./packages
COPY apps ./apps
ARG VITE_TELEGRAM_BOT_USERNAME=""
ENV VITE_TELEGRAM_BOT_USERNAME=$VITE_TELEGRAM_BOT_USERNAME
# @amatly/shared собирается в JS первым: web/api/bot импортируют его через "default"-экспорт
# (dist/index.js), который до этого шага не существует.
RUN pnpm --filter @amatly/shared build \
 && pnpm --filter @amatly/web build \
 && pnpm --filter @amatly/api build \
 && pnpm --filter @amatly/bot build

# ---- рабочий образ API (вместе с раздачей фронтенда и SEO) ----
FROM base AS api
ENV NODE_ENV=production
COPY --from=build /repo/node_modules ./node_modules
COPY --from=build /repo/packages ./packages
COPY --from=build /repo/apps/api/package.json ./apps/api/package.json
COPY --from=build /repo/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /repo/apps/api/dist ./apps/api/dist
COPY --from=build /repo/apps/api/drizzle ./apps/api/drizzle
COPY --from=build /repo/apps/web/dist ./apps/web/dist
ENV WEB_DIST_DIR=/repo/apps/web/dist
WORKDIR /repo/apps/api
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.js"]

# ---- рабочий образ бота ----
FROM base AS bot
ENV NODE_ENV=production
COPY --from=build /repo/node_modules ./node_modules
COPY --from=build /repo/packages ./packages
COPY --from=build /repo/apps/bot/package.json ./apps/bot/package.json
COPY --from=build /repo/apps/bot/node_modules ./apps/bot/node_modules
COPY --from=build /repo/apps/bot/dist ./apps/bot/dist
WORKDIR /repo/apps/bot
USER node
CMD ["node", "dist/index.js"]
