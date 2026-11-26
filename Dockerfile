FROM node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS base
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
RUN npm install --global --ignore-scripts pnpm@11.25.0
COPY . .
ENV CI=true
ARG SOURCE_COMMIT=local
RUN pnpm install --frozen-lockfile \
    && pnpm build \
    && pnpm install --prod --frozen-lockfile \
    && printf '%s\n' "$SOURCE_COMMIT" > /app/source-commit

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/node_modules /app/node_modules
COPY --from=build --chown=node:node /app/package.json /app/package.json
COPY --from=build --chown=node:node /app/packages/database/prisma /app/packages/database/prisma
COPY --from=build --chown=node:node /app/packages/database/prisma.config.ts /app/packages/database/prisma.config.ts
COPY --from=build --chown=node:node /app/dist /app/dist
COPY --from=build --chown=node:node /app/apps/web/dist /app/apps/web/dist
COPY --from=build --chown=node:node /app/source-commit /app/source-commit
USER node
EXPOSE 3000
CMD ["node", "dist/apps/api/src/main.js"]
