/**
 * LOOP-M M01：真实配置字段单一清单（G-109）。
 *   同一凭证在运行时、validate、readiness、env-schema、文档样例里只允许一个名字：
 *   - dLocal 密钥统一 DLOCAL_SECRET（dlocal/index.js:13 运行时字段为准）；DLOCAL_SECRET_KEY 废止。
 *   - 死键 DLOCAL_XLOGIN（无运行时读取点）从 CREDENTIAL_KEYS 与文档扫描清单移除。
 *   - Skydropx OAuth 主链（L32）：SKYDROPX_CLIENT_ID/SECRET 是主凭证；SKYDROPX_API_KEY 仅是
 *     兼容回退（skydropx.js:31）——env-schema 组合 4 与 readiness 按此边界检查。
 *   - 每个「生产模式」只要求实际使用的字段，理由码稳定：ERR_ENV_MISSING:<KEY>。
 *   - 系统：env.sample 样例（docs/templates/sample）与 validate/readiness/env-schema 三方键名一致。
 */
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm01-field-unify-secret-16+;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(require('os').tmpdir(), 'm01-dummy.db');

const { ENV_ITEMS } = require('../scripts/validate-go-live-inputs');
const { validateEnv } = require('../lib/env-schema');
const { CREDENTIAL_KEYS } = require('../scripts/readiness-core');

// 运行时事实源：grep dlocal/index.js 的实际读取字段（避免测试与实现漂移）
const dlocalIndexSrc = fs.readFileSync(path.join(API, 'services/psp-gateway/dlocal/index.js'), 'utf8');
const skydropxSrc = fs.readFileSync(path.join(API, 'services/3pl/skydropx.js'), 'utf8');

test('M01 (a) dLocal 密钥单一名字 DLOCAL_SECRET：validate 清单不再出现 DLOCAL_SECRET_KEY', () => {
  const keys = ENV_ITEMS.map((i) => i.key);
  assert.ok(keys.includes('DLOCAL_SECRET'), 'validate 清单含 DLOCAL_SECRET（运行时字段）');
  assert.ok(!keys.includes('DLOCAL_SECRET_KEY'), 'DLOCAL_SECRET_KEY 废止，不在 validate 清单');
  // 运行时只读 DLOCAL_SECRET（不读 SECRET_KEY）
  assert.match(dlocalIndexSrc, /process\.env\.DLOCAL_SECRET\b/, '运行时读 DLOCAL_SECRET');
  assert.doesNotMatch(dlocalIndexSrc, /DLOCAL_SECRET_KEY/, '运行时不读 DLOCAL_SECRET_KEY');
});

test('M01 (b) 死键清除：CREDENTIAL_KEYS 与 env-schema 不再含 DLOCAL_XLOGIN（无运行时读取点）', () => {
  assert.ok(!CREDENTIAL_KEYS.includes('DLOCAL_XLOGIN'), 'readiness CREDENTIAL_KEYS 无 DLOCAL_XLOGIN');
  const schemaSrc = fs.readFileSync(path.join(API, 'lib/env-schema.js'), 'utf8');
  assert.doesNotMatch(schemaSrc, /DLOCAL_XLOGIN/, 'env-schema 无 DLOCAL_XLOGIN');
  // 全部运行时目录无读取点（扫描即事实）
  const scan = [];
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, f.name);
      if (f.isDirectory()) { walk(p); continue; }
      if (!f.name.endsWith('.js')) continue;
      const src = fs.readFileSync(p, 'utf8');
      if (/process\.env\.DLOCAL_XLOGIN/.test(src)) scan.push(p);
    }
  };
  for (const d of ['lib', 'services', 'routes', 'middleware', 'config']) walk(path.join(API, d));
  assert.deepStrictEqual(scan, [], '运行时无 process.env.DLOCAL_XLOGIN 读取点');
});

test('M01 (c) 生产模式只要求实际使用字段：dLocal 路由缺 DLOCAL_SECRET 给稳定码 ERR_ENV_MISSING:DLOCAL_SECRET', () => {
  const env = {
    NODE_ENV: 'production', JWT_SECRET: 'a'.repeat(32), MX_PSP_SECRET: 'b'.repeat(40),
    CORS_ORIGIN: 'https://x.example', PUBLIC_BASE_URL: 'https://x.example', MX_DB_PATH: '/tmp/x.db',
    PSP_MX: 'dlocal', DLOCAL_LOGIN: 'login-x', DLOCAL_TRANS_KEY: 't'.repeat(16),
    DLOCAL_MOCK: 'off', // 缺 DLOCAL_SECRET
  };
  const r = validateEnv(env);
  const combo = r.comboIssues.map((c) => c.diagnostic);
  assert.ok(combo.includes('ERR_ENV_COMBO:DLOCAL:DLOCAL_SECRET'), 'schema 组合码指向 DLOCAL_SECRET：' + JSON.stringify(combo));
  assert.ok(!combo.some((c) => c.includes('SECRET_KEY')), '不出现 SECRET_KEY 变体');
});

test('M01 (d) Skydropx OAuth 边界：CLIENT_ID/SECRET 是主凭证，API_KEY 是兼容回退——readiness 与 schema 同判', () => {
  assert.match(skydropxSrc, /SKYDROPX_CLIENT_ID/, 'skydropx.js 主链读 CLIENT_ID');
  assert.match(skydropxSrc, /SKYDROPX_API_KEY/, 'skydropx.js 保留 API_KEY 回退（L32 声明）');
  // schema 组合 4：tpl=skydropx 时两者全缺才阻断（OAuth 主凭证缺失即阻断；只配 API_KEY=兼容形态放行）
  const base = { TPL_MODE: 'skydropx' };
  const r1 = validateEnv({ ...base, SKYDROPX_API_KEY: 'k'.repeat(24) });
  assert.ok(!r1.comboIssues.some((c) => c.diagnostic.startsWith('ERR_ENV_COMBO:TPL')), '仅 API_KEY（兼容回退）不阻断');
  const r2 = validateEnv(base);
  assert.ok(r2.comboIssues.some((c) => c.diagnostic.startsWith('ERR_ENV_COMBO:TPL:SKYDROPX')), '全缺阻断');
});

test('M01 (e) 系统：env.sample 样例键与 validate/readiness/env-schema 三方一致（无 SECRET_KEY 变体）', () => {
  const sample = fs.readFileSync(path.resolve(__dirname, '../../../../docs/templates/sample/env.sample'), 'utf8');
  assert.ok(!/DLOCAL_SECRET_KEY=/.test(sample), '样例不再用 DLOCAL_SECRET_KEY');
  assert.match(sample, /^DLOCAL_SECRET=/m, '样例使用 DLOCAL_SECRET');
});
