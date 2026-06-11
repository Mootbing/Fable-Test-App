# Study Forge — production-style container for local/self-hosted use.
# On Vercel this file is unused (Vercel builds natively; @sparticuz/chromium
# provides the browser there). Here we install system Chromium instead and
# point CHROME_EXECUTABLE_PATH at it.

FROM node:20-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

FROM node:20-slim AS builder
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# next build needs no real secrets; provide harmless placeholders so
# anything that eagerly reads env at build time doesn't crash.
ENV AUTH_SECRET=build-placeholder
RUN npm run build

FROM node:20-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends \
      openssl \
      chromium \
      fonts-liberation \
      fonts-noto-color-emoji \
    && rm -rf /var/lib/apt/lists/*
ENV CHROME_EXECUTABLE_PATH=/usr/bin/chromium

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/next.config.ts ./next.config.ts

# Local blob storage lives here when BLOB_READ_WRITE_TOKEN is unset
RUN mkdir -p /app/.local-blobs && chown -R node:node /app
USER node

EXPOSE 3001
# Apply migrations, then serve. PORT is honored by `next start -p`.
CMD ["sh", "-c", "npx prisma migrate deploy && npx next start -p ${PORT:-3001}"]
