/**
 * 迁移：为复刻表补齐目标站真实字段（国际化后缀、玩法参数、配置项等）
 * 幂等，可重复执行。
 *
 * R22-P0-02 修复：
 * - 移除硬编码绝对路径 E:/逆向/1/database/v6max.db，改为解析 DB_PATH
 *   （相对路径基于项目根目录，与 lib/db.js 口径一致）
 * - 支持 `node migrate.js [dbPath]` 显式指定库
 * - 表不存在时跳过该表的列补齐（不抛错），避免空库上执行失败
 * - 新增 member_task 建表（原 schema 缺失导致任务模块 100% 报错）
 */
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

// 与 lib/db.js 的 resolveDbPath 保持同一口径：相对路径基于项目根目录（src/api 上两级）
function resolveDbPath(dbPath) {
  if (!dbPath) return null;
  if (path.isAbsolute(dbPath)) return dbPath;
  return path.resolve(__dirname, '../../../', dbPath);
}

const explicit = process.argv[2];
const envPath = process.env.DB_PATH || 'database/v6max.db';
const target = resolveDbPath(explicit || envPath);

if (!target) {
  console.error('[migrate] 无法确定数据库路径（DB_PATH 为空）');
  process.exit(1);
}
if (!fs.existsSync(target)) {
  console.error(`[migrate] 数据库不存在: ${target}`);
  console.error('[migrate] 新环境请先执行 schema.sql 完成初始化，再运行本迁移。');
  process.exit(1);
}

const db = new Database(target);
db.pragma('journal_mode = WAL');

function cols(t) {
  return db.prepare(`PRAGMA table_info("${t}")`).all().map(c => c.name);
}

function tableExists(t) {
  return db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name = ?").get(t) !== undefined;
}

function addCol(t, col, type = 'TEXT', def = null) {
  if (!tableExists(t)) return false;
  const cs = cols(t);
  if (cs.includes(col)) return false;
  const d = def === null ? '' : ` DEFAULT ${JSON.stringify(def)}`;
  db.exec(`ALTER TABLE "${t}" ADD COLUMN "${col}" ${type}${d}`);
  return true;
}

let n = 0;

/* ---------- member_task：原 schema 完全缺失，任务模块依赖此表 ---------- */
if (!tableExists('member_task')) {
  db.exec(`
    CREATE TABLE member_task (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id  INTEGER NOT NULL,
      task_id    INTEGER NOT NULL,
      progress   INTEGER DEFAULT 0,
      completed  INTEGER DEFAULT 0,
      received   INTEGER DEFAULT 0,
      received_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      UNIQUE(member_id, task_id)
    );
  `);
  n++;
  console.log('[migrate] 已创建 member_task 表');
}

/* ---------- blind_box：目标站真实字段 ---------- */
const bbCols = [
  ['title', 'TEXT'], ['title_en', 'TEXT'], ['title_es', 'TEXT'], ['image', 'TEXT'],
  ['footer_image', 'TEXT'],
  ['label', 'TEXT'], ['label_en', 'TEXT'], ['label_es', 'TEXT'],
  ['integral_price', 'REAL', 0], ['integral2_dikou_rmb', 'REAL', 0],
  ['value_range', 'TEXT'], ['buy_data', 'TEXT'], ['buy_plan', 'TEXT'],
  ['freight_merge', 'INTEGER', 0], ['lottery_rules', 'TEXT'],
  ['info', 'TEXT'], ['info_en', 'TEXT'], ['info_es', 'TEXT'],
  ['xiaoliang', 'INTEGER', 0], ['baodi', 'INTEGER', 0], ['baodi_data', 'TEXT'],
  ['a_type', 'INTEGER', 1], ['type', 'INTEGER', 7], ['box_type', 'INTEGER', 1],
  ['pk_integer', 'TEXT'], ['queue_mode', 'INTEGER', 1],
  ['open_animation', 'TEXT'], ['match_accumulate_enabled', 'INTEGER', 0],
  ['match_accumulate_threshold', 'INTEGER', 0],
  ['match_accumulate_min', 'INTEGER', 0], ['match_accumulate_max', 'INTEGER', 0],
  ['lock_enabled', 'INTEGER', 0], ['lock_duration', 'INTEGER', 0],
  ['lock_trigger_percent', 'INTEGER', 0], ['tower_play_mode', 'INTEGER', 1],
  ['total_box_count', 'INTEGER', 0], ['is_new_user_discount', 'INTEGER', 0],
  ['lord_reward', 'INTEGER', 0], ['last_goods_id', 'INTEGER', 0],
  ['create_time', 'TEXT'], ['update_time', 'TEXT'],
];
for (const [c, t, d] of bbCols) if (addCol('blind_box', c, t, d ?? null)) n++;

