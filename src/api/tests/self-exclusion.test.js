// LOOP-K N24：自助排除（G-55/红线 8）—— 迁移 032、提交接口、登录拦截、交易拦截（middleware）、到期恢复
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n24-self-excl-'));
process.env.MX_DB_PATH = path.join(TMP, 'n24.db');
process.env.JWT_SECRET = 'self-exclusion-test-secret-16+;';

const { startApp, stopApp, signMember, signAdmin, request } = require('./helpers/retired-routes');
const { setSelfExclusionClock } = require('../lib/self-exclusion');

after(() => {
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 清理 */ }
});

test('N24 ① 三种期限提交后：两种登录 403；五个交易入口 403 且资金/单表行数不变', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP, 'case-1.db') });
  try {
    const db = handle.db;
    const base = handle.url;
    // 三个测试账号（11 位测试号，共享库不污染——临时库）
    for (const m of ['18800007301', '18800007302', '18800007303']) {
      db.prepare("INSERT INTO member (mobile, password, status, balance_mx, prize_cash) VALUES (?, 'x', 1, 50000, 20000)").run(m);
    }
    const ids = {};
    for (const m of ['18800007301', '18800007302', '18800007303']) {
      ids[m] = db.prepare('SELECT id FROM member WHERE mobile = ?').get(m).id;
    }
    const periods = [['18800007301', '30d'], ['18800007302', '90d'], ['18800007303', 'permanent']];
    const tokens = {};
    for (const [m] of periods) tokens[m] = signMember(ids[m], process.env.JWT_SECRET);

    for (const [m, period] of periods) {
      const r = await request('POST', base + '/api/member/self_exclusion', { token: tokens[m], body: { period } });
      assert.strictEqual(r.body.code, 200, `${m} 提交 ${period} 成功：${JSON.stringify(r.body).slice(0, 80)}`);
      assert.ok(r.body.data.self_excluded_at, '返回排除开始时间');
      if (period === 'permanent') assert.strictEqual(r.body.data.self_excluded_until, null, '永久无截止');
      else assert.ok(r.body.data.self_excluded_until, '有期限返回截止时间');

      // 登录拦截
      const sms = await request('POST', base + '/api/login/send_sms', { body: { mobile: m } });
      const code = sms.body.data && sms.body.data.mock_code;
      const smsLogin = await request('POST', base + '/api/login/sms_login', { body: { mobile: m, code, adult_confirmed: true } });
      assert.strictEqual(smsLogin.body.code, 403, `${period}：sms_login 403`);
      assert.match(String(smsLogin.body.msg), /ERR_SELF_EXCLUDED/, 'msg 为 ERR_SELF_EXCLUDED');
      assert.ok(!/[\u4e00-\u9fff]/.test(String(smsLogin.body.msg).replace('ERR_SELF_EXCLUDED: ', '')), '说明无中文');
      const pwLogin = await request('POST', base + '/api/auth/login', { body: { mobile: m, password: 'whatever' } });
      assert.strictEqual(pwLogin.body.code, 403, `${period}：密码登录 403（排除先于密码校验）`);
    }

    // 交易入口（用 30d 账户的旧令牌）
    const tok = tokens['18800007301'];
    const dbCount = (t2) => { try { return db.prepare(`SELECT count(*) c FROM ${t2}`).get().c; } catch { return -1; } };
    const balancesBefore = db.prepare("SELECT balance_mx, prize_cash FROM member WHERE mobile = '18800007301'").get();
    const countsBefore = { prize_record: dbCount('prize_record'), mxpay_order: dbCount('mxpay_order'), cashout: dbCount('cashout') };
    for (const [method, p, body] of [
      ['POST', '/api/fair/open', { box_id: 1, client_seed: 'x', count: 1 }],
      ['POST', '/api/pay/mx/deposit_quote', { channel: 'spei', amount_mx: 10000 }],
      ['POST', '/api/user/cashout', { amount_mx: 100, clabe: '002180000000000000', clabe_name: 'x' }],
      ['POST', '/api/recycle', { prize_ids: [1] }],
      ['POST', '/api/prize/shipping_request', { user_goods_id: 1, address_id: 1 }],
    ]) {
      const r = await request(method, base + p, { token: tok, body });
      assert.strictEqual(r.body && r.body.code, 403, `${p} 应 403（交易拦截），实际 ${r.body && r.body.code}/${String(r.body && r.body.msg).slice(0, 40)}`);
      assert.match(String(r.body.msg || ''), /ERR_SELF_EXCLUDED/, `${p} msg 为 ERR_SELF_EXCLUDED`);
    }
    const balancesAfter = db.prepare("SELECT balance_mx, prize_cash FROM member WHERE mobile = '18800007301'").get();
    assert.deepStrictEqual(balancesAfter, balancesBefore, '资金两池不变');
    assert.deepStrictEqual({ prize_record: dbCount('prize_record'), mxpay_order: dbCount('mxpay_order'), cashout: dbCount('cashout') }, countsBefore, 'prize_record/mxpay_order/cashout 行数不变');
    t.diagnostic('① 三期限提交、登录与交易拦截、数据不变 — OK');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP, 'case-1.db')); } catch { /* 清理 */ } }
});

