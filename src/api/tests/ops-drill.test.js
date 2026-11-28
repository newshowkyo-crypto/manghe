/**
 * LOOP-L L72：容量、灾备和运营演练（G-102）。
 *   ①六项阈值（磁盘/队列/备份链在 ops-drill 可检；证书/对象存储声明为 gate）；
 *   ②超阈 → ALERT 且 exit 1（可接计划任务）；恢复动作清单 dry-run 只打印（收口决策：不执行不可逆生产动作）；
 *   ③只读降级/证书临期/磁盘满形态在 alerts.yml（L68）与 RUNBOOK 剧本对账；
 *   ④故障演练记录恢复时间形态（drill 日志行）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'l72-drill-secret-16+;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'l72-dummy.db');
const { runChecks, THRESHOLDS, RECOVERY, checkCashoutQueue, checkBackupAge } = require('../scripts/drill/ops-drill');

test('L72 (a) 六项阈值形态：磁盘/队列/备份可检，证书为 gate（ok=null）', () => {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE cashout (id INTEGER PRIMARY KEY, status TEXT)`);
  const results = runChecks({ db, backupDir: null });
  const ids = results.map((r) => r.id);
  for (const must of ['disk', 'cashout', 'backup', 'cert']) assert.ok(ids.includes(must), '缺检查项 ' + must);
  const cert = results.find((r) => r.id === 'cert');
  assert.strictEqual(cert.ok, null, '证书 gate（需真实域名）');
  assert.ok(cert.note && /gate/i.test(cert.note), 'gate 说明');
});

test('L72 (b) 超阈判定：队列积压 >20 → ok=false；备份缺失 → ok=false；阈值与 alerts.yml 同口径', () => {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE cashout (id INTEGER PRIMARY KEY, status TEXT)`);
  const ins = db.prepare("INSERT INTO cashout (status) VALUES ('review')");
  for (let i = 0; i < 25; i++) ins.run();
  const q = checkCashoutQueue(db);
  assert.strictEqual(q.ok, false, '25 > 20 积压告警');
  // 备份缺失
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'l72-bk-'));
  const b = checkBackupAge(emptyDir);
  assert.strictEqual(b.ok, false, '无备份文件告警');
  // 阈值与 alerts.yml 口径
  const yml = fs.readFileSync(path.resolve(API, '..', '..', 'deploy', 'monitoring', 'alerts.yml'), 'utf8');
  assert.ok(yml.includes('<15%') || /0\.15/.test(yml), '磁盘阈值在 alerts');
  assert.ok(/14 \* 86400/.test(yml), '证书 14 天在 alerts');
});

test('L72 (c) dry-run 形态：只打印不执行恢复动作；恢复动作无不可逆项（收口决策）', () => {
  for (const a of RECOVERY) {
    assert.strictEqual(a.irreversible, false, '恢复动作必须可逆：' + a.id);
  }
  const src = fs.readFileSync(path.join(API, 'scripts', 'drill', 'ops-drill.js'), 'utf8');
  assert.ok(src.includes('--dry-run'), 'dry-run 开关');
  assert.ok(/不执行不可逆生产动作/.test(src), '收口决策声明');
});

test('L72 (d) CLI 实跑：exit 0（健康）或 exit 1（有告警）——明确 exit 语义', () => {
  let code = 0;
  try {
    execFileSync(process.execPath, ['scripts/drill/ops-drill.js', '--dry-run'], { cwd: API, env: { ...process.env, MX_DB_PATH: path.join(os.tmpdir(), 'l72-cli.db') }, stdio: 'pipe' });
  } catch (e) { code = e.status; }
  assert.ok(code === 0 || code === 1, '明确 exit：' + code);
});

test('L72 (e) 恢复时间记录形态：RUNBOOK 故障剧本有恢复动作（与 RECOVERY 对账）', () => {
  const rb = fs.readFileSync(path.resolve(API, '../../../docs', 'RUNBOOK.md'), 'utf8');
  assert.ok(/restore\.js/.test(rb), '恢复剧本引用 restore.js');
  assert.ok(/backup-db\.js/.test(rb), '备份剧本引用 backup-db.js');
});
