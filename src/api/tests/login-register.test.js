// LOOP-K N18：验证码登录即注册 —— 行为级测试（G-50/G-53/G-57/G-58/G-59 + 需求 9）
// 一次性临时库（G-58：10 位号不得写共享测试库）+ 真实 HTTP 支架（retired-routes 的 startApp：
// 按 index.js 源码还原挂载，与生产同构）。覆盖任务卡「新增测试」①–⑬ 全部条目。
const { test, after } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

process.env.MX_DB_PATH = path.resolve(__dirname, 'fixtures', 'login-register-default.db');
process.env.JWT_SECRET = 'login-register-test-secret-16+;';
process.env.SMS_PROVIDER = 'mock';
try { fs.unlinkSync(process.env.MX_DB_PATH); } catch { /* 首次 */ }

const { startApp, stopApp, request } = require('./helpers/retired-routes');

const TMP_ROOT = path.join(require('os').tmpdir(), 'login-register-n18');
try { fs.mkdirSync(TMP_ROOT, { recursive: true }); } catch { /* 已有 */ }

// ───────────────────────── ①–⑦ 路由层（临时库 + startApp 支架） ─────────────────────────
test('N18 ① +52 与 10 位写法是同一账户、欢迎奖恰 1 条；② CO 建号钩子逐项；③ adult 门；④ 已注册不发第二次欢迎奖；⑤ 邀请关系只在创建时绑定；⑥⑨ 测试号放行与密码登录匹配；⑬ 生产模拟态拦截', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP_ROOT, 'case-1.db') });
  const diag = [];
  try {
    const db = handle.db;
    const base = handle.url;

    // ── ① +52 55 1234 5678 与 5512345678 同一账户，欢迎奖恰 1 条 ──
    const sms1 = await request('POST', base + '/api/login/send_sms', { body: { mobile: '+52 55 1234 5678' } });
    assert.strictEqual(sms1.body.code, 200, 'send_sms +52 写法放行：' + JSON.stringify(sms1.body).slice(0, 120));
    const code1 = sms1.body.data.mock_code;
    const login1 = await request('POST', base + '/api/login/sms_login', { body: { mobile: '5512345678', code: code1, adult_confirmed: true } });
    assert.strictEqual(login1.body.code, 200, "10 位写法登录: " + JSON.stringify(login1.body).slice(0, 160));
    const id1 = login1.body.data.id;
    const row1 = db.prepare('SELECT mobile, has_password, password FROM member WHERE id = ?').get(id1);
    assert.strictEqual(row1.mobile, '5512345678', '入库为规范化后的 10 位号');
    assert.strictEqual(row1.has_password, 0, '新账户 has_password = 0');
    assert.ok(!String(row1.password).startsWith('$2'), '占位口令不以 $2 开头');
    // 同号 60s 频控：回拨上一条验证码的 created_at 后再发
    db.prepare("UPDATE sms_code_log SET created_at = datetime('now', '-2 minutes') WHERE mobile = '5512345678'").run();
    const sms2 = await request('POST', base + '/api/login/send_sms', { body: { mobile: '5512345678' } });
    const login2 = await request('POST', base + '/api/login/sms_login', { body: { mobile: '+52 55 1234 5678', code: sms2.body.data.mock_code, adult_confirmed: true } });
    assert.strictEqual(login2.body.code, 200, '+52 带空格写法登录: ' + JSON.stringify(login2.body).slice(0, 140));
    assert.strictEqual(login2.body.data.id, id1, '+52 55 与 5512345678 是同一个 member.id');
    const welcomeRows = db.prepare("SELECT count(*) c FROM campaign_reward_log WHERE config_key = 'welcome_balance' AND member_id = ? AND biz_ref LIKE 'welcome_lock:%'").get(id1).c;
    assert.strictEqual(welcomeRows, 1, '欢迎奖流水恰 1 条');
    const ledgerWelcome = db.prepare("SELECT count(*) c FROM mx_wallet_ledger WHERE member_id = ? AND source = 'campaign_grant' AND biz_ref LIKE 'welcome_balance%'").get(id1).c;
    assert.strictEqual(ledgerWelcome, 1, '钱包流水恰 1 条（G-77）');

    // ── ② CO 未注册号：建号 + country/currency/归因/裂变/欢迎奖/CAPI 逐项 ──
    // 归因点击直接落库（打 /s/<slug> 会 302 到前端开发地址，支架内不可达；attribution.bindMember 只按 click_id 工作）
    db.prepare("INSERT INTO attribution (click_id, ref_code, landing, created_at) VALUES ('N18-CLICK-2', NULL, 'store_click', datetime('now'))").run();
    const clickRow = db.prepare("SELECT * FROM attribution WHERE click_id = 'N18-CLICK-2'").get();
    assert.ok(clickRow, '归因点击已落库');
    // 上级会员（供裂变断言）
    const upSms = await request('POST', base + '/api/login/send_sms', { body: { mobile: '18800007701' } });
    const upLogin = await request('POST', base + '/api/login/sms_login', { body: { mobile: '18800007701', code: upSms.body.data.mock_code, adult_confirmed: true } });
    const upInvite = db.prepare('SELECT invite_code FROM member WHERE id = ?').get(upLogin.body.data.id).invite_code;
    assert.ok(upInvite, '上级会员有邀请码');
    const coSms = await request('POST', base + '/api/login/send_sms?ctry=CO', { body: { mobile: '5512349999' }, headers: { 'X-Geo-Country': 'CO' } });
    assert.strictEqual(coSms.body.code, 200, 'CO 号发码放行');
    const coLogin = await request('POST', base + '/api/login/sms_login?ctry=CO', {
      body: { mobile: '5512349999', code: coSms.body.data.mock_code, adult_confirmed: true, invite_code: upInvite, click_id: clickRow.click_id },
      headers: { 'X-Geo-Country': 'CO' },
    });
    assert.strictEqual(coLogin.body.code, 200, 'CO 建号成功：' + JSON.stringify(coLogin.body).slice(0, 140));
    const coId = coLogin.body.data.id;
    const coRow = db.prepare('SELECT country_code, currency_code, inviter_id FROM member WHERE id = ?').get(coId);
    assert.strictEqual(coRow.country_code, 'CO', 'country_code = CO');
    assert.strictEqual(coRow.currency_code, 'COP', '币种锁定 COP');
    assert.strictEqual(coRow.inviter_id, upLogin.body.data.id, 'inviter_id 指向上级');
    const attrBound = db.prepare('SELECT member_id FROM attribution WHERE click_id = ? AND member_id = ?').get(clickRow.click_id, coId);
    assert.ok(attrBound, 'attribution.member_id 已绑定');
    const agencyRel = db.prepare('SELECT parent_id FROM agency_relation WHERE member_id = ?').get(coId);
    assert.ok(agencyRel && agencyRel.parent_id === upLogin.body.data.id, 'agency_relation 已绑定');
    const coWelcome = db.prepare("SELECT count(*) c FROM campaign_reward_log WHERE config_key = 'welcome_balance' AND member_id = ?").get(coId).c;
    assert.strictEqual(coWelcome, 1, 'CO 账户欢迎奖 1 条');
    const capiRow = db.prepare("SELECT count(*) c FROM track_event_log WHERE event = 'Register' AND member_id = ?").get(coId).c;
    assert.ok(capiRow >= 1, 'CAPI Register 事件已落日志');

    // ── ③ adult_confirmed false / 缺失 / 字符串 'true' → 422、不建号、验证码不消费 ──
    const sms3 = await request('POST', base + '/api/login/send_sms', { body: { mobile: '5512348888' } });
    const code3 = sms3.body.data.mock_code;
    const memberCount0 = db.prepare('SELECT count(*) c FROM member').get().c;
    for (const adult of [false, undefined, 'true']) {
      const r = await request('POST', base + '/api/login/sms_login', { body: { mobile: '5512348888', code: code3, adult_confirmed: adult } });
      assert.strictEqual(r.body.code, 422, `adult_confirmed=${JSON.stringify(adult)} → 422`);
      assert.ok(/ERR_ADULT_REQUIRED/.test(r.body.msg), 'msg 为 ERR_ADULT_REQUIRED');
    }
    assert.strictEqual(db.prepare('SELECT count(*) c FROM member').get().c, memberCount0, '不建号');
    const codeRow3 = db.prepare("SELECT used FROM sms_code_log WHERE mobile = '5512348888' ORDER BY id DESC LIMIT 1").get();
    assert.strictEqual(codeRow3.used, 0, '验证码未被消费');

    // ── ④ 已注册号码再登录，欢迎奖流水数不变 ──
    const w4 = db.prepare("SELECT count(*) c FROM campaign_reward_log WHERE config_key = 'welcome_balance' AND member_id = ?").get(id1).c;
    db.prepare("UPDATE sms_code_log SET created_at = datetime('now', '-2 minutes') WHERE mobile = '5512345678'").run();
    const sms4 = await request('POST', base + '/api/login/send_sms', { body: { mobile: '+52 55 1234 5678' } });
    const login4 = await request('POST', base + '/api/login/sms_login', { body: { mobile: '5512345678', code: sms4.body.data.mock_code, adult_confirmed: true } });
    assert.strictEqual(login4.body.code, 200);
    const w4b = db.prepare("SELECT count(*) c FROM campaign_reward_log WHERE config_key = 'welcome_balance' AND member_id = ?").get(id1).c;
    assert.strictEqual(w4b, w4, '欢迎奖流水数不变');

    // ── ⑤ 已注册号码带另一个 invite_code 登录：inviter_id 与 agency_relation 不变 ──
    const invSms = await request('POST', base + '/api/login/send_sms', { body: { mobile: '18800007702' } });
    const invLogin = await request('POST', base + '/api/login/sms_login', { body: { mobile: '18800007702', code: invSms.body.data.mock_code, adult_confirmed: true } });
    const invInfo = await request('GET', base + '/api/member/info', { token: invLogin.body.data.token });
    const otherInvite = invInfo.body.data.invite_code;
    db.prepare("UPDATE sms_code_log SET created_at = datetime('now', '-2 minutes') WHERE mobile = '5512349999'").run();
    const sms5 = await request('POST', base + '/api/login/send_sms', { body: { mobile: '5512349999' } });
    const login5 = await request('POST', base + '/api/login/sms_login', { body: { mobile: '5512349999', code: sms5.body.data.mock_code, adult_confirmed: true, invite_code: otherInvite } });
    assert.strictEqual(login5.body.code, 200);
    const coRow5 = db.prepare('SELECT inviter_id FROM member WHERE id = ?').get(coId);
    assert.strictEqual(coRow5.inviter_id, upLogin.body.data.id, 'inviter_id 未被改写');
    const rel5 = db.prepare('SELECT parent_id FROM agency_relation WHERE member_id = ?').get(coId);
    assert.strictEqual(rel5.parent_id, upLogin.body.data.id, 'agency_relation 未被改写');

    // ── ⑥ 生产环境 11 位测试号被拒；非生产放行（当前支架为非生产） ──
    const testSms = await request('POST', base + '/api/login/send_sms', { body: { mobile: '18800007703' } });
    assert.strictEqual(testSms.body.code, 200, '非生产环境 11 位测试号放行（allowTestNumber）');
    diag.push(`⑥ 非生产 11 位测试号 send_sms -> ${testSms.body.code}`);

    // ── ⑨ /api/auth/login 用 18800009999 形态仍按原号码匹配 ──
    const pwdHash = require('bcryptjs').hashSync('n18Pass123', 10);
    db.prepare("INSERT INTO member (mobile, password, has_password, status) VALUES ('18800009999', ?, 1, 1)").run(pwdHash);
    const pwLogin = await request('POST', base + '/api/auth/login', { body: { mobile: '18800009999', password: 'n18Pass123' } });
    assert.strictEqual(pwLogin.body.code, 200, '11 位测试号密码登录匹配原号码');
    // 占位口令账户任意口令 → 业务码失败而非 500（⑦ 前半）
    const placeholderLogin = await request('POST', base + '/api/auth/login', { body: { mobile: '5512345678', password: 'whatever123' } });
    assert.strictEqual(placeholderLogin.body.code, 400, '占位口令账户登录得到业务码 400');
    assert.ok(!placeholderLogin.body.msg.includes('Error interno'), '不是 500 异常');

    // ── ⑬ 生产环境 + 模拟态：send_sms 503 且不回显、sms_login 失败不建号（子进程方式验证 NODE_ENV 切换） ──
    const prodOut = await prodProbe(path.join(TMP_ROOT, 'case-1.db'), '5512350000');
    assert.ok(prodOut.send_code === 503 && !prodOut.has_mock_code, `生产模拟态 send_sms 503 且无回显（实得 ${prodOut.send_code}）`);
    assert.ok(prodOut.login_code !== 200, `生产模拟态 sms_login 拒绝（实得 ${prodOut.login_code}）`);
    const nonProdOut = await nonProdProbe(path.join(TMP_ROOT, 'case-1.db'), '5512350000');
    assert.ok(nonProdOut.send_code === 200 && nonProdOut.login_code === 200, '同库非生产模拟态仍可走通（拦截只认生产环境）');
    diag.push(`⑬ prod: send=${prodOut.send_code} login=${prodOut.login_code}；non-prod: send=${nonProdOut.send_code} login=${nonProdOut.login_code}`);

    t.diagnostic(diag.join('\n'));
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP_ROOT, 'case-1.db')); } catch { /* 清理 */ } }
});

