#!/usr/bin/env node
/**
 * R9 迁移：扩展 draw_audit 表结构
 * 
 * 新增字段：
 * - old_goods_id, old_goods_name, old_goods_level（原奖品信息）
 * - new_goods_id, new_goods_name, new_goods_level（新奖品信息）
 * - odds_id, odds_group_id, version_id, snapshot_hash（版本/hash 追溯）
 * - redraw_count（重抽次数）
 * 
 * 保留原有字段：box_id, user_id, prize_name, rate, created_at
 * 原有记录迁移：prize_name 保留，新字段设为 NULL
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

console.log(`Migrating draw_audit table in ${DB_PATH}...`);

const db = new Database(DB_PATH);

// 检查当前表结构
const columns = db.prepare('PRAGMA table_info(draw_audit)').all();
const columnNames = columns.map(c => c.name);

console.log('Current columns:', columnNames.join(', '));

const newColumns = [
  { name: 'old_goods_id', type: 'INTEGER' },
  { name: 'old_goods_name', type: 'TEXT' },
  { name: 'old_goods_level', type: 'INTEGER' },
  { name: 'new_goods_id', type: 'INTEGER' },
  { name: 'new_goods_name', type: 'TEXT' },
  { name: 'new_goods_level', type: 'INTEGER' },
  { name: 'odds_id', type: 'INTEGER' },
  { name: 'odds_group_id', type: 'INTEGER' },
  { name: 'version_id', type: 'INTEGER' },
  { name: 'snapshot_hash', type: 'TEXT' },
  { name: 'redraw_count', type: 'INTEGER' },
];

const added = [];
for (const col of newColumns) {
  if (!columnNames.includes(col.name)) {
    db.exec(`ALTER TABLE draw_audit ADD COLUMN ${col.name} ${col.type}`);
    added.push(col.name);
    console.log(`  Added column: ${col.name} ${col.type}`);
  } else {
    console.log(`  Column exists: ${col.name}`);
  }
}

// 验证最终结构
const finalColumns = db.prepare('PRAGMA table_info(draw_audit)').all();
console.log('');
console.log('Final columns:', finalColumns.map(c => c.name).join(', '));
console.log(`Added ${added.length} columns`);

// 完整性检查
const integrity = db.pragma('integrity_check');
console.log('Integrity:', integrity[0].integrity_check);

db.close();
console.log('Migration completed.');