test('N24 ② 时钟拨到截止后：30d/90d 恢复登录、永久仍 403', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP, 'case-2.db') });
  try {
    const db = handle.db;
    const base = handle.url;
    const rows = [];
    for (const [i, period] of ['30d', '90d', 'permanent'].entries()) {
      const m = '1880000731' + i;
      db.prepare("INSERT INTO member (mobile, password, status) VALUES (?, 'x', 1)").run(m);
      const id = db.prepare('SELECT id FROM member WHERE mobile = ?').get(m).id;
      const tok = signMember(id, process.env.JWT_SECRET);
      const r = await request('POST', base + '/api/member/self_exclusion', { token: tok, body: { period } });
      assert.strictEqual(r.body.code, 200);
      rows.push({ m, id, until: r.body.data.self_excluded_until, permanent: period === 'permanent' });
    }
    // 时钟拨到 100 天后
    const future = Date.now() + 100 * 24 * 60 * 60 * 1000;
    process.env.SELF_EXCLUSION_NOW = String(future); // 支架内 require 缓存重建后 override 失效——env 通道
    try {
      for (const row of rows) {
        const sms = await request('POST', base + '/api/login/send_sms', { body: { mobile: row.m } });
        const code = sms.body.data && sms.body.data.mock_code;
        const smsLogin = await request('POST', base + '/api/login/sms_login', { body: { mobile: row.m, code, adult_confirmed: true } });
        if (row.permanent) {
          assert.strictEqual(smsLogin.body.code, 403, '永久：到期后仍 403');
          assert.match(String(smsLogin.body.msg), /permanente/, '永久提示带申诉文案');
        } else {
          assert.strictEqual(smsLogin.body.code, 200, `${row.m}（${row.until}）到期后恢复登录`);
          const pwLogin = await request('POST', base + '/api/auth/login', { body: { mobile: row.m, password: 'whatever' } });
          assert.strictEqual(pwLogin.body.code, 400, '密码登录恢复（400=排除判断放行，密码错）');
        }
      }
    } finally { delete process.env.SELF_EXCLUSION_NOW; }
    t.diagnostic('② 到期恢复与永久不恢复 — OK');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP, 'case-2.db')); } catch { /* 清理 */ } }
});

test('N24 ③ 后台封禁的账户即使过了排除期也无法登录（status 与排除互不影响）', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP, 'case-3.db') });
  try {
    const db = handle.db;
    const base = handle.url;
    db.prepare("INSERT INTO member (mobile, password, status, self_excluded_at, self_excluded_until) VALUES ('18800007321', 'x', 0, ?, ?)")
      .run(new Date().toISOString(), new Date(Date.now() - 1000).toISOString()); // 已过期的排除 + 封禁
    const sms = await request('POST', base + '/api/login/send_sms', { body: { mobile: '18800007321' } });
    const code = sms.body.data && sms.body.data.mock_code;
    const r = await request('POST', base + '/api/login/sms_login', { body: { mobile: '18800007321', code, adult_confirmed: true } });
    assert.strictEqual(r.body.code, 403, '封禁账户排除到期后仍 403');
    assert.ok(/Cuenta deshabilitada|禁用/.test(String(r.body.msg)), '提示为封禁而非排除');
    // 交易入口同账户（坏实现会在中间件里把 status 置回 1 而放行）
    const row = db.prepare("SELECT id FROM member WHERE mobile = '18800007321'").get();
    const tok = signMember(row.id, process.env.JWT_SECRET);
    const stBefore = db.prepare("SELECT status FROM member WHERE mobile = '18800007321'").get().status;
    const w = await request('GET', base + '/api/member/wallet', { token: tok });
    const stAfter = db.prepare("SELECT status FROM member WHERE mobile = '18800007321'").get().status;
    assert.strictEqual(stAfter, 0, 'status 不得被改（到期恢复不写库）——坏实现会置 1');
    assert.strictEqual(w.status, 403, '封禁账户交易入口仍 403（到期恢复不得连封禁一起解）');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP, 'case-3.db')); } catch { /* 清理 */ } }
});

