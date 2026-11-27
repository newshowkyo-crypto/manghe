// N56：备份与恢复脚本测试——临时库真实执行备份/恢复子进程；rollback.js 退役静态断言。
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

function makeTmpDb(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'n56-'));
  const dbPath = path.join(dir, name);
  const db = new Database(dbPath);
  db.exec('CREATE TABLE member (id INTEGER PRIMARY KEY, mobile TEXT, status INTEGER DEFAULT 1)');
  db.exec('CREATE TABLE track_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)');
  db.exec("CREATE TABLE blind_box (id INTEGER PRIMARY KEY, status INTEGER)");
  db.exec("CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER)");
  db.exec("CREATE TABLE cashout (id INTEGER PRIMARY KEY)");
  db.exec("CREATE TABLE mxpay_order (id INTEGER PRIMARY KEY)");
  db.exec("CREATE TABLE country_price (id INTEGER PRIMARY KEY)");
  const ins = db.prepare('INSERT INTO member (mobile) VALUES (?)');
  for (let i = 0; i < 5; i++) ins.run('1880000' + i);
  db.prepare("INSERT INTO track_settings (key, value) VALUES ('n56_drill_marker', ?)").run('marker-' + Date.now());
  db.close();
  return dbPath;
}

function fingerprints(dbPath) {
  const db = new Database(dbPath, { readonly: true });
  const q = (t) => db.prepare(`SELECT count(*) c FROM ${t}`).get().c;
  const out = {
    member: q('member'), blind_box: q('blind_box'), blind_box_goods: q('blind_box_goods'),
    cashout: q('cashout'), mxpay_order: q('mxpay_order'), country_price: q('country_price'),
    marker: (db.prepare("SELECT value FROM track_settings WHERE key = 'n56_drill_marker'").get() || {}).value || null,
  };
  db.close();
  return out;
}

test('N56 (a) 备份：.info source=源库绝对路径、备份文件含标记行、各表行数相同', () => {
  const src = makeTmpDb('src.db');
  const backupDir = path.join(path.dirname(src), 'backups');
  const r = spawnSync(process.execPath, [BACKUP], { cwd: API, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, MX_DB_PATH: src, BACKUP_DIR: backupDir, PATH: process.env.PATH } });
  assert.strictEqual(r.status, 0, '备份退出码 0: ' + String(r.stderr).slice(-300));
  const files = fs.readdirSync(backupDir).filter((f) => f.endsWith('.db'));
  assert.ok(files.length === 1, '一个备份文件');
  const backupPath = path.join(backupDir, files[0]);
  const info = JSON.parse(fs.readFileSync(backupPath + '.info', 'utf8'));
  assert.strictEqual(path.resolve(info.source).toLowerCase(), path.resolve(src).toLowerCase(), '.info source=源库绝对路径');
  const fpSrc = fingerprints(src);
  const fpBak = fingerprints(backupPath);
  assert.strictEqual(fpBak.marker, fpSrc.marker, '标记行在备份里');
  for (const k of ['member', 'blind_box', 'cashout', 'mxpay_order', 'country_price']) assert.strictEqual(fpBak[k], fpSrc[k], k + ' 行数相同');
  console.log('  (a) source 一致、标记与指纹一致');
});

