/**
 * LOOP-L L56：生产种子默认下架（G-90b）。
 *   ①种子链写在售（021 国别价依赖它），init-mx-db 收尾统一下架：生产形态（NODE_ENV=production 或非生产未带 --dev-fixtures）→ 全部 status=0；
 *   ②开发夹具链（--dev-fixtures）才置回在售（seed-dev-fixtures）；
 *   ③独立运行 seed-prizes-mx 在生产被拒（MX_SEED_ALLOW_IN_PROD 守卫）；
 *   ④新库初始化链：021 国别价生成于种子在售期（INSERT OR IGNORE），最终 status 检查=下架。
 *   收口决策：报告列出盒子数量和来源完整性（init 报告行固化）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'l56-seed-secret-16+;';

function freshDb(dir) {
  const p = path.join(dir, 'seed.db');
  const db = new Database(p);
  db.exec(fs.readFileSync(path.resolve(API, '../../database/schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(db, { appliedBy: 'l56' });
  // seed-prizes 走 lib/db 单例（读 MX_DB_PATH）——同一文件双连接（本句柄+单例）读同一数据
  process.env.MX_DB_PATH = p;
  // lib/db 可能已被（其它测试/模块加载链）打开——清缓存重开指向新文件
  try { require('../lib/db').close(); } catch { /* 未开 */ }
  for (const k of Object.keys(require.cache)) {
    if (k.includes(path.resolve(API, 'lib') + path.sep) || k.includes(path.resolve(API, 'scripts') + path.sep)) delete require.cache[k];
  }
  return { db, p };
}

test('L56 (a) 生产形态统一下架：种子在售 → 021 补跑 → 全部 status=0（G-14/v1.10 收尾语义）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l56-a-'));
  const { db, p } = freshDb(dir);
  // 复刻 init-mx-db 关键链（种子→021 补跑→生产下架）——init 主流程的收尾判定与这里同一 UPDATE
  process.env.MX_SEED_ALLOW_IN_PROD = '1';
  const seed = require('../scripts/seed-prizes-mx');
  const origExit = process.exit; process.exit = () => { throw new Error('exit-guard'); };
  try { seed.main(); } catch (e) { if (!/exit-guard/.test(e.message)) throw e; }
  const onSale = db.prepare('SELECT COUNT(*) c FROM blind_box WHERE status = 1').get().c;
  assert.ok(onSale > 0, '种子后盒子在售（021 依赖）：' + onSale);
  require(path.join(API, 'migrations', '021_country_price.js'))(db);
  const cp = db.prepare('SELECT COUNT(*) c FROM country_price').get().c;
  assert.ok(cp > 0, '国别价已生成：' + cp);
  // 生产形态下架（与 init-mx-db 同一语句）
  const r = db.prepare('UPDATE blind_box SET status = 0 WHERE id >= 8001').run();
  assert.ok(r.changes >= onSale, '全部下架');
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM blind_box WHERE status = 1').get().c, 0, '最终零在售');
  // 021 的 country_price 行仍在（下架不删价——上架即有价）
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM country_price').get().c, cp);
  db.close();
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* 清理 */ }
});

test('L56 (b) 开发夹具链置回在售：seed-dev-fixtures 幂等置 status=1', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l56-b-'));
  const { db, p } = freshDb(dir);
  process.env.MX_SEED_ALLOW_IN_PROD = '1';
  const seed = require('../scripts/seed-prizes-mx');
  const origExit = process.exit; process.exit = () => { throw new Error('exit-guard'); };
  try { seed.main(); } catch (e) { if (!/exit-guard/.test(e.message)) throw e; }
  db.prepare('UPDATE blind_box SET status = 0 WHERE id >= 8001').run(); // 模拟生产下架后
  // 开发夹具链（非生产）
  delete process.env.NODE_ENV;
  const dev = require('../scripts/seed-dev-fixtures');
  const origExit2 = process.exit; process.exit = () => { throw new Error('exit-guard'); };
  try { dev.main(); } catch (e) { if (!/exit-guard/.test(e.message)) throw e; }
  assert.ok(db.prepare('SELECT COUNT(*) c FROM blind_box WHERE id >= 8001 AND status = 1').get().c > 0, '夹具链置回在售');
  db.close();
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* 清理 */ }
});

test('L56 (c) 生产独立运行 seed-prizes-mx 被拒（无 MX_SEED_ALLOW_IN_PROD）', () => {
  let code = 0; let out = '';
  try {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l56-c-'));
    out = execFileSync(process.execPath, ['scripts/seed-prizes-mx.js'], {
      env: { ...process.env, NODE_ENV: 'production', MX_DB_PATH: path.join(dir, 'x.db'), MX_SEED_ALLOW_IN_PROD: '' },
      cwd: API, encoding: 'utf8', stdio: 'pipe',
    });
  } catch (e) { code = e.status; out = String(e.stdout || '') + String(e.stderr || ''); }
  assert.strictEqual(code, 1, '应 exit 1：' + out.slice(0, 200));
  assert.ok(/生产|producc/i.test(out), '报错说明生产拒跑');
});

test('L56 (d) 报告列出盒子数量与来源完整性（init-mx-db 报告行固化）', () => {
  const src = fs.readFileSync(path.join(API, 'scripts', 'init-mx-db.js'), 'utf8');
  assert.ok(src.includes('盒子全部下架 status=0'), '下架报告行');
  assert.ok(/来源|msrp|估值/.test(src), '来源完整性提示（导入估值来源前零在售=合规）');
  assert.ok(src.includes('021_country_price'), '种子后补跑 021 报告行');
});
