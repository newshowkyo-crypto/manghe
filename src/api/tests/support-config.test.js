/**
 * LOOP-L L51：客服入口和运营配置（G-86）。
 *   ①service_config 扩展：support_url（仅 http/https，非法 422）/work_time/message（西语文案）；
 *     whatsapp 校验保留（N25/G-56 回归）；
 *   ②公开面 /common/get_config/service 透传全量配置——配置缺失 fallback {}（H5 用内建缺省文案，不白屏）；
 *   ③H5 无硬编码：OnlineService.vue 不含写死的 wa.me/号码——全部来自配置（收口决策：不提交真实客服号码）。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(require('os').tmpdir(), 'l51-sup-'));
process.env.MX_DB_PATH = path.join(TMP, 'sup.db');
process.env.JWT_SECRET = 'l51-support-secret-16+;';

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');

let h = null;
let TOKEN = null;

test.before(async () => {
  h = await startApp({ dbPath: path.join(TMP, 'main.db') });
  TOKEN = signAdmin(1, process.env.JWT_SECRET);
});

const cfg = () => dbx().prepare("SELECT value FROM sys_config WHERE key = 'service_config'").get();
function dbx() { return h.db; }

test('L51 (a) 配置缺失 fallback：get_config/service 返回 {}（200，不白屏）', async () => {
  const r = await request('GET', h.url + '/api/common/get_config/service', {});
  assert.strictEqual(r.body.code, 200);
  assert.deepStrictEqual(r.body.data, {});
});

test('L51 (b) 非法 URL 被拒：javascript:/ftp: → 422 ERR_BAD_SUPPORT_URL；合法 http(s) 保存', async () => {
  for (const bad of ['javascript:alert(1)', 'ftp://x.example', 'data:text/html,x', 'not-a-url']) {
    const r = await request('POST', h.url + '/admin/mx/service_config', { token: TOKEN, body: { support_url: bad } });
    assert.strictEqual(r.body.code, 422, bad + ' → 422：' + JSON.stringify(r.body));
  }
  const ok = await request('POST', h.url + '/admin/mx/service_config', { token: TOKEN, body: { support_url: 'https://ayuda.example.mx/atencion' } });
  assert.strictEqual(ok.body.code, 200, JSON.stringify(ok.body));
  assert.ok(JSON.parse(cfg().value).support_url === 'https://ayuda.example.mx/atencion');
});

test('L51 (c) work_time/message 持久化 + whatsapp 校验保留（422）+ 全量回读', async () => {
  const r = await request('POST', h.url + '/admin/mx/service_config', { token: TOKEN, body: { work_time: 'Lunes a domingo, 9:00 a 21:00 (CDMX)', message: 'Escríbenos para cualquier duda sobre retiros o envíos.' } });
  assert.strictEqual(r.body.code, 200, JSON.stringify(r.body));
  const badWa = await request('POST', h.url + '/admin/mx/service_config', { token: TOKEN, body: { whatsapp: 'abc-def' } });
  assert.strictEqual(badWa.code || badWa.body.code, 422, 'whatsapp 非法仍 422');
  const goodWa = await request('POST', h.url + '/admin/mx/service_config', { token: TOKEN, body: { whatsapp: '55 1234 5678' } });
  assert.strictEqual(goodWa.body.code, 200);
  const pub = await request('GET', h.url + '/api/common/get_config/service', {});
  const d = pub.body.data;
  assert.strictEqual(d.support_url, 'https://ayuda.example.mx/atencion');
  assert.ok(d.work_time.includes('CDMX'));
  assert.ok(d.message.includes('Escríbenos'));
  assert.strictEqual(d.whatsapp, '5215512345678', '10 位补 521 前缀');
});

test('L51 (d) H5 无硬编码：OnlineService.vue 无写死 wa.me/号码（收口：不提交真实客服号码）', () => {
  const vue = fs.readFileSync(path.resolve(__dirname, '../../h5/src/views/features/OnlineService.vue'), 'utf8');
  assert.ok(!/wa\.me\/\d{10,}/.test(vue), '无硬编码 wa.me 号码');
  assert.ok(!/52\d{10}/.test(vue), '无硬编码完整号码');
  // 渲染入口全部来自配置（waLink 由 normalizeWhatsApp(config.whatsapp) 拼接）
  assert.ok(vue.includes("config.value.whatsapp"), 'whatsapp 来自配置');
});

test.after(async () => { try { await stopApp(h); } catch { /* 清理 */ } });
