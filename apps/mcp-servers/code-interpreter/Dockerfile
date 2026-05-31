FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json ./
RUN npm install

FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
# Python3 + common science packages for the code interpreter
RUN apk add --no-cache python3 py3-pip py3-numpy py3-pandas && \
    pip3 install --no-cache-dir matplotlib requests --break-system-packages || true
ENV NODE_ENV=production
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
EXPOSE 8008
CMD ["node", "dist/index.js"]
