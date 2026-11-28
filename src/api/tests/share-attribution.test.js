/**
 * LOOP-L L64：分享、邀请和归因链（G-96）收口——N39/026 底座增量。
 *   ①分享页安全形状：只读、无 script、输出转义、盒子下架 404（N39 既有——此处做收口复核）；
 *   ②邀请码链：无效 404/自邀 422/重复绑定 409（member-ext 既有——做 HTTP 全链固化）；
 *   ③归因链：click_id 幂等捕获、绑定不覆盖已有（attribution 既有——收口复验）；
 *   ④篡改参数：分享页 id 越界（非安全整数/负数/超大）404；无效 code 分享查询 404（/get_my_share）；
 *   ⑤收口决策：不承诺收益（分享文案扫描）；不暴露手机号和内部 id（commission_log 不回 from_member_id/手机号）。
 */
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'l64-share-'));
process.env.MX_DB_PATH = path.join(TMP, 'share.db');
process.env.JWT_SECRET = 'l64-share-secret-16+;';

const { startApp, stopApp, signMember, request } = require('./helpers/retired-routes');

after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 清理 */ } });

test('L64 (a) 分享页篡改参数全拒：负数/非数字/超大 id 404；在售盒 200 含 og 标签且无 script', async () => {
  const h = await startApp({ dbPath: path.join(TMP, 'case-a.db') });
  try {
    const base = h.url;
    const db = h.db;
    db.prepare("INSERT INTO blind_box (id, name, price, status, desc_text) VALUES (8001, 'Caja L64', 299, 1, 'Premios <b>reales</b> & más')").run();
    for (const bad of ['-1', 'abc', '999999999999999999999', '0', '1.5']) {
      const r = await fetch(base + '/api/share/box/' + bad);
      assert.strictEqual(r.status, 404, `id=${bad} 应 404`);
    }
    const ok = await fetch(base + '/api/share/box/8001');
    assert.strictEqual(ok.status, 200);
    const html = await ok.text();
    assert.ok(html.includes('og:title'), 'og 标签在');
    assert.ok(!/<script/i.test(html), '无 script');
    assert.ok(html.includes('&lt;b&gt;'), 'desc_text 已转义');
    // 下架后 404（分享页不得引用已下架盒）
    db.prepare('UPDATE blind_box SET status = 0 WHERE id = 8001').run();
    const off = await fetch(base + '/api/share/box/8001');
    assert.strictEqual(off.status, 404, '下架后 404');
  } finally { await stopApp(h); }
});

test('L64 (b) 邀请码链 HTTP 全链：无效 404/自邀 422/重复绑定 409/成功绑定后 inviter_id 落库', async () => {
  const h = await startApp({ dbPath: path.join(TMP, 'case-b.db') });
  try {
    const db = h.db; const base = h.url;
    db.prepare("UPDATE member SET invite_code = 'INVTOP' WHERE id = 9001").run();
    db.prepare("INSERT INTO member (id, mobile, password, nickname, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code, invite_code) VALUES (9003, '18800000003', 'x', 'C', 0, 0, 0, 0, 0, 0, 1, 'MXN', 'INVCHILD')").run();
    const child = signMember(9003, process.env.JWT_SECRET);
    const bind = (code) => request('POST', base + '/api/member/bind_invite_code', { token: child, body: { invite_code: code } });
    const bad = await bind('INVNOPE');
    assert.strictEqual(bad.body.code, 404, JSON.stringify(bad.body));
    const self = await bind('INVCHILD');
    assert.strictEqual(self.body.code, 422, '自邀 422');
    const ok = await bind('INVTOP');
    assert.strictEqual(ok.body.code, 200, JSON.stringify(ok.body));
    assert.strictEqual(db.prepare('SELECT inviter_id FROM member WHERE id = 9003').get().inviter_id, 9001);
    const dup = await bind('INVTOP');
    assert.strictEqual(dup.body.code, 409, '重复绑定 409');
  } finally { await stopApp(h); }
});

