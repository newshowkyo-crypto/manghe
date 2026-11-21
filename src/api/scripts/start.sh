#!/bin/bash
# 启动 API 服务
export NODE_ENV=production
export DB_PATH=${DB_PATH:-./data/v6max.db}
export PORT=${PORT:-3000}
export JWT_SECRET=${JWT_SECRET:-default-secret-change-in-production}
exec node src/api/index.js