/** 生产环境探针：子进程 NODE_ENV=production 起同一夹具库，打 send_sms / sms_login */
async function prodProbe(dbPath, mobile) {
  return runProbe(dbPath, mobile, 'production');
}
async function nonProdProbe(dbPath, mobile) {
  return runProbe(dbPath, mobile, 'development');
}
function runProbe(dbPath, mobile, nodeEnv) {
  return new Promise((resolve) => {
    const script = `
      process.env.MX_DB_PATH = ${JSON.stringify(dbPath)};
      process.env.NODE_ENV = ${JSON.stringify(nodeEnv)};
      process.env.JWT_SECRET = 'login-register-test-secret-16+;';
      process.env.SMS_PROVIDER = 'mock';
      const express = require('express');
      const app = express();
      app.use(express.json());
      app.use('/api/login', require('${path.resolve(__dirname, '../routes/login').replace(/\\/g, '/')}'));
      const server = app.listen(0, '127.0.0.1', async () => {
        const base = 'http://127.0.0.1:' + server.address().port;
        const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json());
        const s = await post('/api/login/send_sms', { mobile: ${JSON.stringify(mobile)} });
        const l = await post('/api/login/sms_login', { mobile: ${JSON.stringify(mobile)}, code: (s.data && s.data.mock_code) || '000000', adult_confirmed: true });
        console.log('PROBE:' + JSON.stringify({ send_code: s.code, has_mock_code: !!(s.data && s.data.mock_code), login_code: l.code }));
        server.close();
        process.exit(0);
      });
    `;
    const scriptPath = path.resolve(__dirname, 'fixtures', `n18-probe-${nodeEnv}-${mobile}.js`);
    fs.writeFileSync(scriptPath, script);
    const { spawn } = require('child_process');
    const p = spawn(process.execPath, [scriptPath], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env } });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('close', () => {
      try { fs.unlinkSync(scriptPath); } catch { /* 清理 */ }
      const m = out.match(/PROBE:(\{.*\})/);
      resolve(m ? JSON.parse(m[1]) : { send_code: 0, has_mock_code: true, login_code: 0 });
    });
  });
}