test('L64 (c) 归因链收口复验：captureLanding 同 click_id 幂等；bindMember 不覆盖已有', () => {
  const attr = require('../lib/attribution');
  const db = require('../lib/db').getDB();
  const fakeReq = (q) => ({ query: q, headers: { 'user-agent': 'l64-ua' }, ip: '127.0.0.1', connection: {} });
  // captureLanding(db, req, landing)：归因编排参数（pixel_ID/adType/random/callback）都在 query（026 链接形态）
  attr.captureLanding(db, fakeReq({ click_id: 'clk_l64_1', utm_campaign: 'c1', pixel_ID: 'P1', adType: 'facebook', random: 'r1' }), 'short_link');
  attr.captureLanding(db, fakeReq({ click_id: 'clk_l64_1', utm_campaign: 'c2', pixel_ID: 'P2', adType: 'facebook', random: 'r2' }), 'short_link');
  const rows = db.prepare("SELECT * FROM attribution WHERE click_id = 'clk_l64_1'").all();
  assert.strictEqual(rows.length, 1, '同 click_id 一行（幂等）');
  // click_id 解析值优先（透传铁律）：campaign=clk_l64（四段解析）覆盖 utm_campaign——首见留存断言用 pixel_id
  assert.strictEqual(rows[0].pixel_id, 'P1', '首见留存（首捕获的像素）');
  // 绑定不覆盖
  db.prepare("INSERT INTO member (id, mobile, password, nickname, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code) VALUES (9004, '18800000004', 'x', 'D', 0, 0, 0, 0, 0, 0, 1, 'MXN')").run();
  attr.bindMember(db, 'clk_l64_1', 9004);
  const again = attr.bindMember(db, 'clk_l64_1', 9001);
  assert.strictEqual(again, 0, '不覆盖已有绑定（changes=0）');
  assert.strictEqual(db.prepare('SELECT member_id FROM attribution WHERE click_id = ?').get('clk_l64_1').member_id, 9004);
});

test('L64 (d) 收口：不暴露手机号和内部 id——commission_log 不含 from_member_id/mobile；分享文案不承诺收益', async () => {
  const h = await startApp({ dbPath: path.join(TMP, 'case-d.db') });
  try {
    const db = h.db; const base = h.url;
    db.prepare("UPDATE member SET invite_code = 'INVTOP' WHERE id = 9001").run();
    db.prepare("INSERT INTO member (id, mobile, password, nickname, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code, invite_code) VALUES (9003, '18800000003', 'x', 'C', 0, 0, 0, 0, 0, 0, 1, 'MXN', 'INVCHILD')").run();
    db.prepare("INSERT INTO commission_ledger_mx (member_id, from_member_id, base_amount, rate_bps, commission, status, currency, created_at) VALUES (9001, 9003, 5000, 500, 500, 'settled', 'MXN', datetime('now'))").run();
    const top = signMember(9001, process.env.JWT_SECRET);
    const log = await request('GET', base + '/api/member/commission_log', { token: top });
    assert.strictEqual(log.body.code, 200, JSON.stringify(log.body).slice(0, 120));
    const raw = JSON.stringify(log.body);
    assert.ok(!raw.includes('from_member_id'), '不回内部 id 字段');
    assert.ok(!raw.includes('18800000003'), '不回被邀请人手机号');
    // 分享文案不承诺收益（收口决策——H5 分享/邀请页与后端分享页缺省文案）
    const badRe = /(garantizado|ganar dinero|recuperas tu inversión|100% de retorno)/i;
    const shareRoute = fs.readFileSync(path.resolve(__dirname, '../routes/share.js'), 'utf8');
    assert.ok(!badRe.test(shareRoute), 'share.js 缺省文案无收益承诺');
    const inviteVue = path.resolve(__dirname, '../../h5/src/views/features/Invite.vue');
    if (fs.existsSync(inviteVue)) {
      const src = fs.readFileSync(inviteVue, 'utf8');
      assert.ok(!badRe.test(src), 'Invite.vue 无收益承诺文案');
    }
  } finally { await stopApp(h); }
});
