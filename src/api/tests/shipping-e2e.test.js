/**
 * LOOP-M M29：物流沙箱 E2E 收口（G-137）——不能伪造 PASS。
 *   - fake 全链（零外发）9 步由 scripts/sandbox-shipping.js 亲跑（本测试 CLI 级断言）
 *   - live-sandbox 无凭证 → blocked-external（FAIL 步骤 + exit 非 0——不伪造 PASS）
 *   - 失败矩阵/回放由 fake server 编排（422/track 西语状态/幂等键）
 */
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm29-sandbox-e2e-16chars-x;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm29-dummy.db');

test('M29 (a) fake 全链 9 步 PASS（报价→rate→未选中阻断→建单→幂等键→request id→422→track 西语×2）', () => {
  const env = { ...process.env, MX_DB_PATH: path.join(os.tmpdir(), 'm29-sbx.db') };
  const out = execFileSync(process.execPath, ['scripts/sandbox-shipping.js', '--provider', 'skydropx'], { cwd: API, encoding: 'utf8', env });
  assert.match(out, /9 pass \/ 0 fail/, 'fake 全链全 PASS：' + out.split('\n').filter((l) => /FAIL/.test(l)).join(';'));
  for (const step of ['quotation', 'rate-miss', 'idempotency-key', '422-rejected', 'track-westatus', 'track-delivered']) {
    assert.match(out, new RegExp(`PASS  ${step}`), '步 ' + step);
  }
});

test('M29 (b) live-sandbox 无凭证：blocked-external 如实 FAIL（不伪造 PASS）', () => {
  const env = { ...process.env, SKYDROPX_CLIENT_ID: '', SKYDROPX_CLIENT_SECRET: '', MX_DB_PATH: path.join(os.tmpdir(), 'm29-sbx.db') };
  let code = 0, out = '';
  try { out = execFileSync(process.execPath, ['scripts/sandbox-shipping.js', '--provider', 'skydropx', '--live-sandbox'], { cwd: API, encoding: 'utf8', env, stdio: 'pipe' }); } catch (e) { code = e.status; out = String(e.stdout || ''); }
  assert.match(out, /blocked-external/, 'blocked-external 明示');
  assert.match(out, /0 pass \/ 1 fail/, '如实 0/1（不伪造 PASS）');
  assert.notStrictEqual(code, 0, 'exit 非 0');
});