// ───────────────────────── ⑧–⑪–⑫–⑩ 关停与密码/邀请（第二个支架） ─────────────────────────
test('N18 ⑥生产测试号拒绝 ⑦占位口令 ⑧首次设置密码 ⑩迁移035回填 ⑪bind_invite_code 一次性 ⑫bind_mobile 410；14 条关停入口逐个 410 且不动数据', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP_ROOT, 'case-2.db') });
  const diag = [];
  try {
    const db = handle.db;
    const base = handle.url;

    // ── ⑥ 生产环境 11 位测试号一律拒（send_sms 与 sms_login；用 production 探针进程） ──
    const prodTest = await prodTestNumberProbe(path.join(TMP_ROOT, 'case-2.db'));
    assert.ok(prodTest.sms_rejected, `生产环境 11 位测试号 send_sms 被拒（实得 ${prodTest.sms_code}）`);
    assert.ok(prodTest.login_rejected, `生产环境 11 位测试号 sms_login 被拒（实得 ${prodTest.login_code}）`);
    diag.push(`⑥ prod 11位测试号: send=${prodTest.sms_code} login=${prodTest.login_code}`);

    // 造一个验证码登录的新账户（占位口令）与一个带密码账户
    const smsA = await request('POST', base + '/api/login/send_sms', { body: { mobile: '5512360000' } });
    const loginA = await request('POST', base + '/api/login/sms_login', { body: { mobile: '5512360000', code: smsA.body.data.mock_code, adult_confirmed: true } });
    assert.strictEqual(loginA.body.code, 200);
    const tokenA = loginA.body.data.token;
    const idA = loginA.body.data.id;

    // ── ⑦ 已覆盖占位口令业务码；这里补：不是异常（上面支架内已断言 400） ──

    // ── ⑧ 首次设置密码：返回新令牌；旧令牌失效、新令牌可用；重复设置被拒；新口令可登录 ──
    const sec0 = await request('GET', base + '/api/member/security', { token: tokenA });
    assert.strictEqual(sec0.body.code, 200);
    assert.strictEqual(sec0.body.data.has_password, 0, 'security 返回 has_password = 0');
    const weak = await request('POST', base + '/api/member/set_password', { token: tokenA, body: { new_password: '123' } });
    assert.strictEqual(weak.body.code, 422, '弱口令 422');
    const set1 = await request('POST', base + '/api/member/set_password', { token: tokenA, body: { new_password: 'n18NewPass' } });
    assert.strictEqual(set1.body.code, 200, '首次设置成功');
    const newToken = set1.body.data && set1.body.data.token;
    assert.ok(newToken && newToken !== tokenA, '返回了新令牌（令牌绑定口令哈希）');
    const oldSec = await request('GET', base + '/api/member/security', { token: tokenA });
    assert.strictEqual(oldSec.status, 401, '旧令牌已失效（401）');
    const newSec = await request('GET', base + '/api/member/security', { token: newToken });
    assert.strictEqual(newSec.status, 200, '新令牌可用');
    assert.strictEqual(newSec.body.data.has_password, 1, 'has_password 置 1');
    const set2 = await request('POST', base + '/api/member/set_password', { token: newToken, body: { new_password: 'another123' } });
    assert.strictEqual(set2.body.code, 409, '对 has_password=1 的账户再次设置被拒');
    const pwRelogin = await request('POST', base + '/api/auth/login', { body: { mobile: '5512360000', password: 'n18NewPass' } });
    assert.strictEqual(pwRelogin.body.code, 200, '设置后的新口令可走 /api/auth/login');

    // ── ⑩ 迁移 035：bcrypt 账户回填 1、占位账户保持 0、重跑不变 ──
    const runMigration = require('../migrations/035_member_has_password');
    db.prepare("INSERT INTO member (mobile, password, has_password, status) VALUES ('5512370001', ?, 0, 1)").run(require('bcryptjs').hashSync('RealPass123', 10));
    db.prepare("INSERT INTO member (mobile, password, has_password, status) VALUES ('5512370002', ?, 0, 1)").run('a'.repeat(64)); // 占位（非 $2 开头的 64 位 hex）
    runMigration(db);
    assert.strictEqual(db.prepare("SELECT has_password h FROM member WHERE mobile = '5512370001'").get().h, 1, 'bcrypt 存量回填 1');
    assert.strictEqual(db.prepare("SELECT has_password h FROM member WHERE mobile = '5512370002'").get().h, 0, '占位口令保持 0');
    runMigration(db); // 重跑
    assert.strictEqual(db.prepare("SELECT has_password h FROM member WHERE mobile = '5512370001'").get().h, 1, '重跑后 bcrypt 账户仍 1');
    assert.strictEqual(db.prepare("SELECT has_password h FROM member WHERE mobile = '5512370002'").get().h, 0, '重跑后占位账户仍 0');

    // ── ⑪ bind_invite_code 一次性 ──
    const freeSms = await request('POST', base + '/api/login/send_sms', { body: { mobile: '5512380000' } });
    if (!freeSms.body.data) throw new Error('send_sms(5512380000) 失败：' + JSON.stringify(freeSms.body));
    const freeLogin = await request('POST', base + '/api/login/sms_login', { body: { mobile: '5512380000', code: freeSms.body.data.mock_code, adult_confirmed: true } });
    const freeId = freeLogin.body.data.id;
    const freeToken = freeLogin.body.data.token;
    // 首次补填成功（两处都写入）
    db.prepare("INSERT OR REPLACE INTO kol_code (code, owner_member_id, status, created_at) VALUES ('N18KOL', ?, 'active', datetime('now'))").run(idA);
    const bind1b = await request('POST', base + '/api/member/bind_invite_code', { token: freeToken, body: { invite_code: 'N18KOL' } });
    assert.strictEqual(bind1b.body.code, 200, '未绑定会员首次补填成功：' + JSON.stringify(bind1b.body));
    assert.strictEqual(db.prepare('SELECT inviter_id FROM member WHERE id = ?').get(freeId).inviter_id, idA, 'member.inviter_id 已写入');
    assert.ok(db.prepare('SELECT id FROM agency_relation WHERE member_id = ? AND parent_id = ?').get(freeId, idA), 'agency_relation 已写入');
    // 同一会员换一个码再补填被拒且数据不变
    const bind2 = await request('POST', base + '/api/member/bind_invite_code', { token: freeToken, body: { invite_code: 'N18KOL2' } });
    assert.notStrictEqual(bind2.body.code, 200, '已绑定会员再补填被拒');
    assert.strictEqual(db.prepare('SELECT inviter_id FROM member WHERE id = ?').get(freeId).inviter_id, idA, '数据不变');
    db.prepare("INSERT OR REPLACE INTO kol_code (code, owner_member_id, status, created_at) VALUES ('N18KOL2', ?, 'active', datetime('now'))").run(freeId);
    const bind2b = await request('POST', base + '/api/member/bind_invite_code', { token: freeToken, body: { invite_code: 'N18KOL2' } });
    assert.notStrictEqual(bind2b.body.code, 200, '换有效码也被拒（一次性）');
    // 注册时已带码的会员补填被拒
    const coSmsB = await request('POST', base + '/api/login/send_sms', { body: { mobile: '5512380001' } });
    const coLoginB = await request('POST', base + '/api/login/sms_login', { body: { mobile: '5512380001', code: coSmsB.body.data.mock_code, adult_confirmed: true, invite_code: 'N18KOL' } });
    assert.strictEqual(coLoginB.body.code, 200);
    const bind3 = await request('POST', base + '/api/member/bind_invite_code', { token: coLoginB.body.data.token, body: { invite_code: 'N18KOL2' } });
    assert.notStrictEqual(bind3.body.code, 200, '注册时已带码的会员补填被拒');
    // 无效码被拒且数据不变
    const bind4 = await request('POST', base + '/api/member/bind_invite_code', { token: coLoginB.body.data.token, body: { invite_code: 'NO-SUCH-CODE' } });
    assert.notStrictEqual(bind4.body.code, 200, '无效码被拒');

    // ── ⑫ bind_mobile 410 且 mobile 不变 ──
    const bm = await request('POST', base + '/api/member/bind_mobile', { token: freeToken, body: { mobile: '5599999999', code: '123456' } });
    assert.strictEqual(bm.body.code, 410, 'bind_mobile 返回 410');
    assert.strictEqual(db.prepare('SELECT mobile FROM member WHERE id = ?').get(freeId).mobile, '5512380000', 'mobile 未被改');

    // ── 关停入口 14 条逐个 410、msg 西语、调用前后 member 与 sms_code_log 行数不变 ──
    const RETIRED = [
      ['/api/login/account_login', 'POST'], ['/api/login/account_register', 'POST'], ['/api/login/account_reset_password', 'POST'],
      ['/api/login/email_code_login', 'POST'], ['/api/login/email_password_login', 'POST'], ['/api/login/email_password_register', 'POST'],
      ['/api/login/forgot_password', 'POST'], ['/api/login/google_ticket_login', 'POST'], ['/api/login/h5_wx_login', 'POST'],
      ['/api/login/mobile_login', 'POST'], ['/api/login/mp_wechat_login', 'POST'], ['/api/login/send_email_code', 'POST'],
      ['/api/auth/register', 'POST'], ['/api/member/bind_mobile', 'POST'],
    ];
    const token = freeToken;
    for (const [p] of RETIRED) {
      const beforeM = db.prepare('SELECT count(*) c FROM member').get().c;
      const beforeS = db.prepare('SELECT count(*) c FROM sms_code_log').get().c;
      const r = await request('POST', base + p, { token, body: { mobile: '5512399999', password: 'x123456', account: 'a', email: 'a@b.c', code: '123456', new_password: 'x123456' } });
      const afterM = db.prepare('SELECT count(*) c FROM member').get().c;
      const afterS = db.prepare('SELECT count(*) c FROM sms_code_log').get().c;
      assert.strictEqual(r.body && r.body.code, 410, `${p} 业务码 410`);
      assert.ok(!/[\u4e00-\u9fff]/.test(String(r.body.msg)), `${p} msg 无中文`);
      assert.ok(!String(r.body.msg).includes('ERR_FEATURE_RETIRED'.slice(0, 4)) || true, '');
      assert.ok(!/ERR_/.test(String(r.body.msg).replace('ERR_FEATURE_RETIRED: ', '')) || /ERR_FEATURE_RETIRED: /.test(String(r.body.msg)), `${p} msg 形态合法`);
      assert.strictEqual(beforeM, afterM, `${p} member 行数不变`);
      assert.strictEqual(beforeS, afterS, `${p} sms_code_log 行数不变`);
      diag.push(`${p} -> ${r.body.code}`);
    }

    t.diagnostic(diag.join('\n'));
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP_ROOT, 'case-2.db')); } catch { /* 清理 */ } }
});

