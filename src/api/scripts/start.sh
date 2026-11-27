#!/bin/bash
# 启动 API 服务
export NODE_ENV=production
export DB_PATH=${MX_DB_PATH:?未指定 MX_DB_PATH：拒绝运行（G-90，不设默认库路径）}
export PORT=${PORT:-3000}
export JWT_SECRET=${JWT_SECRET:-default-secret-change-in-production}
exec node src/api/index.js
