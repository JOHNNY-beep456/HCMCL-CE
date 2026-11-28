# HCMCL CE 服务端镜像。默认使用本地 SQLite 与磁盘产物；生产可挂载数据卷。
FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV npm_config_update_notifier=false
COPY package.json package-lock.json ./
COPY packages ./packages
COPY server ./server
RUN npm ci --no-audit --no-fund
RUN npm run build --workspace @hcmcl/plugin-manifest && npm run build --workspace @hcmcl/ce-server && npm run build --workspace @hcmcl/ce-web

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/server/package.json ./server/package.json
COPY --from=build /app/server/dist ./server/dist
COPY --from=build /app/server/web/dist ./server/web/dist
WORKDIR /app/server
EXPOSE 8787
VOLUME ["/app/server/data"]
CMD ["node", "dist/index.js"]
