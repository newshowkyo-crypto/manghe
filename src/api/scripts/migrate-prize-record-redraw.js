#!/usr/bin/env node
/**
 * R9 迁移：为 prize_record 添加 redraw_count 列
 * 
 * 用于记录重抽次数（0=未重抽，1=已重抽）
 * 原有记录默认为 0
 */

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

function resolveDbPath(dbPath) {
  if (!dbPath) return null;
  if (path.isAbsolute(dbPath)) return dbPath;
  return path.resolve(__dirname, '../../../', dbPath);
}

// G-90：不设默认库路径——未显式指定 MX_DB_PATH 即报错退出
const DB_PATH = resolveDbPath(process.env.MX_DB_PATH);
if (!DB_PATH) {
  console.error('未指定 MX_DB_PATH：迁移脚本拒绝运行（G-90，不设默认库路径）');
  process.exit(1);
}

console.log(`Migrating prize_record table in ${DB_PATH}...`);

const db = new Database(DB_PATH);

const columns = db.prepare('PRAGMA table_info(prize_record)').all();
const columnNames = columns.map(c => c.name);

if (!columnNames.includes('redraw_count')) {
  db.exec('ALTER TABLE prize_record ADD COLUMN redraw_count INTEGER DEFAULT 0');
  console.log('  Added column: redraw_count INTEGER DEFAULT 0');
} else {
  console.log('  Column exists: redraw_count');
}

// 验证
const finalColumns = db.prepare('PRAGMA table_info(prize_record)').all();
console.log('Final columns:', finalColumns.map(c => c.name).join(', '));

const integrity = db.pragma('integrity_check');
console.log('Integrity:', integrity[0].integrity_check);

db.close();
console.log('Migration completed.');
