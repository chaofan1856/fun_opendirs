FROM node:22-bookworm-slim
LABEL org.fundirs.app=web

WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && chown node:node /app

# Everything runs as "node" and is copied with that owner, so no "chown -R" pass duplicates node_modules
# (1 GB+) into an extra layer on every deploy.
USER node

# Dependencies first, keyed only on the lockfile and the Prisma schema (postinstall runs prisma generate).
# Migrations and source changes reuse this cached layer, so most deploys skip npm ci entirely.
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node prisma/schema.prisma ./prisma/schema.prisma
RUN npm ci --no-audit --no-fund
COPY --chown=node:node . .

ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
EXPOSE 3000

# Pages query the database while building, so "next build" cannot run in docker build. The deploy script
# builds in a one-off container on the compose network and commits the result into the image, so the new
# container starts in seconds. An image without a build (first deployment, manual "up") builds at startup.
CMD ["sh", "-c", "[ -f .next/BUILD_ID ] || npm run build; exec node node_modules/next/dist/bin/next start --hostname 0.0.0.0"]
