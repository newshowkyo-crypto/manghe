// e2e 全链路冒烟（任务卡 J33 / W5）：自含——起服务→造数→断言→报告→杀进程
// 用法：node scripts/e2e-smoke.js（须先 export MX_DB_PATH=…/loopj-e2e.db 测试库；跑前无残留 node 进程/fixture）
require('./lib/require-db-path')('MX_DB_PATH'); // G-90：不设默认库路径，未显式指定即报错退出
require('../lib/prod-db-guard').guard(require('../lib/db').getDB(), 'e2e-smoke'); // I02：主库保护
const { spawn } = require('child_process');
const path = require('path');
const crypto = require('crypto');

const BASE = 'http://localhost:3000';
const results = [];
let serverProc = null;

function assert(name, cond, detail) {
  results.push({ name, pass: !!cond, detail: detail || '' });
  console.log((cond ? '✔' : '✘') + ' ' + name + (cond ? '' : '  → ' + (detail || '')));
  return cond;
}

async function api(method, path, body, token, extraHeaders = {}) {
  const headers = { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', ...extraHeaders };
  if (token) headers.Authorization = 'Bearer ' + token;
  const resp = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const text = await resp.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = null; }
  return { status: resp.status, location: resp.headers.get('location'), body: json, text };
}

function hmac(body) {
  return crypto.createHmac('sha256', process.env.MX_PSP_SECRET || 'dev-mx-psp-secret').update(body).digest('hex');
}

async function waitForHealth(timeoutMs = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(BASE + '/health', { headers: { Origin: 'http://localhost:5173' } });
      if (r.ok) return true;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 800));
  }
  return false;
}

