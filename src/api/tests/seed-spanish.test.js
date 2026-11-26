// LOOP-K N32：全新库初始化 + 扫描为 0 + 逐类抽查 + 双向自测。
// 文件顶部先把 MX_DB_PATH 指到临时库（写法参照 banner-config.test.js:4-6）。
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n32-fresh-'));
const FRESH = path.join(TMP, 'fresh.db');
process.env.MX_DB_PATH = FRESH;

const API_DIR = path.join(__dirname, '..');
const { getDB } = require('../lib/db');
const { scanDb } = require('../scripts/scan-db-chinese');
const tripwire = fs.existsSync('E:/海外盲盒/docs/LOOP-K/review-tools/db-tripwire.cjs')
  ? 'E:/海外盲盒/docs/LOOP-K/review-tools/db-tripwire.cjs' : null;

// 种子链清单（N54 调整时改这一处）
const SEED_CHAIN = ['scripts/seed-prizes-mx.js', 'scripts/seed-campaign-defaults.js', 'scripts/seed-legal-docs.js'];

/** 全新初始化：init-mx-db（schema.sql+迁移链）子进程 + 种子链子进程（全部显式 MX_DB_PATH + 防误开预加载） */
function runInitAndSeeds() {
  const baseEnv = { ...process.env, MX_DB_PATH: FRESH };
  if (tripwire) baseEnv.NODE_OPTIONS = '--require ' + tripwire;
  execFileSync(process.execPath, ['scripts/init-mx-db.js'], { env: baseEnv, cwd: API_DIR });
  for (const s of SEED_CHAIN) {
    execFileSync(process.execPath, [path.join(API_DIR, s)], { env: { ...baseEnv }, cwd: API_DIR });
  }
}

const db = getDB();
runInitAndSeeds();

after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 清理 */ } });

test('N32 ① 全新库扫描：scanDb 为空数组', () => {
  const hits = scanDb(db);
  assert.deepStrictEqual(hits, [], '全新库应为 0 命中：' + JSON.stringify(hits.slice(0, 8)));
});

test('N32 ② 逐类抽查：分类 remark、奖品名、盒名、活动名、权限组', () => {
  const cat = (id) => db.prepare('SELECT remark FROM goods_category WHERE id = ?').get(id).remark;
  assert.strictEqual(cat(101), 'Tarjetas de regalo y productos digitales');
  assert.strictEqual(cat(102), 'Efectivo directo');
  assert.strictEqual(cat(103), 'Artículos premium');
  assert.strictEqual(cat(104), 'Electrónicos destacados');
  assert.strictEqual(cat(105), 'Cultura mexicana');
  assert.strictEqual(db.prepare('SELECT name FROM goods WHERE id = 10000').get().name, 'Tarjeta Amazon MX $50');
  assert.strictEqual(db.prepare('SELECT name FROM blind_box WHERE id = 8001').get().name, 'Caja Gamer');
  assert.strictEqual(db.prepare("SELECT name FROM campaign_config WHERE key = 'signin_ladder'").get().name, 'Escalera de 7 días');
  assert.strictEqual(db.prepare('SELECT name FROM auth_group WHERE id = 1').get().name, 'Superadministrador MX');
});

test('N32 ③ 双向自测：中文行/¥ 报出（表列 rowid 对）；西语英文不报；track_settings 的 USD 不报', () => {
  // 中文 goods.name
  const i1 = db.prepare("INSERT INTO goods (id, name, price) VALUES (990001, '中文奖品测试', 100)").run();
  let hits = scanDb(db);
  assert.ok(hits.some((h) => h.table === 'goods' && h.column === 'name' && h.rowid === Number(i1.lastInsertRowid) && h.kind === 'han'), '中文 goods.name 报出');
  // ¥ 在内容列
  db.prepare("UPDATE goods SET name = 'Premio ¥especial' WHERE id = 990001").run();
  hits = scanDb(db);
  assert.ok(hits.some((h) => h.table === 'goods' && h.column === 'name' && h.rowid === 990001 && h.kind.startsWith('currency')), '¥ 在 goods.name 报出');
  // 纯西语与纯英文名称不报
  db.prepare("UPDATE goods SET name = 'Premio Especial' WHERE id = 990001").run();
  hits = scanDb(db);
  assert.ok(!hits.some((h) => h.rowid === 990001), '西语名称不报');
  // track_settings 含 USD 不报（不是内容列）——需先建表
  db.exec(`CREATE TABLE IF NOT EXISTS track_settings (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE, value TEXT, updated_at TEXT)`);
  db.prepare("INSERT INTO track_settings (key, value) VALUES ('n32_probe', '{\"coin\":\"USD\"}')").run();
  hits = scanDb(db);
  assert.ok(!hits.some((h) => h.table === 'track_settings'), 'track_settings 的 USD 不报');
  // 清理
  db.prepare('DELETE FROM goods WHERE id = 990001').run();
  db.prepare("DELETE FROM track_settings WHERE key = 'n32_probe'").run();
});

test('N32 ④ 迁移 037 裁决：全新库扫描为 0 → 不建迁移（本断言钉住结论）', () => {
  const hits = scanDb(db);
  assert.strictEqual(hits.length, 0, '重扫为 0（前面自测行已清理）');
  assert.ok(!fs.existsSync(path.join(API_DIR, 'migrations', '037_seed_spanish.js')), '无需 037——旧迁移无写库中文行');
});
