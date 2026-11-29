FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.23.0 --activate

# --- deps ---
FROM base AS deps
WORKDIR /app
# Fallback toolchain in case no better-sqlite3 prebuild matches (it is built natively per platform runner).
RUN apk add --no-cache python3 make g++
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# --- builder ---
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV DATABASE_URL="file:/tmp/build.db"
RUN npx prisma generate
RUN pnpm build

# --- runner ---
FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder /app/prisma/schema.prisma ./prisma/schema.prisma
COPY --from=builder /app/prisma/migrations ./prisma/migrations
COPY --from=builder /app/prisma.config.ts ./prisma.config.ts
RUN sed -i '/dotenv\/config/d' prisma.config.ts
RUN mkdir /prisma-cli && cd /prisma-cli && npm init -y && npm install prisma@7.10.1

# SQLite file lives in the /data volume (named volume: owned by nextjs; bind mount: host dir must belong to uid 1001).
RUN mkdir -p /data && chown nextjs:nodejs /data
VOLUME /data
ENV DATABASE_URL="file:/data/vokabeltrainer.db"

USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["sh", "-c", "NODE_PATH=/prisma-cli/node_modules /prisma-cli/node_modules/.bin/prisma migrate deploy && node server.js"]