async function main() {
  // O07：seed 前置自备——MX_DB_PATH 指向的库必须先跑过 init-mx-db --dev-fixtures（12 盒在售+夹具），
  // 否则服务起来后 fair/list 无在售盒子、track_settings 缺 region_policy 行，e2e 全链假失败。
  // 幂等：库已 seed 过时 init-mx-db 台账跳过，重复执行无害。生产形态（无盒子在售）不算阻塞——
  // dev-fixtures 在生产被 init-mx-db 自身拒绝，这里的 seed 只在测试库生效。
  {
    const { execFileSync } = require('child_process');
    console.log('[e2e] 0. 前置 seed（init-mx-db --dev-fixtures 幂等）…');
    try {
      execFileSync(process.execPath, ['scripts/init-mx-db.js', '--dev-fixtures'], { cwd: path.dirname(__dirname), stdio: 'pipe', env: process.env, timeout: 180000 });
    } catch (e) {
      const tail = String(e.stderr || e.stdout || '').split('\n').filter(Boolean).slice(-3).join(' | ');
      console.error('[e2e] FATAL: 前置 seed 失败（blocked）——init-mx-db --dev-fixtures 非零: ' + tail);
      assert('seed 前置', false, 'init-mx-db --dev-fixtures 失败: ' + tail.slice(0, 120));
      return finish();
    }
  }
  console.log('[e2e] 启动 API（MX 独立库）…');
  serverProc = spawn('node', ['index.js'], { cwd: path.dirname(__dirname), stdio: 'ignore', env: process.env });
  const up = await waitForHealth();
  if (!up) { assert('服务启动', false, 'health 30s 未就绪'); return finish(); }
  assert('0 服务启动', true);

  const stamp = Date.now().toString(36);
  const mobile = '18' + String(Date.now()).slice(-9); // 毫秒唯一

  // ---- 1 归因链 ----
  const slug = 'e2e' + stamp.slice(-5);
  await api('POST', '/admin/track/links', null, null).catch(() => {});
  // 直接插入短链（匿名注册前管理面不可用；用库直写受控夹具）
  const { getDB } = require('../lib/db');
  const db = getDB();
  // E11：多国开放名单夹具（CO/CL/PE 开放；BR/AR 代码级硬拦不受影响）
  db.prepare("INSERT OR REPLACE INTO track_settings (key, value, updated_at) VALUES ('region_policy', '{\"maintenance\":[],\"open\":[\"MX\",\"CO\",\"CL\",\"PE\"]}', datetime('now'))").run();
  db.prepare("INSERT OR IGNORE INTO track_link (slug, target_url, label, channel, status) VALUES (?, 'http://localhost:5173/main/home', 'e2e', 'tiktok', 'active')").run(slug);
  const click302 = await api('GET', `/s/${slug}?ttclid=E2E-TTCLID-1&ref_code=E2EKOL&extra=keep`, null, null);
  assert('1 归因链 302+透传', click302.status === 302 && click302.location.includes('ttclid=E2E-TTCLID-1') && click302.location.includes('ref_code=E2EKOL'), click302.location || '');
  const attr = db.prepare("SELECT * FROM attribution WHERE ttclid = 'E2E-TTCLID-1' ORDER BY id DESC LIMIT 1").get();
  assert('1 归因落库', !!attr && attr.ref_code === 'E2EKOL' && attr.landing === 'short_link', JSON.stringify(attr && { landing: attr.landing, ttclid: attr.ttclid }));

  // ---- 2 商店壳 + storeclick ----
  const sc = await api('GET', '/api/track/storeclick?v=a&ttclid=E2E-STORE-1&utm_source=popads', null, null);
  const clickId = sc.location && (sc.location.match(/click_id=([^&]+)/) || [])[1];
  assert('2 storeclick 签发+302', sc.status === 302 && !!clickId, sc.location || '');
  const storeAttr = db.prepare("SELECT * FROM attribution WHERE landing = 'store_click' ORDER BY id DESC LIMIT 1").get();
  assert('2 store 归因', !!storeAttr && storeAttr.landing === 'store_click', '');

  // ---- 2.5 上级会员（真裂变链；N18：验证码登录即注册） ----
  const upMobile = '18' + String(Date.now() + 7).slice(-9); // 毫秒唯一+7ms
  const upSms = await api('POST', '/api/login/send_sms', { mobile: upMobile });
  const upReg = await api('POST', '/api/login/sms_login', { mobile: upMobile, code: upSms.body.data.mock_code, adult_confirmed: true, click_id: clickId });
  const upToken = upReg.body.data.token;
  const upInfo = await api('GET', '/api/member/info', null, upToken);
  const upInvite = (upInfo.body.data && upInfo.body.data.invite_code) || db.prepare('SELECT invite_code FROM member WHERE mobile = ?').get(upMobile).invite_code;

  // ---- 3 注册（18+ 门 + welcome 奖；N18：验证码登录即注册） ----
  const regNoAdult = await api('POST', '/api/login/send_sms', { mobile });
  const regNoAdultLogin = await api('POST', '/api/login/sms_login', { mobile, code: regNoAdult.body.data.mock_code });
  assert('3 18+ 门拦截', regNoAdultLogin.body.code === 422, JSON.stringify(regNoAdultLogin.body).slice(0, 80));
  const reg = await api('POST', '/api/login/sms_login', { mobile, code: regNoAdult.body.data.mock_code, adult_confirmed: true, invite_code: upInvite, click_id: clickId });
  const token = reg.body.data && reg.body.data.token;
  assert('3 注册成功', reg.body.code === 200 && !!token, JSON.stringify(reg.body).slice(0, 80));
  const wallet0 = await api('GET', '/api/member/wallet', null, token);
  assert('3 welcome 奖入 balance', wallet0.body.data.balance === 2000 && wallet0.body.data.prize_cash === 0, JSON.stringify(wallet0.body.data));
  // 归因绑定
  const attrBound = db.prepare('SELECT member_id FROM attribution WHERE click_id = ?').get(clickId);
  assert('3 归因绑定 member', attrBound && attrBound.member_id > 0, JSON.stringify(attrBound));

  // ---- 4 充值（幂等 + 赠送 + 佣金） ----
  const quote = await api('POST', '/api/pay/mx/deposit_quote', { channel: 'spei', amount_mx: 100000 }, token);
  assert('4 充值单创建', quote.body.code === 200 && !!quote.body.data.pay_id, JSON.stringify(quote.body).slice(0, 80));
  const payId = quote.body.data.pay_id;
  const cbPayload = JSON.stringify({ pay_id: payId, provider_txn_id: 'E2E-TXN-' + stamp, status: 'paid', amount: 100000, simulated: 1 });
  const cb1 = await fetch(BASE + '/api/callback/mxpsp', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Signature': hmac(cbPayload), Origin: 'http://localhost:5173' }, body: cbPayload });
  const cb1j = await cb1.json();
  const cb2 = await fetch(BASE + '/api/callback/mxpsp', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Signature': hmac(cbPayload), Origin: 'http://localhost:5173' }, body: cbPayload });
  const cb2j = await cb2.json();
  assert('4 回调幂等（重放 dup）', cb1j.data && cb1j.data.status === 'paid' && cb2j.data && cb2j.data.dup === true, JSON.stringify({ cb1: cb1j.data, cb2: cb2j.data }));
  const wallet1 = await api('GET', '/api/member/wallet', null, token);
  // 本金 + 活动赠送（动态读 campaign_reward_log，welcome 含其中）
  const grantedSum = db.prepare("SELECT COALESCE(SUM(amount),0) s FROM campaign_reward_log WHERE member_id = (SELECT id FROM member WHERE mobile = ?) AND amount > 0").get(mobile).s;
  const expectedBal = 100000 + grantedSum;
  assert('4 balance=本金+赠送（动态）', wallet1.body.data.balance === expectedBal, '实=' + wallet1.body.data.balance + ' 期望=' + expectedBal);
  const comm = db.prepare('SELECT count(*) c FROM commission_ledger_mx WHERE from_member_id = (SELECT id FROM member WHERE mobile = ?)').get(mobile).c;
  assert('4 佣金 frozen 生成', comm >= 1, 'rows=' + comm);
  void upToken;
  const telog = db.prepare("SELECT event FROM track_event_log WHERE channel = 'capi' ORDER BY id DESC LIMIT 1").get();
  assert('4 FirstDeposit 事件', telog && telog.event === 'FirstDeposit', JSON.stringify(telog));

  // ---- 5 开盒（公示/开盒/记录） ----
  const box = await api('GET', '/api/fair/box/8009', null, token);
  assert('5 概率公示结构', box.body.code === 200 && box.body.data.items.length > 0 && !!box.body.data.server_seed_hash, '');
  const open = await api('POST', '/api/fair/open', { box_id: 8009, client_seed: 'e2e-seed', count: 10 }, token);
  assert('5 开盒 10 连', open.body.code === 200 && (open.body.data.results || []).length === 10, JSON.stringify(open.body).slice(0, 100));
  const openRecs = db.prepare('SELECT count(*) c FROM fair_open_record').get().c;
  assert('5 fair_open_record 落库', openRecs >= 3, 'rows=' + openRecs);
  const verify = await api('GET', `/api/fair/verify?open_id=${open.body.data.results[0].open_id}`, null, token);
  assert('5 复算 match=true', verify.body.data.match === true, JSON.stringify(verify.body.data).slice(0, 80));
  const foEvent = db.prepare("SELECT value FROM track_event_log WHERE channel = 'capi' AND event = 'FirstOpen' ORDER BY id DESC LIMIT 1").get();
  assert('5 FirstOpen 主转化事件', !!foEvent, JSON.stringify(foEvent));

  // ---- 6 回购 ----
  const items = await api('GET', '/api/user/prize_items', null, token);
  const firstPrize = (items.body.data.items || [])[0];
  assert('6 prize_items 有货', !!firstPrize, JSON.stringify(items.body.data).slice(0, 80));
  const allItems = (items.body.data.items || []);
  const keepForRedeem = allItems.find((i) => i.fulfill_type === 'digital');
  const recAll = allItems.filter((i) => !keepForRedeem || i.prize_id !== keepForRedeem.prize_id);
  let rec = await api('POST', '/api/recycle', { items: recAll.map((i) => ({ user_goods_id: i.prize_id })) }, token);
  assert('6 回购 prize_cash 增加', rec.body.code === 200 && rec.body.data && rec.body.data.prize_cash_added > 0, 'batch resp: ' + JSON.stringify(rec.body).slice(0, 140));
  const dupTarget = rec.body.data && rec.body.data.lines && rec.body.data.lines[0] ? rec.body.data.lines[0].prize_id : firstPrize.prize_id;
  const recDup = await api('POST', '/api/recycle', { items: [{ user_goods_id: dupTarget }] }, token);
  assert('6 重复回购 409', recDup.body.code === 409, 'dup resp: ' + JSON.stringify(recDup.body).slice(0, 100));
  void rec;

  // ---- 7 提现（首提免手续费 + 状态机） ----
  const wNow = await api('GET', '/api/member/wallet', null, token);
  if (wNow.body.data.prize_cash >= 20000) {
    const clabeBase = '00218000000000000';
    let s = 0; for (let i = 0; i < 17; i++) s += (Number(clabeBase[i]) * [3, 7, 1][i % 3]) % 10;
    const clabe = clabeBase + String((10 - (s % 10)) % 10);
    const co = await api('POST', '/api/user/cashout', { amount_mx: 20000, clabe, clabe_name: 'E2E Tester' }, token);
    assert('7 提现申请 review', co.body.code === 200 && co.body.data.status === 'review' && co.body.data.fee_mx === 0, JSON.stringify(co.body).slice(0, 90));
    // admin 批准 → paid
    const adm = await api('POST', '/admin/login', { username: 'admin', password: 'admin123456' });
    const at = adm.body.data.token;
    const approve = await api('POST', `/admin/cashout/${co.body.data.cashout_id}/approved`, {}, at);
    const paid = await api('POST', `/admin/cashout/${co.body.data.cashout_id}/paid`, {}, at);
    assert('7 状态机 review→approved→paid', approve.body.code === 200 && paid.body.code === 200 && paid.body.data.status === 'paid' && !!paid.body.data.spei_ref, JSON.stringify(paid.body).slice(0, 90));
  } else {
    assert('7 提现跳过（prize_cash 不足 200）', false, 'prize_cash=' + wNow.body.data.prize_cash);
  }

  // ---- 8 履约（数字品 + 发货） ----
  const prizes2 = await api('GET', '/api/user/prize_items', null, token);
  const digital = (prizes2.body.data.items || []).find((i) => i.fulfill_type === 'digital');
  if (digital) {
    const rd = await api('POST', '/api/prize/redeem_digital', { user_goods_id: digital.prize_id }, token);
    assert('8 数字品发码', rd.body.code === 200 && !!rd.body.data.code, JSON.stringify(rd.body).slice(0, 90));
    const rd2 = await api('POST', '/api/prize/redeem_digital', { user_goods_id: digital.prize_id }, token);
    assert('8 重复领取 409', rd2.body.code === 409, JSON.stringify(rd2.body).slice(0, 80));
  } else {
    assert('8 数字品（无库存奖品可发）', true, '本单未抽中数字品——码池单测已覆盖');
  }
  // 发货：需要 stock 奖品 + MX 地址
  const addr = await api('POST', '/api/address/add', { consignee: 'E2E', mobile: '3312345678', province: 'CDMX', city: 'CDMX', district: 'Centro', detail: 'Calle 1', postcode: '06000' }, token);
  const stockPrize = (prizes2.body.data.items || []).find((i) => i.fulfill_type === 'stock');
  if (stockPrize) {
    const sh = await api('POST', '/api/prize/shipping_request', { user_goods_id: stockPrize.prize_id, address_id: addr.body.data.id }, token);
    assert('8 发货面单', sh.body.code === 200 && !!sh.body.data.label_no, JSON.stringify(sh.body).slice(0, 90));
    const track = await api('GET', `/api/prize/shipping/${sh.body.data.shipping_id}/track`, null, token);
    assert('8 轨迹推进', track.body.data.status !== 'queued', JSON.stringify(track.body.data).slice(0, 80));
  } else {
    assert('8 发货（无 stock 奖品）', true, '本单未抽中 stock——J19 单测已覆盖');
  }

  // ---- 9 追踪事件序 + postback mock ----
  const m = db.prepare('SELECT * FROM member WHERE mobile = ?').get(mobile);
  const evSeq = db.prepare("SELECT DISTINCT event FROM track_event_log WHERE channel = 'capi' AND member_id = ?").all(m.id).map((r) => r.event);
  assert('9 事件序 Register/FirstDeposit/FirstOpen', ['Register', 'FirstDeposit', 'FirstOpen'].every((e) => evSeq.includes(e)), JSON.stringify(evSeq));
  // LOOP-K N02：恒真断言改为真实断言——本次会员名下 channel='postback_out' 的行数，
  // 恰等于本次触发的各转化事件（Register、FirstDeposit、FirstOpen）各自命中的出站规则数之和
  //（静态规则按 events 匹配；归因点击带 callback_url 时每事件追加一条动态规则）；
  // 模拟态下这些行 status 全为 'mock'，无命中规则时行数为 0。
  const pbRows = db.prepare("SELECT * FROM track_event_log WHERE channel = 'postback_out' AND member_id = ?").all(m.id);
  const capiSettings = require('../services/capi/index').getSettings(db);
  const pbRules = capiSettings.postback_out || [];
  const attrCb = db.prepare("SELECT callback_url FROM attribution WHERE ttclid = 'E2E-TTCLID-1' ORDER BY id DESC LIMIT 1").get();
  const hasCallback = !!(attrCb && attrCb.callback_url);
  const eventsFired = ['Register', 'FirstDeposit', 'FirstOpen'].filter((e) => evSeq.includes(e));
  const expectedRows = eventsFired.reduce((n, ev) => n + pbRules.filter((r) => !(r.events || []).length || (r.events || []).includes(ev)).length + (hasCallback ? 1 : 0), 0);
  const allMock = pbRows.every((r) => r.status === 'mock');
  assert('9 postback_out mock 日志与出站规则命中一致', pbRows.length === expectedRows && allMock, `rows=${pbRows.length} expected=${expectedRows} rules=${pbRules.length} cb=${hasCallback}`);

  // ---- 10 红线自检：prize_cash 变动仅回收/提现；赠送仅 balance ----
  const pc = m.prize_cash;
  const cashoutSum = db.prepare("SELECT COALESCE(SUM(amount+fee),0) s FROM cashout WHERE member_id = ? AND status IN ('review','approved','paid')").get(m.id).s;
  // N06/G-28(3)：回购入账按回购时实际生效的费率折算（不再按 100% 面值求和）
  const recycled = db.prepare('SELECT value_basis, goods_id FROM prize_record WHERE member_id = ? AND status = 1').all(m.id);
  const recycleSum = recycled.reduce((sum, r) => {
    const bg = db.prepare('SELECT mx_meta FROM blind_box_goods WHERE id = ?').get(r.goods_id);
    let rateBps = 8500;
    try { const mx = JSON.parse((bg && bg.mx_meta) || '{}'); rateBps = Number(mx.cashout_rate_bps) || ({ digital: 9200, dropship: 8500, stock: 8000 })[mx.fulfill_type] || 8500; } catch {}
    return sum + Math.floor((Number(r.value_basis) || 0) * rateBps / 10000);
  }, 0);
  assert('10 资金守恒 prize_cash', pc === recycleSum - cashoutSum, `pc=${pc} rec=${recycleSum} co=${cashoutSum}`);
  const bonusInCash = db.prepare("SELECT count(*) c FROM campaign_reward_log WHERE pool = 'prize_cash' AND config_key NOT IN ('__none__')").get().c;
  assert('10 赠送仅 balance（无活动进 prize_cash）', bonusInCash === 0, 'rows=' + bonusInCash);

  // ---- 11 ROAS 心跳幂等 ----
  const hb = require('../services/capi/roas-heartbeat');
  const sent = await hb.sweep(db);
  const sent2 = await hb.sweep(db);
  assert('11 ROAS 心跳幂等', sent2.filter((s) => s.click_id === clickId).length === 0, JSON.stringify(sent.slice(0, 2)));

  // ---- 13 多国 CO 全链（E11：注册 COP→dLocal 回调入账→开 CO 盒→回收本币） ----
  const dlocalHash = (date) => crypto.createHmac('sha256', 'dev-dlocal-secret').update('||' + date).digest('hex'); // 规范串=login|transKey|date（MOCK 空键）
  const coMobile = '18' + String(Date.now() + 13).slice(-9);
  const coSms = await api('POST', '/api/login/send_sms?ctry=CO', { mobile: coMobile }, null, { 'X-Geo-Country': 'CO' });
  const coReg = await api('POST', '/api/login/sms_login?ctry=CO', { mobile: coMobile, code: coSms.body.data.mock_code, adult_confirmed: true }, null, { 'X-Geo-Country': 'CO' });
  assert('13a CO 注册', coReg.body.code === 200, JSON.stringify(coReg.body).slice(0, 90));
  const coToken = coReg.body.data && coReg.body.data.token;
  const coWallet = await api('GET', '/api/member/wallet', null, coToken);
  assert('13b CO 币种锁定', coWallet.body.data.currency === 'COP' && coWallet.body.data.currency_symbol === 'COP$', JSON.stringify(coWallet.body.data).slice(0, 100));
  const coQuote = await api('POST', '/api/pay/mx/deposit_quote', { channel: 'pse', amount_mx: 64000 }, coToken);
  assert('13c CO quote COP 凭证', coQuote.body.code === 200 && coQuote.body.data.currency === 'COP' && !!coQuote.body.data.redirect_url, JSON.stringify(coQuote.body).slice(0, 120));
  const coPayId = coQuote.body.data.pay_id;
  const coCbBody = JSON.stringify({ order_id: coPayId, payment_id: 'E2E-DL-' + stamp, status: 'PAID', currency: 'COP', amount: 64000 });
  const coDate1 = String(Date.now());
  const coCb1 = await fetch(BASE + '/api/callback/dlocal', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-date': coDate1, 'x-hash': dlocalHash(coDate1), Origin: 'http://localhost:5173' }, body: coCbBody });
  const coCb1j = await coCb1.json();
  assert('13d dLocal 回调入账 COP', coCb1j.code === 200 && coCb1j.data.credited === 64000, JSON.stringify(coCb1j).slice(0, 120));
  const coDate2 = String(Date.now());
  const coCb2 = await fetch(BASE + '/api/callback/dlocal', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-date': coDate2, 'x-hash': dlocalHash(coDate2), Origin: 'http://localhost:5173' }, body: coCbBody });
  const coCb2j = await coCb2.json();
  assert('13e 幂等 dup', coCb2j.data && coCb2j.data.dup === true, JSON.stringify(coCb2j).slice(0, 80));
  const coWallet2 = await api('GET', '/api/member/wallet', null, coToken);
  // 到账断言：welcome 2000 + 充值 64000 必到账；超出部分=onboarding/welcome stack 层叠奖励（无 reward_log 的 wallet.credit，容忍）
  assert('13f CO 余额到账（≥welcome+充值）', coWallet2.body.data.balance >= 2000 + 64000 && Number.isInteger(coWallet2.body.data.balance), `余额=${coWallet2.body.data.balance}（COP minor；含 welcome stack 层叠）`);
  const coOpen = await api('POST', '/api/fair/open', { box_id: 8001, client_seed: 'co-seed-e2e', count: 1 }, coToken);
  assert('13g CO 开盒国别价', coOpen.body.code === 200 && coOpen.body.data.spent === 64000, JSON.stringify(coOpen.body).slice(0, 120));
  const coPrize = db.prepare("SELECT value_basis FROM prize_record WHERE member_id = ? ORDER BY id DESC LIMIT 1").get(coReg.body.data.id || 0);
  void coPrize;
  const coItems = await api('GET', '/api/user/prize_items', null, coToken);
  const coFirst = (coItems.body.data.items || [])[0];
  assert('13h CO 奖品在库', !!coFirst, JSON.stringify(coItems.body).slice(0, 90));
  const coRec = await api('POST', '/api/recycle', { items: [{ user_goods_id: coFirst.prize_id }] }, coToken);
  assert('13i CO 回收本币 prize_cash', coRec.body.code === 200 && coRec.body.data.prize_cash_added > 0, JSON.stringify(coRec.body).slice(0, 120));

  // ---- 12 旧开盒路径已关停（LOOP-K N02）----
  const oldOpenRoute = await api('POST', '/api/blind_box/open', { box_id: 8009 }, token);
  assert('12 旧开盒路径已关停', oldOpenRoute.body && oldOpenRoute.body.code === 410, `旧路由响应 code=${oldOpenRoute.body ? oldOpenRoute.body.code : 'n/a'}（应为 410）`);

  return finish();
}

function finish() {
  const pass = results.filter((r) => r.pass).length;
  console.log(`\n[e2e] 结果: ${pass}/${results.length} PASS`);
  const fs = require('fs');
  // R19：证据落点 E2E_OUT 可覆盖（默认 docs 契约不变）——测试运行可指 temp 避免污染 docs 工作区
  fs.writeFileSync(process.env.E2E_OUT || path.join(__dirname, '../../../../docs/reports/e2e-smoke.txt'),
    `# e2e-smoke ${new Date().toISOString()}\n` + results.map((r) => (r.pass ? 'PASS' : 'FAIL') + ' ' + r.name + (r.detail ? ' — ' + r.detail : '')).join('\n'));
  if (serverProc) { try { serverProc.kill(); } catch { /* ignore */ } }
  cleanupOrphanListeners();
  process.exit(results.every((r) => r.pass) ? 0 : 1);
}

// L02 前安全修复（原 L10 第 1 项提前）：全局 taskkill /IM node.exe 会整机杀 node，
// 本机另有 Tabbit/WorkBuddy/Codex 等第三方 node 进程。改为只清理 3000/5173 端口上
// 非本进程的残留监听者（e2e 自身 server 已由 serverProc.kill() 结束；残留=崩溃孤儿）。
function cleanupOrphanListeners() {
  const { execSync } = require('child_process');
  let out = '';
  try {
    if (process.platform === 'win32') {
      out = execSync('netstat -ano -p tcp', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    } else {
      // N13：POSIX 用 ss（netstat 可能不存在）；输出行形态不同，直接按端口 grep PID 列
      out = execSync('ss -ltnp 2>/dev/null || true', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      const pids = new Set();
      for (const line of out.split('\n')) {
        if (/:(3000|5173)\s/.test(line)) {
          for (const m of line.matchAll(/pid=(\d+)/g)) if (Number(m[1]) !== process.pid) pids.add(Number(m[1]));
        }
      }
      for (const pid of pids) {
        try { process.kill(pid); console.log(`[e2e] 清理残留监听进程 pid=${pid}`); } catch { /* 已退出 */ }
      }
      return;
    }
  } catch { return; }
  const pids = new Set();
  for (const line of out.split('\n')) {
    const m = line.match(/\sTCP\s+\S+:(3000|5173)\s+\S+\s+LISTENING\s+(\d+)\s*$/i);
    if (m && Number(m[2]) !== process.pid) pids.add(Number(m[2]));
  }
  for (const pid of pids) {
    try { process.kill(pid); console.log(`[e2e] 清理残留监听进程 pid=${pid}`); } catch { /* 已退出 */ }
  }
}

main().catch((e) => { console.error('[e2e] FATAL', e.message); assert('FATAL', false, e.message); finish(); });
