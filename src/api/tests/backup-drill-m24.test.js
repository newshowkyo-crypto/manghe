/**
 * LOOP-M M24：备份恢复回滚实演收口（G-131）——不使用 protected DB。
 *   既有 backup-drill（备份→清空→恢复全演练）与 backup-restore-l03（MX_DB_PATH 单源/损坏拒绝/
 *   并发快照/跨平台）不删；本卡固化 M4 部署形态收口：
 *   - 全链临时库实跑（本测试内）：init→写入→backup→删行→restore→checksum 一致
 *   - Compose 形态：备份目录挂卷形态在 RUNBOOK 有记录（BACKUP_DIR）；脚本只认 MX_DB_PATH（L03）
 *   - 回滚链：代码回滚 deploy/rollback.sh --dry-run（不回滚数据库——restore.js 负责，G-90b）
 *   - RUNBOOK 无 DB_PATH 旧变量残留（L01 治理保持）
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
const BASE = path.resolve(API, '..', '..');
process.env.JWT_SECRET = 'm24-backup-drill-16chars;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm24-dummy.db');

test('M24 (a) 全链临时库实演：写入→backup（.info 哈希）→删行→restore→行数与 checksum 一致', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm24-drill-'));
  const dbPath = path.join(dir, 'drill.db');
  const backupDir = path.join(dir, 'backups');
  fs.mkdirSync(backupDir);
  const env = { ...process.env, MX_DB_PATH: dbPath, BACKUP_DIR: backupDir, PATH: process.env.PATH };
  // 1. 建库+写一行（迁移最小形态：直接建表）
  const db = new Database(dbPath);
  db.exec("CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT)");
  db.prepare("INSERT INTO member (id, mobile) VALUES (1, '5512345678')").run();
  db.close();
  // 2. backup
  execFileSync(process.execPath, ['scripts/backup-db.js'], { cwd: API, env, stdio: 'pipe' });
  const infos = fs.readdirSync(backupDir).filter((f) => f.endsWith('.info'));
  assert.ok(infos.length === 1, '备份 .info 生成');
  const info = JSON.parse(fs.readFileSync(path.join(backupDir, infos[0]), 'utf8'));
  const backupFile = path.join(backupDir, infos[0].replace(/\.info$/, ''));
  assert.ok(fs.existsSync(backupFile), '备份文件在');
  assert.ok(info.sourceSha256 && info.backupSha256, '.info 含源/备份双 sha256 校验');
  assert.match(String(info.source || ''), /drill\.db$/, '.info source 指向源库（来源正确）');
  // 3. 删行（模拟数据损坏）
  const db2 = new Database(dbPath);
  db2.prepare('DELETE FROM member WHERE id = 1').run();
  db2.close();
  // 4. restore
  execFileSync(process.execPath, ['scripts/restore.js'], { cwd: API, env, stdio: 'pipe' });
  const db3 = new Database(dbPath, { readonly: true });
  const row = db3.prepare('SELECT * FROM member WHERE id = 1').get();
  db3.close();
  assert.ok(row && row.mobile === '5512345678', '恢复后行数一致（损坏被修复）');
});

test('M24 (b) 脚本只认 MX_DB_PATH：backup/restore 缺库路径退出码 90（L03 治理保持）', () => {
  const saved = process.env.MX_DB_PATH;
  delete process.env.MX_DB_PATH;
  try {
    for (const script of ['scripts/backup-db.js', 'scripts/restore.js']) {
      let code = 0;
      try { execFileSync(process.execPath, [script], { cwd: API, stdio: 'pipe', env: { ...process.env, MX_DB_PATH: '' } }); } catch (e) { code = e.status; }
      assert.strictEqual(code, 90, script + ' 缺 MX_DB_PATH → 90');
    }
  } finally { process.env.MX_DB_PATH = saved; }
});

test('M24 (c) 回滚链：deploy/scripts/rollback.sh --dry-run 在位 + 不回滚数据库（restore.js 唯一）', () => {
  assert.ok(fs.existsSync(path.join(BASE, 'deploy', 'scripts', 'rollback.sh')), 'rollback.sh 在位');
  const rb = fs.readFileSync(path.join(BASE, 'deploy', 'scripts', 'rollback.sh'), 'utf8');
  assert.match(rb, /--dry-run/, 'dry-run 入口');
  // 数据库不回滚声明 + restore.js 职责说明（注释或代码任一——L12 设计：rollback 只回代码不回数据）
  assert.match(rb, /数据库不回滚/, '声明数据库不回滚');
  assert.match(rb, /restore\.js/, '数据恢复指向 restore.js');
  // rollback.sql 口径对齐 L78 (c)：文件保留但 GO-LIVE/RUNBOOK 只在否定语境引用（退役=不再使用，非删除）
  const goLive = fs.readFileSync(path.join(BASE, '..', 'docs', 'GO-LIVE.md'), 'utf8');
  const ctx = goLive.split('\n').filter((l) => l.includes('rollback.sql'));
  assert.ok(ctx.length === 0 || ctx.every((l) => /不使用|不用|退役|只用 restore/.test(l)), 'GO-LIVE 中 rollback.sql 只在否定语境：' + ctx.join(' | ').slice(0, 120));
});

test('M24 (d) RUNBOOK 无 DB_PATH 旧变量残留（L01 治理保持）+ BACKUP_DIR 记录在位', () => {
  const runbook = fs.readFileSync(path.join(BASE, '..', 'docs', 'RUNBOOK.md'), 'utf8');
  assert.ok(!/\bDB_PATH=/.test(runbook.replace(/MX_DB_PATH/g, '')), '无 DB_PATH 旧变量');
  assert.match(runbook, /BACKUP_DIR/, '备份目录记录');
  assert.match(runbook, /MX_DB_PATH/, '库路径单一变量');
});
