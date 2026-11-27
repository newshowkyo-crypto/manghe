#!/bin/bash
# 备份数据库
DB_PATH=${MX_DB_PATH:?未指定 MX_DB_PATH：拒绝运行（G-90，不设默认库路径）}
BACKUP_DIR=${BACKUP_DIR:-./backups}
mkdir -p "$BACKUP_DIR"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="$BACKUP_DIR/v6max_$TIMESTAMP.db"
cp "$DB_PATH" "$BACKUP_FILE"
echo "Backup created: $BACKUP_FILE"
# 保留最近 7 天的备份
find "$BACKUP_DIR" -name "v6max_*.db" -mtime +7 -delete