/* ---------- blind_box_goods：目标站真实字段 ---------- */
const bgCols = [
  ['name_en', 'TEXT'], ['name_es', 'TEXT'], ['image', 'TEXT'],
  ['odds_group_id', 'INTEGER', 0], ['value', 'REAL', 0],
  ['level', 'TEXT'], ['probability', 'REAL', 0], ['probability_version_id', 'INTEGER', 0],
  ['quantity', 'INTEGER', 0], ['sold', 'INTEGER', 0],
  ['is_lucky', 'INTEGER', 0], ['is_guaranteed', 'INTEGER', 0],
  ['animation_type', 'TEXT'], ['create_time', 'TEXT'], ['update_time', 'TEXT'],
  // R22-P0-02: 原迁移漏掉 odds_id，导致开箱链路 no such column: odds_id
  ['odds_id', 'INTEGER', 0], ['is_lord_certificate', 'INTEGER', 0],
  ['tower_effect', 'TEXT'], ['odds_lottery_bg_text', 'TEXT'],
  ['blind_box_text', 'TEXT'], ['status_text', 'TEXT'],
];
for (const [c, t, d] of bgCols) if (addCol('blind_box_goods', c, t, d ?? null)) n++;

/* ---------- probability_version ---------- */
for (const [c, t, d] of [['box_id', 'INTEGER', 0], ['version', 'TEXT'], ['name', 'TEXT'],
  ['operator', 'TEXT'], ['effective_time', 'TEXT'], ['remark', 'TEXT']]) {
  if (addCol('probability_version', c, t, d ?? null)) n++;
}

/* ---------- sys_config ---------- */
for (const [c, t, d] of [['group_name', 'TEXT'], ['label', 'TEXT']]) {
  if (addCol('sys_config', c, t, d ?? null)) n++;
}

/* ---------- odds_group ---------- */
for (const [c, t, d] of [['odds_group_name', 'TEXT'], ['box_id', 'INTEGER', 0],
  ['version', 'TEXT'], ['remark', 'TEXT'], ['update_time', 'TEXT']]) {
  if (addCol('odds_group', c, t, d ?? null)) n++;
}

/* ---------- goods ---------- */
for (const [c, t, d] of [['name_en', 'TEXT'], ['name_es', 'TEXT'], ['cover_image', 'TEXT'],
  ['images', 'TEXT'], ['original_price', 'REAL', 0], ['integral_price', 'REAL', 0],
  ['sales_count', 'INTEGER', 0], ['stock', 'INTEGER', 0], ['remark', 'TEXT']]) {
  if (addCol('goods', c, t, d ?? null)) n++;
}

/* ---------- goods_category ---------- */
for (const [c, t, d] of [['name_en', 'TEXT'], ['name_es', 'TEXT'], ['icon', 'TEXT'],
  ['sort', 'INTEGER', 0], ['remark', 'TEXT']]) {
  if (addCol('goods_category', c, t, d ?? null)) n++;
}

/* ---------- member ---------- */
for (const [c, t, d] of [['nickname', 'TEXT'], ['avatar', 'TEXT'], ['country_code', 'TEXT'],
  ['currency_code', 'TEXT'], ['register_ip', 'TEXT'], ['last_login_ip', 'TEXT'],
  ['last_login_time', 'TEXT'], ['invite_code', 'TEXT'], ['is_new_user', 'INTEGER', 0],
  ['gender', 'INTEGER', 0], ['level_id', 'INTEGER', 0], ['star_level', 'INTEGER', 0],
  ['freeze_balance', 'REAL', 0], ['inviter_id', 'INTEGER', 0], ['is_demo', 'INTEGER', 0],
  ['timezone', 'TEXT']]) {
  if (addCol('member', c, t, d ?? null)) n++;
}

console.log(`[migrate] 数据库: ${target}`);
console.log(`[migrate] 迁移完成：新增 ${n} 项`);
for (const t of ['blind_box', 'blind_box_goods', 'sys_config', 'goods', 'member', 'member_task']) {
  console.log(`  ${t}: ${tableExists(t) ? cols(t).length + ' 列' : '不存在'}`);
}
db.close();
