// LOOP-L L45：法律协议数据模型——行为测试（真实 lib/legal-docs + agreement 表，临时库）。
// 卡面：(1) 当前协议查询、版本接受、过期文档不可接受；(2) mock：缺文档、待法务、语言回退；
// (3) 系统：新库种子、后台编辑、H5 展示。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'l45-legal-secret-16';
const legalDocs = require('../lib/legal-docs');

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l45-'));
  const db = new Database(path.join(dir, 'l.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(db, { appliedBy: 't' });
  return { db, cleanup: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function seedDoc(db, overrides = {}) {
  const row = Object.assign({
    type: 'terms', title: 'Términos', content: '<p>contenido</p>', sort: 1, status: 1,
    version: 1, legal_status: 'approved', language: 'es-MX', effective_at: '2026-01-01 00:00:00',
  }, overrides);
  db.prepare(`INSERT INTO agreement (type, title, content, sort, status, version, legal_status, language, effective_at)
    VALUES (@type, @title, @content, @sort, @status, @version, @legal_status, @language, @effective_at)`).run(row);
  return row;
}

test('L45 (a) 迁移 042：agreement 新列 + agreement_acceptance 表；重复执行幂等', () => {
  const { db, cleanup } = makeDb();
  try {
    const cols = db.prepare('PRAGMA table_info(agreement)').all().map((c) => c.name);
    for (const c of ['version', 'effective_at', 'legal_status', 'language']) assert.ok(cols.includes(c), '列存在: ' + c);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE name='agreement_acceptance'").get();
    assert.ok(tables, '接受记录表存在');
    const run = require('../migrations/042_legal_agreement_model');
    assert.deepStrictEqual(run(db), [], '重复执行幂等');
  } finally { cleanup(); }
});

test('L45 (b) 当前协议查询：approved 下发 content+version；draft/pending_legal 不下发 content（unavailable 标记）；缺文档 null', () => {
  const { db, cleanup } = makeDb();
  try {
    seedDoc(db, { type: 'terms', legal_status: 'approved' });
    seedDoc(db, { type: 'privacy', legal_status: 'pending_legal', content: '<p>borrador</p>' });
    // approved → 完整下发
    const terms = legalDocs.getDoc(db, 'terms');
    assert.strictEqual(terms.legal_status, 'approved');
    assert.strictEqual(terms.version, 1);
    assert.strictEqual(terms.language, 'es-MX');
    assert.ok(terms.content.includes('contenido'), 'approved 下发 content');
    // pending_legal → content null + unavailable
    const privacy = legalDocs.getDoc(db, 'privacy');
    assert.strictEqual(privacy.legal_status, 'pending_legal');
    assert.strictEqual(privacy.content, null, '待法务不下发 content');
    assert.strictEqual(privacy.unavailable, true);
    // 缺文档 → null
    assert.strictEqual(legalDocs.getDoc(db, 'adult_self_exclusion'), null);
    // listDocs 只列 approved
    const listed = legalDocs.listDocs(db).map((r) => r.type);
    assert.ok(listed.includes('terms') && !listed.includes('privacy'), 'listDocs 只列 approved');
  } finally { cleanup(); }
});

test('L45 (c) 版本接受：accept 幂等（UNIQUE）；待法务/缺文档不可接受；版本升级后旧接受保留、新版本需重新接受', () => {
  const { db, cleanup } = makeDb();
  try {
    seedDoc(db, { type: 'terms', legal_status: 'approved', version: 1 });
    // 接受 v1
    let r = legalDocs.acceptDoc(db, 9001, 'terms');
    assert.strictEqual(r.ok, true, '接受 v1');
    assert.strictEqual(r.version, 1);
    // 重复接受幂等
    r = legalDocs.acceptDoc(db, 9001, 'terms');
    assert.strictEqual(r.ok, true);
    assert.strictEqual(db.prepare('SELECT count(*) c FROM agreement_acceptance WHERE member_id=9001').get().c, 1, '重复接受不重复落行');
    // 待法务不可接受
    seedDoc(db, { type: 'privacy', legal_status: 'pending_legal', content: '<p>x</p>' });
    r = legalDocs.acceptDoc(db, 9001, 'privacy');
    assert.strictEqual(r.ok, false, '待法务不可接受');
    assert.strictEqual(r.reason, 'pending_legal');
    // 缺文档不可接受
    r = legalDocs.acceptDoc(db, 9001, 'adult_self_exclusion');
    assert.strictEqual(r.ok, false, '缺文档不可接受');
    // 版本升级（后台编辑 v2）→ 旧接受保留、新版本需重新接受
    db.prepare("UPDATE agreement SET version = 2, content = '<p>v2</p>' WHERE type = 'terms'").run();
    r = legalDocs.acceptDoc(db, 9001, 'terms');
    assert.strictEqual(r.version, 2, '新版本接受');
    const acc = db.prepare('SELECT count(*) c FROM agreement_acceptance WHERE member_id=9001 AND agreement_type=\'terms\'').get().c;
    assert.strictEqual(acc, 2, 'v1 与 v2 各一条接受记录');
    assert.strictEqual(legalDocs.getAcceptance(db, 9001, 'terms').version, 2, '最新接受为 v2');
  } finally { cleanup(); }
});

test('L45 (d) 语言回退：es-MX 缺省；非 es-MX 行为记录 language 字段（G-04 不做切换，语言按国别决定）', () => {
  const { db, cleanup } = makeDb();
  try {
    seedDoc(db, { type: 'terms', language: 'es-MX' });
    const t = legalDocs.getDoc(db, 'terms');
    assert.strictEqual(t.language, 'es-MX');
    // 语言字段是记录性的——G-04 站点不提供切换，回退逻辑由 i18n 层承担
    seedDoc(db, { type: 'privacy', language: 'en-US', legal_status: 'approved' });
    assert.strictEqual(legalDocs.getDoc(db, 'privacy').language, 'en-US', 'language 字段如实记录');
  } finally { cleanup(); }
});
