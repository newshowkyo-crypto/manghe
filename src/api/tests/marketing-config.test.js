/**
 * LOOP-L L53：Banner、CAPI 和活动后台（G-88）。
 *   ①banner 增启停窗（enabled/start_at/end_at）与比例（banner_ratio）校验；
 *   ②公开面 config/banners 过滤停用与过窗条目（缓存失效：保存后立即生效）；
 *   ③防脚本覆盖运营内容：整批清空需显式 confirm=true（防误清/脚本误写）；
 *   ④默认文案与种子不含收益承诺/游戏化误导（收口决策）。
 */
const test = require('node:test').test;
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(require('os').tmpdir(), 'l53-mkt-'));
process.env.MX_DB_PATH = path.join(TMP, 'mkt.db');
process.env.JWT_SECRET = 'l53-marketing-secret-16+;';

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');

let h = null;
let TOKEN = null;

test.before(async () => {
  h = await startApp({ dbPath: path.join(TMP, 'main.db') });
  TOKEN = signAdmin(1, process.env.JWT_SECRET);
});

const saveBanners = (banners, extra) => request('POST', h.url + '/admin/banners', { token: TOKEN, body: { banners, ...(extra || {}) } });
const pubBanners = () => request('GET', h.url + '/api/config/banners', {});

test('L53 (a) banner 启停窗：end_at 过去 → 公开面过滤；enabled=0 → 过滤；保存即生效（无缓存滞后）', async () => {
  const r = await saveBanners([
    { id: 1, url: '/assets/mx/b1.jpg', link: '/box/1', sort: 1, enabled: 1 },
    { id: 2, url: '/assets/mx/b2.jpg', link: '/box/2', sort: 2, enabled: 0 },
    { id: 3, url: '/assets/mx/b3.jpg', link: '/box/3', sort: 3, enabled: 1, end_at: '2020-01-01T00:00:00Z' },
    { id: 4, url: '/assets/mx/b4.jpg', link: '/box/4', sort: 4, enabled: 1, start_at: '2999-01-01T00:00:00Z' },
  ]);
  assert.strictEqual(r.body.code, 200, JSON.stringify(r.body));
  const pub = await pubBanners();
  const ids = (pub.body.data.banners || []).map((b) => String(b.id));
  assert.ok(ids.includes('1'), '启用在窗的展示');
  assert.ok(!ids.includes('2'), '停用的不展示');
  assert.ok(!ids.includes('3'), '过窗（end_at 过去）不展示');
  assert.ok(!ids.includes('4'), '未开窗（start_at 未来）不展示');
});

test('L53 (b) 比例校验：banner_ratio 非法 422；合法保存并在后台 GET 回显', async () => {
  for (const bad of ['16/0', '0/9', 'abc', '16 / ', '-1/2']) {
    const r = await request('POST', h.url + '/admin/banners/ratio', { token: TOKEN, body: { ratio: bad } });
    assert.strictEqual(r.body.code, 422, bad + ' → 422：' + JSON.stringify(r.body));
  }
  const ok = await request('POST', h.url + '/admin/banners/ratio', { token: TOKEN, body: { ratio: '3 / 2' } });
  assert.strictEqual(ok.body.code, 200, JSON.stringify(ok.body));
  const got = await request('GET', h.url + '/admin/banners', { token: TOKEN });
  assert.strictEqual(got.body.data.ratio, '3 / 2');
  const pub = await pubBanners();
  assert.strictEqual(pub.body.data.ratio, '3 / 2', '公开面同步');
});

test('L53 (c) 防脚本覆盖：整批清空需 confirm=true；误清（空数组无 confirm）被拒', async () => {
  const wipe = await saveBanners([]);
  assert.strictEqual(wipe.body.code, 422, '空数组无 confirm → 422：' + JSON.stringify(wipe.body));
  const still = await pubBanners();
  assert.ok((still.body.data.banners || []).length >= 1, '现有运营内容未被误清');
  const wipeOk = await saveBanners([], { confirm: true });
  assert.strictEqual(wipeOk.body.code, 200, '显式 confirm 允许清空');
});

test('L53 (d) 默认文案不含收益承诺或游戏化误导（收口决策）', () => {
  const badRe = /(garantizado|seguro de ganar|recuperas? tu inversión|100% de retorno|gana dinero fácil)/i;
  // 后台 banner 保存链路无内建默认文案；种子/脚本扫描：seed 与 asset-mapper 不得写入承诺类文案
  for (const f of ['scripts/seed-legal-docs.js', 'scripts/asset-mapper.js']) {
    const src = fs.readFileSync(path.resolve(__dirname, '../', f), 'utf8');
    assert.ok(!badRe.test(src), f + ' 含误导文案');
  }
});

test.after(async () => { try { await stopApp(h); } catch { /* 清理 */ } });