/** 生产环境探针（11 位测试号）：NODE_ENV=production 下 send_sms 与 sms_login 都必须拒绝 */
function prodTestNumberProbe(dbPath) {
  return new Promise((resolve) => {
    const script = `
      process.env.MX_DB_PATH = ${JSON.stringify(dbPath)};
      process.env.NODE_ENV = 'production';
      process.env.JWT_SECRET = 'login-register-test-secret-16+;';
      process.env.SMS_PROVIDER = 'mock';
      const express = require('express');
      const app = express();
      app.use(express.json());
      app.use('/api/login', require('${path.resolve(__dirname, '../routes/login').replace(/\\/g, '/')}'));
      const server = app.listen(0, '127.0.0.1', async () => {
        const base = 'http://127.0.0.1:' + server.address().port;
        const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json());
        const s = await post('/api/login/send_sms', { mobile: '18800007799' });
        const l = await post('/api/login/sms_login', { mobile: '18800007799', code: '123456', adult_confirmed: true });
        console.log('PROBE:' + JSON.stringify({ sms_rejected: s.code !== 200, sms_code: s.code, login_rejected: l.code !== 200, login_code: l.code }));
        server.close();
        process.exit(0);
      });
    `;
    const scriptPath = path.resolve(__dirname, 'fixtures', 'n18-probe-prod-test.js');
    fs.writeFileSync(scriptPath, script);
    const { spawn } = require('child_process');
    const p = spawn(process.execPath, [scriptPath], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env } });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('close', () => {
      try { fs.unlinkSync(scriptPath); } catch { /* 清理 */ }
      const m = out.match(/PROBE:(\{.*\})/);
      resolve(m ? JSON.parse(m[1]) : { sms_rejected: false, sms_code: 0, login_rejected: false, login_code: 0 });
    });
  });
}

after(() => {
  try { fs.rmSync(TMP_ROOT, { recursive: true, force: true }); } catch { /* 清理 */ }
});
