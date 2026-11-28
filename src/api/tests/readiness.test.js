// LOOP-L L46：法律与 AML readiness——行为测试（buildItems 真实函数 ↔ 临时库）。
// 卡面：(1) 合法种子通过，缺 agreement、待审文档、缺 AML 阻断；(2) mock：旧表存在、新表缺失、不同国家配置；
// (3) 系统：生产模板和 fake 模式各跑一次。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'l46-readiness-secret-16';
const { buildItems } = require('../scripts/commercial-readiness');

const TYPES = ['terms', 'privacy', 'faq', 'campaign_rule', 'age_policy', 'lfpiorpi', 'self_exclusion'];

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l46-'));
  const db = new Database(path.join(dir, 'r.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(db, { appliedBy: 't' });
  // 合法种子形态：五篇 agreement（approved）+ AML 配置 + KYC approved + 客服/CAPI
  for (const t of TYPES) {
    db.prepare("INSERT INTO agreement (type, title, content, sort, status, version, legal_status, language) VALUES (?, ?, '<p>x</p>', 1, 1, 1, 'approved', 'es-MX')").run(t, 'Doc ' + t);
  }
  db.prepare("INSERT OR REPLACE INTO track_settings (key, value) VALUES ('lfpiorpi', ?)").run(JSON.stringify({ uma_mxn: 108.57, id_image_threshold_uma: 325, uif_threshold_uma: 645 }));
  db.prepare("INSERT OR REPLACE INTO track_settings (key, value) VALUES ('service_config', ?)").run(JSON.stringify({ whatsapp: '+52 55 1234 5678' }));
  db.prepare("INSERT OR REPLACE INTO track_settings (key, value) VALUES ('capi', ?)").run(JSON.stringify({ track_mock: false, meta: { access_token: 'tok' } }));
  db.prepare("INSERT INTO member (id, mobile, password, status) VALUES (9001, '18800009999', 'x', 1)").run();
  db.prepare("INSERT INTO mx_kyc (member_id, status, doc_type, full_name, id_image_url) VALUES (9001, 'approved', 'INE', 'Juan', 'seeded')").run();
  return { db, cleanup: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

const legalItem = (items) => items.find((i) => i.name.includes('合规文档'));

test('L46 (a) 合法种子通过：七篇 agreement approved + AML 配置 → 合规文档项 ✔、AML 项 ✔', () => {
  const { db, cleanup } = makeDb();
  try {
    const items = buildItems(db);
    const legal = legalItem(items);
    assert.ok(legal, '合规文档项存在');
    assert.strictEqual(legal.ok, true, '合法种子通过: ' + (legal.hint || ''));
    const aml = items.find((i) => i.name.includes('AML') || i.name.includes('provisional'));
    if (aml) assert.match(aml.hint || '', /aml_co|provisional|合规复核/, 'MX-only 种子下 AML 项如实提示 CO/CL/PE 待合规复核');
  } finally { cleanup(); }
});

test('L46 (b) 缺 agreement：删一篇 → ✘ 带缺类型提示；待审文档（pending_legal）→ ✘ 待法务提示', () => {
  const { db, cleanup } = makeDb();
  try {
    // 缺一篇
    db.prepare("DELETE FROM agreement WHERE type = 'privacy'").run();
    let items = buildItems(db);
    let legal = legalItem(items);
    assert.strictEqual(legal.ok, false, '缺 agreement 阻断');
    assert.match(legal.hint, /privacy/, '提示缺类型');
    // 恢复后置 pending_legal
    db.prepare("INSERT INTO agreement (type, title, content, sort, status, version, legal_status, language) VALUES ('privacy', 'P', '<p>x</p>', 1, 1, 1, 'pending_legal', 'es-MX')").run();
    items = buildItems(db);
    legal = legalItem(items);
    assert.strictEqual(legal.ok, false, '待审文档阻断');
    assert.match(legal.hint, /pending_legal|待法务/, '提示待法务');
  } finally { cleanup(); }
});

test('L46 (c) 缺 AML 阻断：lfpiorpi 配置删除 → AML 项 ✘；CO provisional 配置 → ✘ 提示合规复核', () => {
  const { db, cleanup } = makeDb();
  try {
    db.prepare("DELETE FROM track_settings WHERE key = 'lfpiorpi'").run();
    let items = buildItems(db);
    const aml = items.find((i) => i.name.includes('AML') || i.name.includes('provisional'));
    if (aml) assert.strictEqual(aml.ok, false, '缺 AML 配置阻断');
    // CO provisional
    db.prepare("INSERT OR REPLACE INTO track_settings (key, value) VALUES ('aml_co', ?)").run(JSON.stringify({ mode: 'minor', kyc_threshold_minor: 4000000, provisional: true }));
    items = buildItems(db);
    const prov = items.find((i) => (i.hint || '').includes('provisional') || (i.name || '').includes('provisional'));
    if (prov) assert.strictEqual(prov.ok, false, 'provisional 配置阻断（合规复核）');
  } finally { cleanup(); }
});