test('N56 (b)(c) 损坏后恢复：指纹回到备份时、integrity ok、stdout 含备份与目标路径、旧文件 .rollback- 留目录', () => {
  const src = makeTmpDb('victim.db');
  const backupDir = path.join(path.dirname(src), 'backups');
  execFileSync(process.execPath, [BACKUP], { cwd: API, timeout: 60000, env: { ...process.env, MX_DB_PATH: src, BACKUP_DIR: backupDir, PATH: process.env.PATH } });
  const backupFile = path.join(backupDir, fs.readdirSync(backupDir).find((f) => f.endsWith('.db')));
  const before = fingerprints(backupFile); // 指纹基准取备份文件（restore 后目标应回到备份时点）
  // 改坏：删行 + 覆写文件头——全部经子进程执行（node:test 运行器下本进程 better-sqlite3 连接
  // 的句柄释放时机不可控，Windows 上会令 restore 子进程 rename EBUSY；生产场景 restore 前会停服务）
  const mod = path.join(API, 'node_modules', 'better-sqlite3').split(path.sep).join('/');
  const srcF = src.split(path.sep).join('/');
  const script = `const Database=require(${JSON.stringify(mod)});const db=new Database(${JSON.stringify(srcF)});db.prepare('DELETE FROM member WHERE id = 1').run();db.close();const fs=require('fs');const fd=fs.openSync(${JSON.stringify(srcF)},'r+');fs.writeSync(fd,Buffer.alloc(512,0x9a),0,512,0);fs.closeSync(fd);console.log('corrupted');`;
  const mangle = spawnSync(process.execPath, ['-e', script], { cwd: API, encoding: 'utf8', timeout: 30000, env: { ...process.env, PATH: process.env.PATH } });
  assert.strictEqual(mangle.status, 0, '改坏子进程退出 0: ' + String(mangle.stderr).slice(-200));
  // 恢复
  const r = spawnSync(process.execPath, [RESTORE], { cwd: API, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, MX_DB_PATH: src, BACKUP_DIR: backupDir, PATH: process.env.PATH } });
  const out = String(r.stdout || '') + String(r.stderr || '');
  assert.strictEqual(r.status, 0, '恢复退出码 0: ' + out.slice(-400));
  assert.ok(out.includes(backupFile), 'stdout 含备份文件路径');
  assert.ok(out.toLowerCase().includes(path.dirname(src).split(path.sep).pop()) || out.includes('Restore'), 'stdout 含目标/Restore 字样');
  assert.ok(/Restore completed successfully/i.test(out), 'Restore completed successfully');
  const after = fingerprints(src);
  assert.deepStrictEqual(after, before, '指纹回到备份时');
  const check = new Database(src, { readonly: true });
  assert.strictEqual(check.pragma('integrity_check', { simple: true }), 'ok');
  check.close();
  // 被替换下来的损坏文件以 .rollback- 留在临时目录
  const sidecars = fs.readdirSync(path.dirname(src)).filter((f) => f.includes('.rollback-'));
  assert.ok(sidecars.length >= 1, '.rollback- 留档文件存在: ' + sidecars.join(','));
  console.log('  (b)(c) 恢复指纹一致、integrity ok、.rollback- 留档');
});

test('N56 (d) BACKUP_DIR 无备份时恢复非 0 退出且目标文件未变', () => {
  const src = makeTmpDb('nochange.db');
  const emptyDir = path.join(path.dirname(src), 'empty-backups');
  fs.mkdirSync(emptyDir);
  const before = fs.readFileSync(src);
  const r = spawnSync(process.execPath, [RESTORE], { cwd: API, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, MX_DB_PATH: src, BACKUP_DIR: emptyDir, PATH: process.env.PATH } });
  assert.notStrictEqual(r.status, 0, '无备份 → 非 0');
  assert.ok(Buffer.compare(fs.readFileSync(src), before) === 0, '目标文件未变');
  console.log('  (d) 无备份拒跑且目标未变');
});

test('N56 (e) 静态：scripts/ 下不存在 rollback.js', () => {
  assert.ok(!fs.existsSync(path.join(API, 'scripts', 'rollback.js')), 'rollback.js 已退役删除');
  const a = fs.readFileSync(path.join(API, 'scripts', 'verify-r7-engineering.cjs'), 'utf8');
  const b = fs.readFileSync(path.join(API, 'scripts', 'verify-r7-write-script-protection.cjs'), 'utf8');
  assert.ok(!/rollback\.js/.test(a) && !/rollback\.js/.test(b), '两个 verify 清单无 rollback.js');
  console.log('  (e) rollback.js 退役 + 清单干净');
});
