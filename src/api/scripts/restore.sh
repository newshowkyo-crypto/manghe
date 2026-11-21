#!/bin/bash
# 恢复数据库
DB_PATH=${DB_PATH:-./data/v6max.db}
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
