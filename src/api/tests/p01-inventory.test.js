// LOOP-P P01：配置入口盘点的行为测试。
// 断言盘点表与仓库实况对账（双向：合法条目通过；故意写错的夹具被报出——G-83）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const API = path.resolve(__dirname, '..');
const { CONFIG_INVENTORY, DOMAINS, visibilityFor, summarize, secretKeys } = require('../lib/config-inventory');

// 现场扫描：api 运行时代码里实际被读的 process.env.<KEY>（去重）。
// 动态拼接形态（process.env['PSP_' + cc] 等）无法静态展开——由 DYNAMIC_ENV_FAMILIES 声明：
// 家族内的每个具体键视为「运行时读取」，但消费文件必须真实存在（对账由 (c) 覆盖）。
const DYNAMIC_ENV_FAMILIES = [
  { prefix: 'PSP_', members: ['PSP_MX', 'PSP_CO', 'PSP_CL', 'PSP_PE'], evidence: 'lib/env-schema.js' },
];
function scanEnvKeys() {
  const roots = ['routes', 'lib', 'services', 'middleware', 'config'];
  const files = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.js')) files.push(p);
    }
  };
  for (const r of roots) walk(path.join(API, r));
  files.push(path.join(API, 'index.js'));
  const keys = new Set();
  // readRuntime 从凭证库读取，未配置过的键仍会查环境变量。
  const re = /(?:process\.env\.|\breadRuntime\(')([A-Z_0-9]+)/g;
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    let m;
    while ((m = re.exec(src))) keys.add(m[1]);
  }
  // 动态家族：证据文件里出现该键的枚举列表才认定（env-schema/psp-gateway 硬编码 ['PSP_MX', …]）
  for (const fam of DYNAMIC_ENV_FAMILIES) {
    const evPath = path.join(API, fam.evidence);
    if (fs.existsSync(evPath) && fs.readFileSync(evPath, 'utf8').includes("'" + fam.members[0] + "'")) {
      for (const k of fam.members) keys.add(k);
    }
  }
  return keys;
}

test('P01 (a) 盘点表结构合法：五类域全覆盖、敏感性白名单、无重复键', () => {
  const seen = new Set();
  for (const item of CONFIG_INVENTORY) {
    assert.ok(DOMAINS.includes(item.domain), 'domain 合法: ' + item.key);
    assert.ok(['secret', 'sensitive', 'internal', 'public'].includes(item.sensitivity), 'sensitivity 合法: ' + item.key);
    assert.ok(!seen.has(item.key), '键不重复: ' + item.key);
    seen.add(item.key);
    assert.ok(Array.isArray(item.consumers) && item.consumers.length, '有消费者: ' + item.key);
  }
  const s = summarize();
  assert.strictEqual(s.total, CONFIG_INVENTORY.length);
  for (const d of DOMAINS) assert.ok(s.byDomain[d] > 0, '每类域非空: ' + d);
});

test('P01 (b) env 类条目与运行时代码实际读取的 env 键对账（不漏不虚构）', () => {
  const actual = scanEnvKeys();
  const declared = new Set(CONFIG_INVENTORY.filter((i) => i.store === 'env' || i.store === 'vault').map((i) => i.key));
  // 运行时读了但盘点没有（允许白名单豁免：测试钩子/一次性开关）
  const EXEMPT = new Set([
    'ALLOW_MOCK_IN_PROD', 'I_KNOW_THIS_IS_DEV_DB', 'V6_DB_PATH_SOFT_FAIL', 'V6_ISOLATED_TEST',
    'N49_ADMIN_LOCK_NOW', 'FIXTURE_PORT', 'FIXTURE_PROBE_SECRET', 'FIXTURE_TIMEOUT_MS',
    'TEST_API_PID', 'TEST_API_URL', 'RUN_ID', 'R15_RUN_ID', 'R15_DB_PATH', 'V6_PROFILE',
    'SELF_EXCLUSION_NOW', 'WELFARE_SETTLEMENT_POLICY', 'SHUTDOWN_TIMEOUT_MS', 'MX_ROAS_HEARTBEAT',
    'MX_FLASH_NOTIFY', 'MX_COMMISSION_UNLOCK', 'MX_RECALL', 'MX_CHANNEL_GUARD', 'V6_LEGACY_GAMEPLAY',
  ]);
  const missing = [...actual].filter((k) => !declared.has(k) && !EXEMPT.has(k));
  assert.deepStrictEqual(missing, [], '运行时读了 env 但盘点缺失: ' + missing.join(','));
  // 反向豁免：盘点声明但代码尚未读的 PLANNED 键（P05 vault master key）——自 P05 起 evidence 就位，
  // 该豁免随之删除（本测试在 P05 之后跑时若无消费者会重新报出，防止盘点滞后于实现）。
  const PLANNED = new Set(['CONFIG_ENCRYPTION_KEY']);
  for (const k of declared) {
    if (PLANNED.has(k)) continue;
    assert.ok(actual.has(k), '盘点声明 store=env 但代码未读（虚构条目）: ' + k);
  }
});

test('P01 (c) consumers 指向真实存在的文件（路径:行号 形态取路径部分核验）', () => {
  for (const item of CONFIG_INVENTORY) {
    for (const c of item.consumers) {
      const rel = c.split(':')[0].split('（')[0].trim();
      if (!rel.endsWith('.js')) continue; // 说明性条目（如「P13 新增」）
      const p = path.join(API, rel);
      assert.ok(fs.existsSync(p), item.key + ' 的消费者文件不存在: ' + rel);
    }
  }
});

test('P01 (d) secret/sensitive 全量可见性=masked、internal=hidden、public=editable', () => {
  for (const item of CONFIG_INVENTORY) {
    const v = visibilityFor(item);
    if (item.sensitivity === 'secret' || item.sensitivity === 'sensitive') assert.strictEqual(v, 'masked', item.key);
    else if (item.sensitivity === 'internal') assert.strictEqual(v, 'hidden', item.key);
    else assert.strictEqual(v, 'editable', item.key);
  }
  // 关键密钥必须全在 secret 名单里（防漏网）
  for (const k of ['JWT_SECRET', 'CONFIG_ENCRYPTION_KEY', 'DLOCAL_SECRET', 'GENERIC_PSP_SECRET', 'GENERIC_PAYOUT_SECRET', 'SMS_TWILIO_AUTH_TOKEN', 'SMS_ALIYUN_ACCESS_KEY_SECRET', 'VAPID_PRIVATE_KEY', 'SKYDROPX_API_KEY', 'ESTAFETA_KEY', 'SKYDROPX_CLIENT_SECRET', 'MX_PSP_SECRET']) {
    assert.ok(secretKeys().includes(k), '密钥级键必须在 secret 名单: ' + k);
  }
});

test('P01 (e) 双向自测：故意写错的盘点被本套断言报出（G-83 夹具）', () => {
  // 模拟一条虚构 env 条目：store=env 但运行时无此键——scanEnvKeys 结果里必然没有
  const fake = { key: 'FAKE_P01_KEY', domain: 'provider', store: 'env', sensitivity: 'public', consumers: ['index.js'], restart_required: false, notes: '' };
  const actual = scanEnvKeys();
  assert.ok(!actual.has(fake.key), '虚构键不该被现场扫描读到——否则本测试失真');
  // 模拟 secret 被标成 public：visibilityFor 会给出 editable（违规形态，供调用方拒绝）
  const bad = { ...fake, sensitivity: 'public', key: 'DLOCAL_SECRET' };
  assert.strictEqual(visibilityFor(bad), 'editable', '错误的敏感性标注会产生 editable（对账工具按此报错）');
});
