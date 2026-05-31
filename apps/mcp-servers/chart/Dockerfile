FROM node:22-alpine AS deps
WORKDIR /app
# Cairo and Pango required by canvas (chartjs-node-canvas)
RUN apk add --no-cache cairo-dev jpeg-dev pango-dev giflib-dev pixman-dev \
    build-base python3
COPY package.json ./
RUN npm install

FROM node:22-alpine AS builder
WORKDIR /app
RUN apk add --no-cache cairo-dev jpeg-dev pango-dev giflib-dev pixman-dev build-base python3
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
RUN apk add --no-cache cairo jpeg pango giflib pixman
ENV NODE_ENV=production
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
EXPOSE 8006
CMD ["node", "dist/index.js"]
