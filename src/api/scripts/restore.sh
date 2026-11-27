#!/bin/bash
# 恢复数据库
DB_PATH=${MX_DB_PATH:?未指定 MX_DB_PATH：拒绝运行（G-90，不设默认库路径）}
BACKUP_FILE=$1
if [ -z "$BACKUP_FILE" ]; then
  echo "Usage: $0 <backup_file>"
  exit 1
fi
if [ ! -f "$BACKUP_FILE" ]; then
  echo "Backup file not found: $BACKUP_FILE"
  exit 1
fi
cp "$BACKUP_FILE" "$DB_PATH"
echo "Database restored from: $BACKUP_FILE"
