#!/bin/bash
# 停止 API 服务
PID=$(lsof -ti:${PORT:-3000})
if [ -n "$PID" ]; then
  kill -TERM $PID
  echo "Stopped API service (PID: $PID)"
else
  echo "No API service running on port ${PORT:-3000}"
fi
