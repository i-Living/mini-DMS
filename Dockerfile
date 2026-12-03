# syntax=docker/dockerfile:1

# Общие зависимости воркспейсов: слой переиспользуется образами api и web
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY api/package.json api/
COPY web/package.json web/
RUN npm ci

# Сборка: tsc для api, vite для web
FROM deps AS build
COPY . .
RUN npm run build --workspace api && npm run build --workspace web

# API: sequelize-cli остаётся в образе — миграции запускает отдельный сервис compose
FROM build AS api
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "api/dist/server.js"]

# Веб: сервер adapter-node
FROM build AS web
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0
WORKDIR /app/web
EXPOSE 3000
CMD ["node", "build/index.js"]