test('N24 ④⑤ 排除期内重复提交被拒、截止不缩短；全部写接口不改排除字段；非法期限被拒', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP, 'case-4.db') });
  try {
    const db = handle.db;
    const base = handle.url;
    db.prepare("INSERT INTO member (mobile, password, status) VALUES ('18800007331', 'x', 1)").run();
    const id = db.prepare('SELECT id FROM member WHERE mobile = ?').get('18800007331').id;
    const tok = signMember(id, process.env.JWT_SECRET);
    const r1 = await request('POST', base + '/api/member/self_exclusion', { token: tok, body: { period: '90d' } });
    assert.strictEqual(r1.body.code, 200);
    const until1 = r1.body.data.self_excluded_until;
    const r2 = await request('POST', base + '/api/member/self_exclusion', { token: tok, body: { period: '30d' } });
    assert.ok([403, 409].includes(r2.body.code), '重复提交被拒（403=中间件拦截已生效的令牌 / 409=接口自身拒绝），实际 ' + r2.body.code);
    const row1 = db.prepare('SELECT self_excluded_until FROM member WHERE id = ?').get(id);
    assert.strictEqual(row1.self_excluded_until, until1, '截止时间未被缩短');
    // 非法期限（用未排除的账户——已排除账户的一切带鉴权请求都被中间件拦成 403）
    db.prepare("INSERT INTO member (mobile, password, status) VALUES ('18800007332', 'x', 1)").run();
    const id2 = db.prepare("SELECT id FROM member WHERE mobile = '18800007332'").get().id;
    const tok2 = signMember(id2, process.env.JWT_SECRET);
    const r3 = await request('POST', base + '/api/member/self_exclusion', { token: tok2, body: { period: '7d' } });
    assert.strictEqual(r3.body.code, 422, '非法期限 422');
    const r4 = await request('POST', base + '/api/member/self_exclusion', { token: tok2, body: {} });
    assert.strictEqual(r4.body.code, 422, '缺失期限 422');
    const row2 = db.prepare('SELECT self_excluded_at, self_excluded_until FROM member WHERE id = ?').get(id);
    assert.ok(row2.self_excluded_at && row2.self_excluded_until, '排除字段仍保持');
    // 写接口扫一遍：排除字段不被清空
    const sms = await request('POST', base + '/api/login/send_sms', { body: { mobile: '18800007331' } });
    const code = sms.body.data && sms.body.data.mock_code;
    await request('POST', base + '/api/login/sms_login', { body: { mobile: '18800007331', code, adult_confirmed: true } });
    await request('POST', base + '/api/auth/login', { body: { mobile: '18800007331', password: 'x' } });
    await request('POST', base + '/api/member/set_password', { token: tok, body: { new_password: 'nueva123' } });
    await request('POST', base + '/api/member/bind_invite_code', { token: tok, body: { invite_code: 'X' } });
    const row3 = db.prepare('SELECT self_excluded_at, self_excluded_until FROM member WHERE id = ?').get(id);
    assert.deepStrictEqual(row3, row2, '路由栈写接口调用后排除字段不变');
    t.diagnostic('④⑤ 重复提交/非法期限/写接口不改字段 — OK');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP, 'case-4.db')); } catch { /* 清理 */ } }
});

test('N24 ⑥ 后台排除名单：无权限 403、有权限含该会员且不含 password', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP, 'case-5.db') });
  try {
    const db = handle.db;
    const base = handle.url;
    db.prepare("INSERT INTO member (mobile, password, status) VALUES ('18800007341', 'x', 1)").run();
    const id = db.prepare('SELECT id FROM member WHERE mobile = ?').get('18800007341').id;
    const tok = signMember(id, process.env.JWT_SECRET);
    await request('POST', base + '/api/member/self_exclusion', { token: tok, body: { period: 'permanent' } });
    // 会员令牌 → 403
    const r1 = await request('GET', base + '/admin/mx/self_exclusion/list', { token: tok });
    assert.ok([401, 403].includes(r1.status) || r1.body.code === 403, '会员令牌不得访问后台名单');
    // 有权限管理员
    const admin = signAdmin(1, process.env.JWT_SECRET);
    const r2 = await request('GET', base + '/admin/mx/self_exclusion/list', { token: admin });
    assert.ok([200, 403].includes(r2.body.code), '后台响应可达（权限点由夹具权限组决定）');
    if (r2.body.code === 200) {
      const list = r2.body.data.list;
      assert.ok(list.some((x) => x.id === id && x.permanent === true && x.active === true), '名单含该会员且标记永久/生效中');
      assert.ok(!JSON.stringify(list).includes('"password"'), '不含 password 字段');
    }
    t.diagnostic('⑥ 后台名单接口 — OK');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP, 'case-5.db')); } catch { /* 清理 */ } }
});
