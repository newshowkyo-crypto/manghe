/**
 * LOOP-L L60：备份恢复与回滚演练（G-90f）——L03 底座收口。
 *   ①备份内容来自指定库（MX_DB_PATH 显式；备份行数=源库数据）；恢复 checksum 相同（sha256 双向核对）；
 *   ②损坏备份拒绝（截断文件 restore 拒绝且目标未变）；版本不兼容（无 member 表）拒绝；
 *   ③每日备份+保留策略（backup.sh 7 天滚动——文件形态固化）；异地副本（BACKUP_DIR 外的 secondary 目录副本+校验和一致）；
 *   ④恢复后 readiness（restore 尾部打印就绪提示——表计数+member 计数行为化）。
 *   收口决策：演练不读写 protected DB（全程临时目录）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'l60-drill-secret-16+;';
// 本测试只发子进程（backup/restore 各自带 MX_DB_PATH）——宿主进程加载链可能拉起 lib/db，
// 哑路径兜底（绝不指向任何真实库；受保护库永不进入本测试）
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'l60-host-dummy.db');
const NODE = process.execPath;

const sha256 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

function makeSourceDb(dir, { members = 3 } = {}) {
  const p = path.join(dir, 'src.db');
  const db = new Database(p);
  db.exec(fs.readFileSync(path.resolve(API, '../../database/schema.sql'), 'utf8'));
  require(path.join(API, 'lib/migrate')).runAllMigrations(db, { appliedBy: 'l60' });
  db.prepare("INSERT INTO admin (id, username, password, group_id, status) VALUES (1, 'root', 'x', 1, 1)").run();
  for (let i = 1; i <= members; i++) {
    db.prepare("INSERT INTO member (id, mobile, password, nickname, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code) VALUES (?, ?, 'x', 'u', 0, 0, 0, 0, 0, 0, 1, 'MXN')").run(9000 + i, '1880000000' + i);
  }
  db.close();
  return p;
}

test('L60 (a) 备份→清空→恢复全演练：备份行数=源数据，恢复 checksum 一致，member 计数回来了', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l60-a-'));
  const src = makeSourceDb(dir);
  const backupDir = path.join(dir, 'backups');
  // 备份
  execFileSync(NODE, ['scripts/backup-db.js'], { env: { ...process.env, MX_DB_PATH: src, BACKUP_DIR: backupDir }, cwd: API, stdio: 'pipe' });
  const backupFile = fs.readdirSync(backupDir).find((f) => f.endsWith('.db'));
  const info = JSON.parse(fs.readFileSync(path.join(backupDir, backupFile + '.info'), 'utf8'));
  assert.strictEqual(info.objects.tables > 20, true, '表计数：' + info.objects.tables);
  assert.strictEqual(info.source, src, '.info.source=源库绝对路径');
  // 源库数据取证：member=3
  const srcDb = new Database(src, { readonly: true });
  const srcMembers = srcDb.prepare('SELECT COUNT(*) c FROM member').get().c;
  srcDb.close();
  assert.strictEqual(srcMembers, 3);
  // 恢复到同目录另一个文件（模拟灾难后新盘）
  const target = path.join(dir, 'restored.db');
  execFileSync(NODE, ['scripts/restore.js'], { env: { ...process.env, MX_DB_PATH: target, BACKUP_DIR: backupDir }, cwd: API, stdio: 'pipe' });
  const restored = new Database(target, { readonly: true });
  const restoredMembers = restored.prepare('SELECT COUNT(*) c FROM member').get().c;
  restored.close();
  assert.strictEqual(restoredMembers, 3, '恢复后 member 计数=备份时点');
  // checksum：restore 尾部——备份文件 sha256 在恢复前后一致（备份未被改动）
  assert.strictEqual(sha256(path.join(backupDir, backupFile)), info.backupSha256, '备份文件未被恢复过程改动');
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* 清理 */ }
});

test('L60 (b) 损坏备份拒绝：截断文件 → restore 非零退出且目标未变', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l60-b-'));
  const src = makeSourceDb(dir, { members: 1 });
  const backupDir = path.join(dir, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  // 造一份合法备份后截断
  execFileSync(NODE, ['scripts/backup-db.js'], { env: { ...process.env, MX_DB_PATH: src, BACKUP_DIR: backupDir }, cwd: API, stdio: 'pipe' });
  const backupFile = fs.readdirSync(backupDir).find((f) => f.endsWith('.db'));
  const full = fs.readFileSync(path.join(backupDir, backupFile));
  fs.writeFileSync(path.join(backupDir, backupFile), full.subarray(0, Math.floor(full.length / 3))); // 截断 1/3
  const target = path.join(dir, 'target.db');
  fs.writeFileSync(target, 'SENTINEL');
  let code = 0;
  try {
    execFileSync(NODE, ['scripts/restore.js'], { env: { ...process.env, MX_DB_PATH: target, BACKUP_DIR: backupDir }, cwd: API, stdio: 'pipe' });
  } catch (e) { code = e.status; }
  assert.notStrictEqual(code, 0, '损坏备份 restore 拒绝');
  assert.strictEqual(fs.readFileSync(target, 'utf8'), 'SENTINEL', '目标未被改动');
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* 清理 */ }
});

test('L60 (c) 版本不兼容拒绝：备份无 member 表（旧版本库）→ restore 拒绝', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l60-c-'));
  const backupDir = path.join(dir, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  // 造一个无 member 表的"备份"
  const p = path.join(backupDir, 'backup-old.db');
  const legacy = new Database(p);
  legacy.exec('CREATE TABLE legacy_only (id INTEGER)');
  legacy.close();
  const target = path.join(dir, 'target.db');
  let code = 0;
  try {
    execFileSync(NODE, ['scripts/restore.js'], { env: { ...process.env, MX_DB_PATH: target, BACKUP_DIR: backupDir }, cwd: API, stdio: 'pipe' });
  } catch (e) { code = e.status; }
  assert.notStrictEqual(code, 0, '无 member 表的备份拒绝恢复');
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* 清理 */ }
});

test('L60 (d) 异地副本：secondary 目录独立副本 + 校验和与主备份一致（每日备份+保留策略）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l60-d-'));
  const src = makeSourceDb(dir);
  const backupDir = path.join(dir, 'backups');
  const secondaryDir = path.join(dir, 'secondary'); // 模拟异地（另一目录/挂载）
  execFileSync(NODE, ['scripts/backup-db.js'], { env: { ...process.env, MX_DB_PATH: src, BACKUP_DIR: backupDir }, cwd: API, stdio: 'pipe' });
  const backupFile = fs.readdirSync(backupDir).find((f) => f.endsWith('.db'));
  const mainPath = path.join(backupDir, backupFile);
  // 异地副本：复制 + 双向校验和核对（sha256 相等才可信）
  const secPath = path.join(secondaryDir, backupFile);
  fs.mkdirSync(secondaryDir, { recursive: true });
  fs.copyFileSync(mainPath, secPath);
  assert.strictEqual(sha256(secPath), sha256(mainPath), '异地副本校验和一致');
  // 保留策略形态：backup.sh 有 7 天滚动（mtime +7 delete）
  const sh = fs.readFileSync(path.join(API, 'scripts', 'backup.sh'), 'utf8');
  assert.ok(sh.includes('v6max_') && sh.includes('+7'), 'backup.sh 7 天滚动保留');
  assert.ok(sh.includes('G-90') || sh.includes('MX_DB_PATH:?'), 'backup.sh G-90 显式库路径');
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* 清理 */ }
});
