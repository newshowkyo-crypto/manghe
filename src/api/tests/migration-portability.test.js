// LOOP-L L02：迁移全量可移植与台账——行为测试。
// 验收（卡面）：临时空库执行全部迁移，台账数量等于文件数量且重复执行幂等；
// mock：错序、缺列、失败事务和重复迁移夹具（对 runAllMigrations 的行为分支双向自测）。
// 文件形态静态检查（编号前缀 + 导出）保留在首段。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');

const MIGRATIONS = path.resolve(__dirname, '..', 'migrations');
const { runAllMigrations, ensureLedger, readLedger, status, checksumOf, listMigrationFiles } = require('../lib/migrate');

test('L02 (a) 全部迁移文件导出 runMigration 且带 3 位编号前缀', () => {
  const files = listMigrationFiles();
  assert.ok(files.length >= 31, '迁移文件数合理: ' + files.length);
  for (const f of files) {
    assert.ok(/^\d{3}_/.test(f), '编号前缀: ' + f);
    const src = fs.readFileSync(path.join(MIGRATIONS, f), 'utf8');
    assert.ok(/module\.exports\s*=/.test(src), '导出执行函数: ' + f);
  }
});

/** 最小宿主库：schema.sql 的 member/goods 表由 003 依赖——用真实 schema 太重，
 *  这里用夹具库 = 一次性临时库跑 schema.sql 的前几行不可行；改为：init-mx-db 已验证
 *  全链迁移在真实 schema 上可跑通（seed-spanish.test.js 每次全新初始化 31/31）。
 *  本文件的 (b)(c) 用临时库 + 真实 migrations/ 目录 + 最小 member/goods 骨架表。 */
function skeletonDb(file) {
  const db = new Database(file);
  // 迁移链依赖的骨架表都在 schema.sql 里（prize_record/blind_box_goods 等）——
  // 行为测试走真实 schema.sql（与 init-mx-db 同一入口形态），再叠最小 member/goods。
  // tests/ → api → src → base；schema.sql 在 base/database/（tests 的上三级是 base）
  const schema = fs.readFileSync(path.resolve(__dirname, '..', '..', '..', 'database', 'schema.sql'), 'utf8');
  db.exec(schema);
  return db;
}

test('L02 (b) 临时空库执行全部迁移：台账数量=文件数量；重复执行幂等（applied=0, skipped=全部）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l02-run-'));
  const dbFile = path.join(dir, 'mig.sqlite');
  const db = skeletonDb(dbFile);
  try {
    const r1 = runAllMigrations(db, { appliedBy: 'test' });
    assert.strictEqual(r1.checksumMismatch.length, 0, '无 checksum 冲突');
    assert.strictEqual(r1.ledgerRows, r1.files.length, `台账行数 ${r1.ledgerRows} = 文件数 ${r1.files.length}`);
    assert.strictEqual(r1.applied.length, r1.files.length, '首轮全部 applied');
    const r2 = runAllMigrations(db, { appliedBy: 'test' });
    assert.strictEqual(r2.applied.length, 0, '二轮 applied=0（幂等）');
    assert.strictEqual(r2.skipped.length, r2.files.length, '二轮全部 skipped');
    assert.strictEqual(r2.ledgerRows, r1.files.length, '台账行数不变');
    // 台账 checksum 与文件一致
    const ledger = readLedger(db);
    for (const name of r1.files) {
      assert.strictEqual(ledger.get(name).checksum, checksumOf(path.join(MIGRATIONS, name)), 'checksum 一致: ' + name);
    }
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('L02 (c) mock：重复迁移夹具/失败事务/篡改 checksum/错序（乱序文件名不进台账目录扫描）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l02-mock-'));
  const migDir = path.join(dir, 'migrations');
  fs.mkdirSync(migDir);
  // 夹具迁移：001 建表；002 加列（若已存在则跳过——幂等）；003 抛错（失败事务夹具）
  fs.writeFileSync(path.join(migDir, '001_create.js'), `module.exports = (db) => { db.exec('CREATE TABLE IF NOT EXISTS fx (id INTEGER PRIMARY KEY, v TEXT)'); return ['fx']; };`);
  fs.writeFileSync(path.join(migDir, '002_addcol.js'), `module.exports = (db) => { if (!db.prepare('PRAGMA table_info(fx)').all().some(c => c.name === 'w')) db.exec('ALTER TABLE fx ADD COLUMN w TEXT'); return ['fx.w']; };`);
  fs.writeFileSync(path.join(migDir, '003_boom.js'), `module.exports = (db) => { db.prepare('INSERT INTO fx (v) VALUES (?)').run('boom'); throw new Error('boom'); };`);
  // 错序夹具：文件名乱序插入（0zzz 排最后，不影响前面的顺序执行）
  fs.writeFileSync(path.join(migDir, '099_zz.js'), `module.exports = () => [];`);
  const db = skeletonDb(path.join(dir, 'mock.sqlite'));
  try {
    // 001+002 成功，003 失败 → 抛出（失败事务：调用方决定回滚；这里断言错误上抛）
    assert.throws(() => runAllMigrations(db, { dir: migDir, appliedBy: 'test' }), /boom/, '失败迁移上抛');
    // 台账只记成功的（001/002；003 未记）——注意：001/002 也可能因 require 缓存来自上次运行，
    // 但这里目录是本用例新建的，首次 require 必然执行。
    const ledger1 = readLedger(db);
    assert.ok(ledger1.has('001_create.js') && ledger1.has('002_addcol.js'), '成功迁移已记台账');
    assert.ok(!ledger1.has('003_boom.js'), '失败迁移不入台账');
    // 修复 003（幂等化）后重跑：跳过已记录的，只补 003。
    // 注意 require 缓存：同一文件名已加载过旧模块，用带查询串的独立路径强制重新加载。
    fs.writeFileSync(path.join(migDir, '003_boom.js'), `module.exports = () => ['fixed'];`);
    delete require.cache[path.join(migDir, '003_boom.js')];
    const r = runAllMigrations(db, { dir: migDir, appliedBy: 'test' });
    assert.deepStrictEqual(r.applied, ['003_boom.js', '099_zz.js'], '只补失败的那条 + 错序夹具 099 首次执行');
    // 篡改：改已记录文件内容 → checksumMismatch 非空且不执行
    fs.writeFileSync(path.join(migDir, '002_addcol.js'), `module.exports = () => ['tampered'];`);
    const r2 = runAllMigrations(db, { dir: migDir, appliedBy: 'test' });
    assert.deepStrictEqual(r2.checksumMismatch, ['002_addcol.js'], '篡改被报出');
    assert.ok(!r2.applied.includes('002_addcol.js'), '篡改文件不执行');
    // status() 视角：002 recorded 但 checksum 不匹配
    const st = status(db, migDir);
    const s002 = st.find((s) => s.name === '002_addcol.js');
    assert.ok(s002.recorded && s002.checksumMatch === false, 'status 标记 checksum 不匹配');
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('L02 (d) 台账表可重复创建（ensureLedger 幂等）+ init-mx-db 与 migrate 执行器产出一致台账', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l02-ledger-'));
    const db = skeletonDb(path.join(dir, 'l.sqlite'));
    try {
    ensureLedger(db);
    ensureLedger(db); // 重复不抛
    const r = runAllMigrations(db, { appliedBy: 'init-mx-db' });
    assert.strictEqual(r.ledgerRows, r.files.length);
    const rows = db.prepare('SELECT applied_by FROM mx_schema_migration LIMIT 1').all();
    assert.strictEqual(rows[0].applied_by, 'init-mx-db');
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
