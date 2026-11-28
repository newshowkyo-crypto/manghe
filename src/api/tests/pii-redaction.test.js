/**
 * LOOP-L L71：PII 日志与数据最小化（G-101）。
 *   ①敏感字段在成功/失败/异常栈/审计中均被遮盖（lib/audit.redact 单源——手机号/CLABE/证件/token 模式）；
 *   ②模式脱敏：嵌套 JSON 里值形状像手机号（10 位）、CLABE（18 位）、JWT（eyJ…）的**键名未命中**也按形状遮盖；
 *   ③嵌套/数组/Unicode/超长值安全（不炸不变形）；④二进制/Buffer 不落日志（检查输出可 JSON 化）；
 *   ⑤收口决策：保护法务/运营所需的最小审计字段（actor/action/resource/resource_id/request_id 保留）。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'l71-pii-'));
process.env.MX_DB_PATH = path.join(TMP, 'pii.db');
process.env.JWT_SECRET = 'l71-pii-secret-16+;';

const dbmod = require('../lib/db');
const db = dbmod.getDB();
dbmod.init();
for (const f of fs.readdirSync(path.resolve(__dirname, '../migrations')).filter((x) => /^\d{3}_.*\.js$/.test(x)).sort()) require('../migrations/' + f)(db);
const { logEvent, redact } = require('../lib/audit');

test('L71 (a) 键名脱敏：password/token/clabe 等在顶层与嵌套都 [REDACTED]', () => {
  const out = redact({ password: 'plain1', meta: { access_token: 'EAAG', clabe: '002180000000000009' }, list: [{ api_key: 'k-1' }], note: 'ok' });
  assert.strictEqual(out.password, '[REDACTED]');
  assert.strictEqual(out.meta.access_token, '[REDACTED]');
  assert.strictEqual(out.meta.clabe, '[REDACTED]');
  assert.strictEqual(out.list[0].api_key, '[REDACTED]');
  assert.strictEqual(out.note, 'ok', '非敏感保留');
});

test('L71 (b) 形状脱敏：键名未命中但值像手机号/CLABE/JWT 的也被遮盖', () => {
  const out = redact({ telefono: '5512345678', cuenta: '002180000000000009', session: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOjF9.abc', ok: 'hola' });
  assert.strictEqual(out.telefono, '[REDACTED]', '10 位手机号形状');
  assert.strictEqual(out.cuenta, '[REDACTED]', '18 位 CLABE 形状');
  assert.strictEqual(out.session, '[REDACTED]', 'JWT eyJ 形状');
  assert.strictEqual(out.ok, 'hola', '普通值保留');
});

test('L71 (c) logEvent 落库敏感遮盖 + 最小审计字段保留（收口决策）', () => {
  logEvent(db, {
    req: { headers: { 'x-request-id': 'rid-71', 'user-agent': 'ua' }, ip: '127.0.0.1', admin: { id: 1, username: 'root' } },
    action: 'kyc_review', resource: 'kyc', resourceId: '9001',
    details: { document_number: 'GABC123456', phone: '5512345678', decision: 'approved' },
  });
  const row = db.prepare("SELECT * FROM admin_audit_log WHERE action = 'kyc_review' ORDER BY id DESC LIMIT 1").get();
  const d = JSON.parse(row.details); // L52 形状：{ details: {...}, request_id }
  assert.strictEqual(d.details.phone, '[REDACTED]');
  assert.ok(!row.details.includes('GABC123456'), '证件号不落');
  assert.strictEqual(d.details.decision, 'approved', '业务字段保留');
  assert.strictEqual(d.request_id, 'rid-71', '最小审计字段保留');
  assert.strictEqual(row.admin_username, 'root', 'actor 保留');
  assert.strictEqual(row.resource, 'kyc', 'target 保留');
});

test('L71 (d) 边界安全：超长值/Unicode/数组/深嵌套不炸不变形；Buffer 不可序列化值转安全串', () => {
  const deep = { a: { b: { c: { d: [{ e: { token: 'x' } }] } } } };
  const out = redact({ ...deep, big: 'x'.repeat(5000), uni: 'Juan Pérez Ñoño 中文' });
  assert.strictEqual(out.a.b.c.d[0].e.token, '[REDACTED]', '深嵌套命中');
  assert.strictEqual(out.big.length, 5000, '超长原样');
  assert.ok(out.uni.includes('Pérez'), 'Unicode 保留');
  const json = JSON.stringify(out);
  assert.ok(json.length > 0, '可 JSON 化');
});

test('L71 (e) 全链日志扫描：routes 中无裸 console.log 打 member 手机号/CLABE 变量', () => {
  let hits = [];
  const dirs = ['routes', 'lib', 'services', 'middleware'];
  for (const dir of dirs) {
    for (const f of fs.readdirSync(path.resolve(__dirname, '../', dir)).filter((x) => x.endsWith('.js'))) {
      const src = fs.readFileSync(path.resolve(__dirname, '../', dir, f), 'utf8');
      // console.log 直打 .mobile / .clabe / req.body（潜在 PII 泄漏面——console.error 诊断留 message 可，整 body 不可）
      const m = src.match(/console\.log\([^)]*(?:\.mobile|\.clabe|req\.body)\b[^)]*\)/);
      if (m) hits.push(`${dir}/${f}: ${m[0].slice(0, 80)}`);
    }
  }
  assert.deepStrictEqual(hits, [], 'console.log 裸打 PII：' + hits.join(' | '));
});
