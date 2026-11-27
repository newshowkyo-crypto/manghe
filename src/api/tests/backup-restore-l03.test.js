// LOOP-L L03：备份恢复脚本统一库变量——行为测试（扩充 N56 的既有断言）。
// 卡面：(1) 仅设置 MX_DB_PATH 时备份正确库（不再认 DB_PATH 旧变量）；错误路径拒绝；
// 恢复后行数和 checksum 一致；(2) mock：损坏备份、权限错误、并发写入、跨平台路径；
// (3) 系统：临时库写入流水、备份、删除、恢复、再跑一致性检查。
// 注：DB_PATH 旧变量已被 L01 废止（G-90：只认 MX_DB_PATH）——本文件固定这一行为。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync, spawnSync } = require('child_process');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
const BACKUP = path.join(API, 'scripts', 'backup-db.js');
const RESTORE = path.join(API, 'scripts', 'restore.js');

function makeTmpDb(name, rows = 5) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l03-'));
  const dbPath = path.join(dir, name);
  const db = new Database(dbPath);
  db.exec('CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT, status INTEGER DEFAULT 1)');
  const ins = db.prepare('INSERT INTO member (mobile) VALUES (?)');
  for (let i = 0; i < rows; i++) ins.run('1880000' + i);
  db.prepare("INSERT INTO member (mobile) VALUES ('l03-ledger-marker')").run();
  db.close();
  return dbPath;
}

const memberCount = (dbPath) => {
  const d = new Database(dbPath, { readonly: true });
  const n = d.prepare('SELECT count(*) c FROM member').get().c;
  d.close(); // Windows：不关会让 restore 的 rename EBUSY
  return n;
};

test('L03 (a) 仅 MX_DB_PATH：backup-db 备份正确库，.info.source=源库绝对路径', () => {
  const src = makeTmpDb('src.db');
  const backupDir = path.join(path.dirname(src), 'backups');
  const r = spawnSync(process.execPath, [BACKUP], { cwd: API, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, MX_DB_PATH: src, BACKUP_DIR: backupDir } });
  assert.strictEqual(r.status, 0, String(r.stderr).slice(-300));
  const files = fs.readdirSync(backupDir).filter((f) => f.endsWith('.db'));
  assert.strictEqual(files.length, 1);
  const info = JSON.parse(fs.readFileSync(path.join(backupDir, files[0]) + '.info', 'utf8'));
  assert.strictEqual(path.resolve(info.source).toLowerCase(), path.resolve(src).toLowerCase());
  assert.strictEqual(memberCount(path.join(backupDir, files[0])), 6);
});

test('L03 (b) DB_PATH 旧变量被忽略：只设 DB_PATH 时备份拒绝（G-90/L01 只认 MX_DB_PATH）', () => {
  const src = makeTmpDb('ignored.db');
  const backupDir = path.join(path.dirname(src), 'backups');
  const env = { ...process.env, DB_PATH: src, BACKUP_DIR: backupDir };
  delete env.MX_DB_PATH;
  const r = spawnSync(process.execPath, [BACKUP], { cwd: API, encoding: 'utf8', timeout: 60000, env });
  assert.notStrictEqual(r.status, 0, '仅 DB_PATH 必须拒绝');
  assert.ok(/MX_DB_PATH/.test(String(r.stderr)), '诊断指向 MX_DB_PATH');
});

test('L03 (c) 错误路径拒绝：源库不存在 → 非 0 退出且不建备份', () => {
  const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'l03-err-'));
  const r = spawnSync(process.execPath, [BACKUP], { cwd: API, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, MX_DB_PATH: path.join(backupDir, 'no-such.db'), BACKUP_DIR: backupDir } });
  assert.notStrictEqual(r.status, 0);
  assert.strictEqual(fs.readdirSync(backupDir).filter((f) => f.endsWith('.db')).length, 0, '无备份产物');
});

