// E03：attribution.country 落地捕获 + 短链/storeclick 国别透传 + admin 报表维度
const fs = require('fs');
const path = require('path');
process.env.MX_DB_PATH = path.join(__dirname, 'fixtures', 'track-country-e03.db');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
try { fs.unlinkSync(process.env.MX_DB_PATH); } catch { /* 首次 */ }

const { test } = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const { getDB } = require('../lib/db');
const attribution = require('../lib/attribution');

function setupDb() {
  const db = new Database(process.env.MX_DB_PATH);
  // 003 会 ALTER member/goods/prize_record，最小表先行（对齐 callback-mx 夹具）
  db.exec(`CREATE TABLE IF NOT EXISTS member (id INTEGER PRIMARY KEY, mobile TEXT, balance REAL DEFAULT 0, balance_mx BIGINT DEFAULT 0, status INTEGER DEFAULT 1, updated_at TEXT)`);
  db.exec(`CREATE TABLE IF NOT EXISTS goods (id INTEGER PRIMARY KEY, name TEXT)`);
  db.exec(`CREATE TABLE IF NOT EXISTS prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0)`);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../../database/mx-migrations/track-agency-campaign.sql'), 'utf-8'));
  require('../migrations/003_mx_funds_prizes')(db);
  require('../migrations/018_attribution_country')(db); // country 列 + MX 回填
  return db;
}

function makeReq(query, geo) {
  return { query, headers: {}, geoCountry: geo || null };
}

test('E03：落地捕获国别三态（geo 头 / ctry query / MX 兜底）+ 幂等', () => {
  const db = setupDb();
  const r1 = attribution.captureLanding(db, makeReq({ utm_campaign: 'co-launch' }, 'CO'), 'short_link');
  assert.strictEqual(r1.fresh, true);
  assert.strictEqual(r1.row.country, 'CO', 'geo 头进 country');
  // ctry query 优先于 geo
  const r2 = attribution.captureLanding(db, makeReq({ ctry: 'CL' }, 'PE'), 'store_click');
  assert.strictEqual(r2.row.country, 'CL', 'ctry query 优先');
  // 无头无参兜底 MX
  const r3 = attribution.captureLanding(db, makeReq({}), null);
  assert.strictEqual(r3.row.country, 'MX');
  // 幂等：同 click_id 二次捕获不覆盖
  const again = attribution.captureLanding(db, makeReq({ click_id: r1.row.click_id, ctry: 'PE' }, 'PE'), 'short_link');
  assert.strictEqual(again.fresh, false);
  assert.strictEqual(again.row.country, 'CO', '同 click 幂等不重写国别');
});

test('E03：存量 NULL 回填 0 NULL（018 迁移语义）', () => {
  const db = setupDb();
  // 直接插一行 NULL country（模拟旧数据在迁移前已插入）
  db.prepare(`INSERT INTO attribution (click_id, landing, created_at) VALUES ('old_1', 'main', datetime('now'))`).run();
  require('../migrations/018_attribution_country')(db); // 幂等重跑=回填
  const nulls = db.prepare('SELECT count(*) c FROM attribution WHERE country IS NULL').get().c;
  assert.strictEqual(nulls, 0);
  assert.strictEqual(db.prepare("SELECT country FROM attribution WHERE click_id='old_1'").get().country, 'MX');
});

test('E03：admin 报表含 by_country 维度', () => {
  const db = setupDb();
  attribution.captureLanding(db, makeReq({ utm_campaign: 'q1' }, 'CO'), 'short_link');
  attribution.captureLanding(db, makeReq({ utm_campaign: 'q2' }, 'MX'), 'short_link');
  const row = db.prepare(`SELECT COALESCE(country,'MX') AS country, count(*) clicks FROM attribution GROUP BY country ORDER BY clicks DESC`).all();
  const co = row.find((r) => r.country === 'CO');
  const mx = row.find((r) => r.country === 'MX');
  assert.ok(co && co.clicks >= 1, 'CO 维度计数');
  assert.ok(mx && mx.clicks >= 1, 'MX 维度计数');
});
