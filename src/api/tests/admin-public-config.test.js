/**
 * LOOP-K N49 回归网之三：公开配置白名单（G-82）
 * /api/config/system、/api/common/get_general、/api/common/get_config 只出白名单键；
 * 白名单每键在 src/h5/src 至少被读一次（加键须同步加用例）；service_config 走专用端点不在泛化白名单。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n49-pub-'));
process.env.JWT_SECRET = 'n49-public-secret-16+;';

const { startApp, stopApp, request } = require('./helpers/retired-routes');
const { PUBLIC_CONFIG_KEYS } = require('../lib/public-config');

let handle = null;

test('N49-pub 支架：写入白名单键与非白名单键', async () => {
  handle = await startApp({ dbPath: path.join(TMP, 'main.db') });
  const db = handle.db;
  const ins = db.prepare('INSERT INTO sys_config (key, value) VALUES (?, ?)');
  for (const k of PUBLIC_CONFIG_KEYS) ins.run(k, 'pub-' + k);
  ins.run('smtp_pass', 'secreto-mail');
  ins.run('internal_flag', 'hidden');
  ins.run('service_config', JSON.stringify({ whatsapp: '5215512345678' }));
});

test('N49-pub 三个接口：只出白名单键', async () => {
  const base = handle.url;
  const sys = await request('GET', base + '/api/config/system');
  assert.strictEqual(sys.body.code, 200);
  for (const k of PUBLIC_CONFIG_KEYS) assert.ok(k in sys.body.data, 'config/system 含 ' + k);
  assert.ok(!('smtp_pass' in sys.body.data), '不含 smtp_pass');
  assert.ok(!('internal_flag' in sys.body.data), '不含 internal_flag');

  const gen = await request('GET', base + '/api/common/get_general');
  for (const k of PUBLIC_CONFIG_KEYS) assert.ok(k in gen.body.data, 'get_general 含 ' + k);
  assert.ok(!('smtp_pass' in gen.body.data), 'get_general 不含 smtp_pass');

  const cfg = await request('GET', base + '/api/common/get_config');
  const keys = (cfg.body.data || []).map((x) => x.key);
  for (const k of PUBLIC_CONFIG_KEYS) assert.ok(keys.includes(k), 'get_config 含 ' + k);
  assert.ok(!keys.includes('smtp_pass'), 'get_config 不含 smtp_pass');
  const typed = await request('GET', base + '/api/common/get_config?type=general');
  const tkeys = (typed.body.data || []).map((x) => x.key);
  assert.ok(!tkeys.includes('smtp_pass'), 'typed get_config 同样过滤');
});

test('N49-pub 白名单每键在 H5 源码至少被读一次', () => {
  const H5 = path.resolve(__dirname, '../../h5/src');
  const read = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(vue|js)$/.test(e.name)) read.push(fs.readFileSync(p, 'utf8'));
    }
  };
  walk(H5);
  const all = read.join('\n');
  const missing = PUBLIC_CONFIG_KEYS.filter((k) => !all.includes(k));
  assert.deepStrictEqual(missing, [], '白名单中 H5 未读的键（加键须同步加消费点或删除）: ' + missing.join(', '));
});

test('N49-pub 收尾', async () => { await stopApp(handle); });