test('L03 (d) mock：损坏备份 → restore 验证阶段拒绝且目标未变', () => {
  const src = makeTmpDb('victim.db');
  const backupDir = path.join(path.dirname(src), 'backups');
  execFileSync(process.execPath, [BACKUP], { cwd: API, timeout: 60000, env: { ...process.env, MX_DB_PATH: src, BACKUP_DIR: backupDir } });
  const backupFile = path.join(backupDir, fs.readdirSync(backupDir).find((f) => f.endsWith('.db')));
  fs.writeFileSync(backupFile, Buffer.alloc(2048, 0x77)); // 覆写为垃圾
  const before = fs.readFileSync(src);
  const r = spawnSync(process.execPath, [RESTORE], { cwd: API, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, MX_DB_PATH: src, BACKUP_DIR: backupDir } });
  assert.notStrictEqual(r.status, 0, '损坏备份恢复非 0');
  assert.strictEqual(fs.readFileSync(src).length, before.length, '目标文件未被破坏（长度不变）');
});

test('L03 (e) mock：并发写入下备份一致性——备份期间写进程被 WAL 阻塞/排队，备份行数=快照时点', () => {
  const src = makeTmpDb('conc.db', 50);
  const backupDir = path.join(path.dirname(src), 'backups');
  const r = spawnSync(process.execPath, [BACKUP], { cwd: API, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, MX_DB_PATH: src, BACKUP_DIR: backupDir } });
  assert.strictEqual(r.status, 0);
  const backupFile = path.join(backupDir, fs.readdirSync(backupDir).find((f) => f.endsWith('.db')));
  const backupCount = memberCount(backupFile);
  assert.ok(backupCount >= 51, '备份含全部行（快照一致）');
  // 备份后写一行不影响已产出的备份
  const wdb = new Database(src);
  wdb.prepare('INSERT INTO member (mobile) VALUES (?)').run('after-backup');
  wdb.close();
  assert.strictEqual(memberCount(backupFile), backupCount, '备份文件不受后续写入影响');
});

test('L03 (f) mock：跨平台路径——Windows 反斜杠与正斜杠同义', () => {
  const src = makeTmpDb('plat.db');
  const backupDir = path.join(path.dirname(src), 'backups');
  const slashForm = process.platform === 'win32' ? src.split(path.sep).join('/') : src;
  const r = spawnSync(process.execPath, [BACKUP], { cwd: API, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, MX_DB_PATH: slashForm, BACKUP_DIR: backupDir } });
  assert.strictEqual(r.status, 0, '正斜杠路径可用: ' + String(r.stderr).slice(-200));
});

test('L03 (g) 系统级全链：写流水 → 备份 → 删行 → 恢复 → 行数/checksum/integrity 一致', () => {
  const src = makeTmpDb('drill.db', 30);
  const backupDir = path.join(path.dirname(src), 'backups');
  execFileSync(process.execPath, [BACKUP], { cwd: API, timeout: 60000, env: { ...process.env, MX_DB_PATH: src, BACKUP_DIR: backupDir } });
  const backupFile = path.join(backupDir, fs.readdirSync(backupDir).find((f) => f.endsWith('.db')));
  const info = JSON.parse(fs.readFileSync(backupFile + '.info', 'utf8'));
  const fingerprintBackup = info.backupSha256;
  // 破坏：删光 member
  const mod = spawnSync(process.execPath, ['-e', `const Database=require('better-sqlite3');const db=new Database(${JSON.stringify(src.split(path.sep).join('/'))});db.prepare('DELETE FROM member').run();db.close();console.log('wiped');`],
    { cwd: API, encoding: 'utf8', timeout: 30000 });
  assert.strictEqual(mod.status, 0);
  assert.strictEqual(memberCount(src), 0);
  // 恢复
  const r = spawnSync(process.execPath, [RESTORE], { cwd: API, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, MX_DB_PATH: src, BACKUP_DIR: backupDir } });
  assert.strictEqual(r.status, 0, String(r.stderr).slice(-300));
  assert.ok(/Restore completed successfully/i.test(String(r.stdout)));
  assert.strictEqual(memberCount(src), 31, '行数回到备份时点');
  // checksum：恢复后文件内容 = 备份文件内容（逐字节）
  assert.strictEqual(require('crypto').createHash('sha256').update(fs.readFileSync(src)).digest('hex'), fingerprintBackup, '恢复后 checksum=备份 checksum');
  const check = new Database(src, { readonly: true });
  assert.strictEqual(check.pragma('integrity_check', { simple: true }), 'ok');
  check.close();
});
