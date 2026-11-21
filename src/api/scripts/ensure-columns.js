const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir=require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
const fs=require('fs');
const path=require('path');
const Database=require('better-sqlite3');
// R3-P1-07: 支持 DB_PATH 环境变量
const { getTestDbPath } = require('../lib/test-db');

const db = new Database(r13TestContext.dbPath);
db.pragma('foreign_keys = OFF');

function cols(t) { return db.prepare(`PRAGMA table_info("${t}")`).all().map(c => c.name); }

function ensureCol(table, col, decl) {
  if (cols(table).includes(col)) return false;
  db.exec(`ALTER TABLE "${table}" ADD COLUMN "${col}" ${decl}`);
  console.log(`  + ${table}.${col}`);
  return true;
}

console.log('=== 补列 ===');
// 核心外键：奖品 ↔ 等级条目
ensureCol('blind_box_goods', 'odds_id', 'INTEGER');
ensureCol('blind_box_goods', 'is_lord_certificate', 'INTEGER DEFAULT 0');
ensureCol('blind_box_goods', 'tower_effect', 'INTEGER DEFAULT 0');
ensureCol('blind_box_goods', 'odds_lottery_bg_text', 'TEXT');
ensureCol('blind_box_goods', 'blind_box_text', 'TEXT');
ensureCol('blind_box_goods', 'status_text', 'TEXT');
ensureCol('odds_item', 'box_id', 'INTEGER');
ensureCol('odds_item', 'odds_id', 'INTEGER');
ensureCol('odds_item', 'active_rate', 'REAL DEFAULT 0');
ensureCol('odds_item', 'rate_field', 'TEXT');
ensureCol('odds_item', 'sort', 'INTEGER DEFAULT 0');
ensureCol('odds_item', 'image', 'TEXT');
ensureCol('odds_item', 'image_bg', 'TEXT');
ensureCol('odds_item', 'lottery_bg', 'TEXT');
ensureCol('odds_item', 'update_time', 'INTEGER');
ensureCol('odds_item', 'title_en', 'TEXT');
ensureCol('odds_item', 'title_es', 'TEXT');
ensureCol('odds_item', 'demo_rate', 'REAL DEFAULT 0');
ensureCol('odds_item', 'star_rate', 'REAL DEFAULT 0');

console.log('\n=== 索引 ===');
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_bbg_odds ON blind_box_goods(odds_id);
  CREATE INDEX IF NOT EXISTS idx_bbg_boxid ON blind_box_goods(box_id);
  CREATE INDEX IF NOT EXISTS idx_odds_item_box ON odds_item(box_id);
`);

console.log('\n完成');
db.close();
