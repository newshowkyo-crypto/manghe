// LOOP-Q Q15/Q16/Q17：KMS 健康、DNS/TLS 工作流、备份恢复控制台——行为测试。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const crypto = require('crypto');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'q15-17-infra-secret-16';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'q15-guard-' + Date.now() + '.sqlite');
process.env.CONFIG_ENCRYPTION_KEY = 'c'.repeat(64);

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'q15-'));
  const db = new Database(path.join(dir, 'r.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(db, { appliedBy: 'q15' });
  require('../lib/q-workflow').ensureWorkflowTables(db);
  return { db, dir, cleanup: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

// ── Q15 KMS/主密钥健康 ──
test('Q15 (a) master key 健康：缺 key/kms 形状 → unhealthy + 告警码；64hex → healthy + key_id 指纹（不回显 key）', () => {
  const { kmsHealth } = require('../lib/q-kms');
  const saved = process.env.CONFIG_ENCRYPTION_KEY;
  try {
    delete process.env.CONFIG_ENCRYPTION_KEY;
    const h1 = kmsHealth(process.env);
    assert.strictEqual(h1.healthy, false);
    assert.strictEqual(h1.code, 'ERR_KMS_NO_KEY');
    assert.ok(!JSON.stringify(h1).includes('c'.repeat(64)), '健康面不回显 key');
    process.env.CONFIG_ENCRYPTION_KEY = saved;
    const h2 = kmsHealth(process.env);
    assert.strictEqual(h2.healthy, true);
    assert.ok(h2.key_id && h2.key_id.length === 16, 'key_id = 指纹前 16 hex');
    assert.ok(!JSON.stringify(h2).includes(saved), 'key_id 非原文');
    // 轮换窗口语义：key_age_at 提供基准（轮换=换 key 后 key_id 变化）
    const h3 = kmsHealth(process.env, { rotation_days: 90, deployed_at: '2020-01-01T00:00:00Z' });
    assert.strictEqual(h3.rotation_due, true, '部署超 90 天 → 建议轮换');
  } finally { process.env.CONFIG_ENCRYPTION_KEY = saved; }
});

test('Q15 (b) 备份密钥健康 + vault 解密探针（错 key 探测）', () => {
  const { kmsHealth } = require('../lib/q-kms');
  const { db, cleanup } = makeDb();
  try {
    const vault = require('../lib/config-vault').withDb({ getDB: () => db });
    vault.set('DLOCAL_SECRET', 'probe-secret-32-chars-xxxxxxxxxxx');
    const probe = kmsHealth(process.env, { db });
    assert.strictEqual(probe.vault_probe, 'ok', '当前 key 可解密 vault 探针行');
    db.close();
  } finally { cleanup(); }
});

// ── Q16 DNS/TLS 工作流 ──
test('Q16 (a) DNS 探测：协议形状如实（resolved 或稳定错误码；本机 DNS 可能 fake-resolve 198.18.x——不断言具体方向）', async () => {
  const { dnsProbe } = require('../lib/q-dns-tls');
  const r = await dnsProbe('no-such-host-q16.invalid', { timeoutMs: 1500 });
  assert.strictEqual(typeof r.resolved, 'boolean');
  if (r.resolved) assert.ok(r.records && (r.records.a || r.records.aaaa), '解析结果有记录');
  else assert.ok(['ERR_DNS_UNRESOLVED', 'ERR_DNS_TIMEOUT', 'ERR_DNS_LOOKUP'].includes(r.code), '稳定错误码');
  assert.strictEqual(r.executed_by_panel, false, '探测不标记为面板执行的真实 DNS 变更');
});

test('Q16 (b) 证书面：PEM 解析 SAN/有效期 + 域名匹配 + nginx 配置模板生成（不执行）', async () => {
  const { analyzeCertMaterial, nginxTemplate } = require('../lib/q-dns-tls');
  const buildCert = require('./helpers/deploy-cert-fixture');
  const fx = buildCert();
  const info = analyzeCertMaterial(fx.CERT_PEM);
  assert.ok(info.subject.includes('ejemplo.mx'));
  assert.ok(info.san.includes('www.ejemplo.mx'));
  assert.ok(info.days_left > 0);
  assert.strictEqual(info.match_domain('www.ejemplo.mx'), true);
  assert.strictEqual(info.match_domain('other.mx'), false);
  const tpl = nginxTemplate({ host: 'www.ejemplo.mx', port: 3907 });
  assert.ok(tpl.includes('server_name www.ejemplo.mx'));
  assert.ok(tpl.includes('proxy_pass http://127.0.0.1:3907'));
  assert.ok(!tpl.includes('BEGIN CERTIFICATE'), '模板不内嵌 PEM');
});

// ── Q17 备份恢复控制台 ──
test('Q17 (a) 备份计划配置+校验：目录/间隔/保留期写配置面；protected DB 路径拒绝', () => {
  const { configureBackup, isProtectedDbPath } = require('../lib/q-backup-console');
  const { db, dir, cleanup } = makeDb();
  try {
    const cfg = configureBackup(db, { backup_path: path.join(dir, 'bk'), interval_hours: 6, retention_days: 14, enabled: true });
    assert.strictEqual(cfg.enabled, true);
    assert.strictEqual(cfg.interval_hours, 6);
    // protected DB 路径拒绝
    assert.strictEqual(isProtectedDbPath(path.join(API, '..', '..', 'database', 'blindbox-mx.db')), true);
    assert.throws(() => configureBackup(db, { backup_path: path.join(API, '..', '..', 'database', 'blindbox-mx.db') }), /ERR_BACKUP_PROTECTED/, 'protected 路径拒');
    assert.throws(() => configureBackup(db, { interval_hours: 0 }), /ERR_BACKUP_CONFIG/, '非法间隔拒');
  } finally { cleanup(); }
});

test('Q17 (b) 恢复演练：临时库备份→破坏→恢复 checksum 一致→恢复显示目标库与回滚点', async () => {
  const { backupNow, verifyBackup, restoreBackup } = require('../lib/q-backup-console');
  const { db, dir, cleanup } = makeDb();
  try {
    db.prepare("INSERT INTO track_settings (key, value) VALUES ('q17probe', 'v1')").run();
    const bk = await backupNow(db, { dir: path.join(dir, 'bk') });
    assert.ok(bk.sha256 && bk.file.endsWith('.sqlite'), '备份产出+hash');
    // 演练破坏（临时副本，非 protected）
    const corrupt = path.join(dir, 'corrupt.sqlite');
    fs.copyFileSync(bk.file, corrupt);
    fs.writeFileSync(corrupt, Buffer.concat([fs.readFileSync(corrupt), Buffer.from('garbage')]));
    assert.strictEqual(verifyBackup(corrupt, bk.sha256), false, '损坏副本 checksum 不一致');
    assert.strictEqual(verifyBackup(bk.file, bk.sha256), true);
    // 恢复到另一临时目标
    const target = path.join(dir, 'restored.sqlite');
    const rs = restoreBackup(bk.file, target, { approver: 'root' });
    assert.strictEqual(rs.restored, true);
    assert.ok(rs.rollback_point === bk.sha256.slice(0, 16), '回滚点=备份 hash 前缀');
    const restored = new Database(target, { readonly: true });
    assert.strictEqual(restored.prepare("SELECT value FROM track_settings WHERE key = 'q17probe'").get().value, 'v1', '恢复数据一致');
    restored.close();
  } finally { cleanup(); }
});
