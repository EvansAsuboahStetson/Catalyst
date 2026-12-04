FROM node:24.22.3-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS base
# CVE-2026-140044 affects the BusyBox packages in the pinned base image.
RUN apk upgrade --no-cache busybox busybox-binsh ssl_client \
    && apk add --no-cache ca-certificates openssl zlib
WORKDIR /app

FROM base AS package-manager
RUN npm install --global --ignore-scripts pnpm@11.25.0
ENV CI=true

FROM package-manager AS build
COPY . .
ARG SOURCE_COMMIT=local
RUN pnpm install --frozen-lockfile \
    && pnpm build \
    && printf '%s\n' "$SOURCE_COMMIT" > /app/source-commit

FROM package-manager AS production-dependencies
COPY . .
RUN pnpm install --prod --frozen-lockfile

FROM base AS runtime
ENV NODE_ENV=production
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
COPY --from=production-dependencies --chown=node:node /app/node_modules /app/node_modules
COPY --from=build --chown=node:node /app/package.json /app/package.json
COPY --from=build --chown=node:node /app/packages/database/prisma /app/packages/database/prisma
COPY --from=build --chown=node:node /app/packages/database/prisma.config.ts /app/packages/database/prisma.config.ts
COPY --from=build --chown=node:node /app/dist /app/dist
COPY --from=build --chown=node:node /app/apps/web/dist /app/apps/web/dist
COPY --from=build --chown=node:node /app/source-commit /app/source-commit
USER node
EXPOSE 3000
CMD ["node", "dist/apps/api/src/main.js"]
