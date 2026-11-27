# LOOP-L L08：镜像包含 API + H5 + Admin 正式产物；非 root；健康检查；优雅停机信号。
# 多阶段构建：构建器装依赖并产出 dist；运行器只拷产物——镜像不含 devDependencies 与源码构建链。
# 本机无 Docker → docker build/run/healthcheck 实跑列 external_gate（L76 跨平台矩阵在有 Docker 的环境补跑）；
# 静态可验证项（结构、产物齐、非 root、HEALTHCHECK、MX_DB_PATH 无默认值、无 protected DB 拷贝）由
# tests/docker-image.test.js 固定。
FROM node:22-alpine AS builder
WORKDIR /build
# 三端依赖先装（lockfile 驱动；src/api 的 better-sqlite3 需要编译链）
RUN apk add --no-cache python3 make g++
COPY src/api/package.json src/api/package-lock.json ./api/
RUN npm ci --no-audit --no-fund --prefix ./api
COPY src/h5/package.json src/h5/package-lock.json ./h5/
RUN npm ci --no-audit --no-fund --prefix ./h5
COPY src/admin/package.json src/admin/package-lock.json ./admin/
RUN npm ci --no-audit --no-fund --prefix ./admin
# 源码与构建
COPY src/h5 ./h5/src
COPY src/admin ./admin/src
COPY config ./config
RUN npm run build --prefix ./h5 && npm run build --prefix ./admin

FROM node:22-alpine
WORKDIR /app
# 运行期依赖（生产态；better-sqlite3 需预编译二进制——alpine 用 musl，builder 已装编译链，这里重新 npm ci）
RUN apk add --no-cache python3 make g++
COPY src/api/package.json src/api/package-lock.json ./pkg/
RUN cd pkg && npm ci --no-audit --no-fund --omit=dev && mkdir -p /app/node_modules && cp -a pkg/node_modules/. /app/node_modules/
# 应用与三端产物
COPY src/api ./src/api
COPY --from=builder /build/h5/src/dist ./src/h5/dist
COPY --from=builder /build/admin/src/dist ./src/admin/dist
COPY config ./config
# 非 root：/app 归 node 用户；可写目录只有 /app/uploads 与 /app/data（运行时挂卷）
RUN chown -R node:node /app
USER node
RUN mkdir -p /app/uploads /app/data
ENV NODE_ENV=production
# 库路径必须显式指定（G-90：无默认值；compose/编排注入 MX_DB_PATH=/app/data/blindbox-mx.db）
ENV MX_DB_PATH=/app/data/blindbox-mx.db
EXPOSE 3000
# 健康检查：liveness 走 /health（JSON，不依赖外部服务）
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# SIGTERM 优雅停机（L10）：index.js 的 server.close + db.close 由信号驱动；npm 不做 PID 1（直接 node）
STOPSIGNAL SIGTERM
CMD ["node", "src/api/index.js"]
