FROM mcr.microsoft.com/playwright:v1.49.0-noble AS deps
WORKDIR /app
COPY package.json ./
RUN npm install

FROM mcr.microsoft.com/playwright:v1.49.0-noble AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx tsc

FROM mcr.microsoft.com/playwright:v1.49.0-noble AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
RUN npx playwright install chromium --with-deps
EXPOSE 8004
CMD ["node", "dist/index.js"]
