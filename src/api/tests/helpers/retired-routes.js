/**
 * 退役接口清单 + 真实挂载支架 + assertRetired（LOOP-K N01 建立，N02/N04/N06 复用）
 *
 * ① RETIRED_ROUTES：按卡号分组的「方法 + 完整路径」清单（唯一的集中常量，N06 的红线 3 断言也读它）。
 * ② startApp()：按 src/api/index.js 里 app.use(...) 的源码还原挂载——前缀与会员鉴权中间件
 *    都从源码提取求值，不手工抄写；在 127.0.0.1 随机端口起应用。夹具库：schema.sql + 全部
 *    .js 迁移（003–027），测试会员的四个冻结字段与 balance_mx / prize_cash 给非零初值。
 * ③ assertRetired(t, entries, { token })：逐条发真实 HTTP 请求，断言业务码 410、msg 以
 *    ERR_FEATURE_RETIRED 开头，并比对请求前后库内全部用户表（sqlite_master 枚举）的整表快照。
 * ④ signMember / signAdmin：按真实鉴权中间件的校验字段签发令牌（id / role / group_id / auth_state）。
 */
const path = require('path');
const fs = require('fs');
const express = require('express');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const API_DIR = path.resolve(__dirname, '../..');
const ROOT = path.resolve(API_DIR, '..', '..');

// ───────────────────── ① 清单常量 ─────────────────────
const RETIRED_ROUTES = {
  // N01：上游提现链路 9 条 + 佣金台账 6 条（/api/order 与 /api/exchange 两个前缀各一条）
  N01: [
    { method: 'POST', path: '/api/member/withdrawal' },
    { method: 'POST', path: '/api/order/withdraw' },
    { method: 'POST', path: '/api/exchange/withdraw' },
    { method: 'GET', path: '/api/member/withdrawal_banks' },
    { method: 'GET', path: '/api/member/withdrawal_log' },
    { method: 'GET', path: '/api/order/list' },
    { method: 'GET', path: '/api/exchange/list' },
    { method: 'GET', path: '/api/common/get_config/withdrawal' },
    { method: 'GET', path: '/api/common/get_sys_bank' },
    { method: 'POST', path: '/api/order/commission/accrue' },
    { method: 'GET', path: '/api/order/commission/list' },
    { method: 'POST', path: '/api/order/commission/settle' },
    { method: 'POST', path: '/api/exchange/commission/accrue' },
    { method: 'GET', path: '/api/exchange/commission/list' },
    { method: 'POST', path: '/api/exchange/commission/settle' },
  ],
  // N02：冻结字段写入源 17 条 + 旧开盒/锁箱/排队/爬塔 9 条（恒 410，G-91 例外）；后台两条在测试内单测
  N02: [
    { method: 'POST', path: '/api/member/qiandao' },
    { method: 'GET', path: '/api/member/get_qiandao_set_list' },
    { method: 'POST', path: '/api/task/receive' },
    { method: 'POST', path: '/api/order/task/receive' },
    { method: 'POST', path: '/api/exchange/task/receive' },
    { method: 'POST', path: '/api/order/exchange/create' },
    { method: 'POST', path: '/api/exchange/exchange/create' },
    { method: 'POST', path: '/api/member/cdkey' },
    { method: 'POST', path: '/api/red_packet/use_code' },
    { method: 'POST', path: '/api/red_packet/claim' },
    { method: 'POST', path: '/api/order/create' },
    { method: 'POST', path: '/api/order/draw' },
    { method: 'POST', path: '/api/blind_box/open' },
    { method: 'POST', path: '/api/prizeRecord/advanced_exchange' },
    { method: 'POST', path: '/api/prize_record/advanced_exchange' },
    { method: 'POST', path: '/api/integral_points_coupon/exchange' },
    { method: 'POST', path: '/api/integral_points_goods/exchange_goods' },
    { method: 'POST', path: '/api/blind_box/lock_box' },
    { method: 'POST', path: '/api/blind_box/unlock_box' },
    { method: 'GET', path: '/api/blind_box/join_queue' },
    { method: 'POST', path: '/api/blind_box/join_queue' },
    { method: 'GET', path: '/api/blind_box/cancel_queue' },
    { method: 'POST', path: '/api/blind_box/cancel_queue' },
    { method: 'GET', path: '/api/blind_box/get_queue_status' },
    { method: 'POST', path: '/api/blind_box/get_queue_status' },
    { method: 'POST', path: '/api/common/tower_challenge' },
  ],
  // N04：原商城资金类 3 + 履约类 16 + 商城订单查询与发货报价 6 + 仓库页上游入口 19
  N04: [
    {
      "method": "POST",
      "path": "/api/pay/quote_goods"
    },
    {
      "method": "POST",
      "path": "/api/pay/buy_goods_to_warehouse"
    },
    {
      "method": "POST",
      "path": "/api/pay/go_goods_pay"
    },
    {
      "method": "POST",
      "path": "/api/order/cancel/NO1"
    },
    {
      "method": "POST",
      "path": "/api/exchange/cancel/NO1"
    },
    {
      "method": "POST",
      "path": "/api/order/ship/S1"
    },
    {
      "method": "POST",
      "path": "/api/exchange/ship/S1"
    },
    {
      "method": "POST",
      "path": "/api/order/confirm_receipt"
    },
    {
      "method": "POST",
      "path": "/api/exchange/confirm_receipt"
    },
    {
      "method": "POST",
      "path": "/api/order/aftersale/apply"
    },
    {
      "method": "POST",
      "path": "/api/exchange/aftersale/apply"
    },
    {
      "method": "GET",
      "path": "/api/order/aftersale/list"
    },
    {
      "method": "GET",
      "path": "/api/exchange/aftersale/list"
    },
    {
      "method": "GET",
      "path": "/api/order/refund/list"
    },
    {
      "method": "GET",
      "path": "/api/exchange/refund/list"
    },
    {
      "method": "POST",
      "path": "/api/order/aftersale/review"
    },
    {
      "method": "POST",
      "path": "/api/exchange/aftersale/review"
    },
    {
      "method": "POST",
      "path": "/api/order/refund/callback"
    },
    {
      "method": "POST",
      "path": "/api/exchange/refund/callback"
    },
    {
      "method": "GET",
      "path": "/api/order/get_goods_order"
    },
    {
      "method": "GET",
      "path": "/api/exchange/get_goods_order"
    },
    {
      "method": "GET",
      "path": "/api/order/get_goods_order_info"
    },
    {
      "method": "GET",
      "path": "/api/exchange/get_goods_order_info"
    },
    {
      "method": "GET",
      "path": "/api/order/get_apply_deliver_price"
    },
    {
      "method": "GET",
      "path": "/api/exchange/get_apply_deliver_price"
    },
    {
      "method": "POST",
      "path": "/api/order/prize_exchange"
    },
    {
      "method": "POST",
      "path": "/api/order/apply_deliver"
    },
    {
      "method": "POST",
      "path": "/api/exchange/apply_deliver"
    },
    {
      "method": "POST",
      "path": "/api/prize_record/apply_deliver"
    },
    {
      "method": "POST",
      "path": "/api/prizeRecord/apply_deliver"
    },
    {
      "method": "POST",
      "path": "/api/order/prize_give"
    },
    {
      "method": "POST",
      "path": "/api/exchange/prize_give"
    },
    {
      "method": "POST",
      "path": "/api/prize_record/prize_give"
    },
    {
      "method": "POST",
      "path": "/api/prizeRecord/prize_give"
    },
    {
      "method": "GET",
      "path": "/api/order/prize_give_log"
    },
    {
      "method": "GET",
      "path": "/api/exchange/prize_give_log"
    },
    {
      "method": "GET",
      "path": "/api/prize_record/prize_give_log"
    },
    {
      "method": "GET",
      "path": "/api/prizeRecord/prize_give_log"
    },
    {
      "method": "POST",
      "path": "/api/order/prize_safe_box"
    },
    {
      "method": "POST",
      "path": "/api/exchange/prize_safe_box"
    },
    {
      "method": "POST",
      "path": "/api/prize_record/move_to_safe_box"
    },
    {
      "method": "POST",
      "path": "/api/prizeRecord/move_to_safe_box"
    },
    {
      "method": "POST",
      "path": "/api/prize_record/move_out_safe_box"
    },
    {
      "method": "POST",
      "path": "/api/prizeRecord/move_out_safe_box"
    }
  ],
  // N22：上游账户功能（旧余额流水读口 ×4、年龄确认 ×1、消息中心 ×1、资料/优惠券/团队 ×3、任务中心 ×1、积分商城读口 ×5、VIP 等级 ×2）
  N22: [
    { method: 'GET', path: '/api/member/money_log' }, // member.js 与 member-ext.js 两处定义同一路径（一清单条目，测试双验）
    { method: 'GET', path: '/api/member/balance_records' },
    { method: 'GET', path: '/api/member/get_day_money' },
    { method: 'POST', path: '/api/compliance/age_confirm' },
    { method: 'GET', path: '/api/member/message/list' },
    { method: 'GET', path: '/api/member/get_user_info' },
    { method: 'POST', path: '/api/member/change_info' },
    { method: 'GET', path: '/api/member/get_my_coupon' },
    { method: 'GET', path: '/api/member/get_my_team' },
    { method: 'GET', path: '/api/task/center' },
    { method: 'GET', path: '/api/integral_points_goods/get_categories' },
    { method: 'GET', path: '/api/integral_points_goods/goods_list' },
    { method: 'GET', path: '/api/integral_points_goods/goods_detail' },
    { method: 'GET', path: '/api/integral_points_coupon/detail' },
    { method: 'GET', path: '/api/integral_points_coupon/index' },
    { method: 'GET', path: '/api/common/get_member_level' },
    { method: 'GET', path: '/api/common/get_member_consumption_level' },
  ],
};

// ───────────────────── ② 支架 ─────────────────────

/** 挂载语句提取：找到每个 app.use( 后做括号配平（带字符串/注释感知），取到语句末尾的 ; */
function extractAppUseStatements(source) {
  const out = [];
  let i = source.indexOf('app.use(');
  while (i !== -1) {
    let j = i + 'app.use'.length; // 指向 '('
    let depth = 0;
    let strCh = null;
    let comment = null;
    for (; j < source.length; j++) {
      const c = source[j];
      const n = source[j + 1];
      if (comment === '//') { if (c === '\n') comment = null; continue; }
      if (comment === '/*') { if (c === '*' && n === '/') { comment = null; j++; } continue; }
      if (strCh) { if (c === '\\') { j++; continue; } if (c === strCh) strCh = null; continue; }
      if (c === '/' && n === '/') { comment = '//'; j++; continue; }
      if (c === '/' && n === '*') { comment = '/*'; j++; continue; }
      if (c === '"' || c === "'" || c === '`') { strCh = c; continue; }
      if (c === '(') depth++;
      else if (c === ')') { depth--; if (depth === 0) break; }
    }
    const end = source.indexOf(';', j);
    if (end === -1) break;
    out.push(source.slice(i, end + 1));
    i = source.indexOf('app.use(', end);
  }
  return out;
}

/** index.js 里 app.use 求值时引用的自由变量（CORS 配置与目录为等价桩；挂载前缀与中间件取自源码） */
function makeSandbox() {
  const security = require(path.join(API_DIR, 'lib/security'));
  return {
    require: (spec) => ((spec.startsWith('./') || spec.startsWith('../')) ? require(path.resolve(API_DIR, spec)) : require(spec)),
    express,
    path: require('path'),
    cors: require('cors'),
    authMiddleware: require(path.join(API_DIR, 'middleware/auth')),
    setSecurityHeaders: security.setSecurityHeaders,
    createRateLimiter: security.createRateLimiter,
    sanitizeError: security.sanitizeError,
    isProd: false,
    rateLimitMax: 1000, // 与 index.js 的开发环境取值一致
    rateLimitWindow: 60000, // L14：index.js 限流参数化后新增的自由变量
    TRUST_PROXY_HOPS: 0, // L13：trust proxy 求值变量（沙箱缺省不信任代理链）
    SERVER_TO_SERVER_PREFIXES: ['/api/callback/', '/s2s/'],
    allowedOrigins: ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:5174', 'http://127.0.0.1:5174', 'http://localhost:3000', 'http://127.0.0.1:3000'],
    allowAnyOrigin: false,
    allowNoOrigin: true,
    corsDecision: require(path.join(API_DIR, 'lib/prod-startup-check')).corsDecision, // N55：index.js CORS 段经此纯函数判定（缺它则所有请求 500，探测超时）
    ASSETS_DIR: path.join(ROOT, 'assets'),
    UPLOADS_DIR: process.env.UPLOAD_DIR || path.join(ROOT, 'uploads'),
    mxCallback: require(path.join(API_DIR, 'routes/callback-mx')),
  };
}

/** 夹具库：schema.sql + 全部 .js 迁移 + 测试会员 / 管理员；返回句柄供快照用 */
function buildFixtureDb(dbPath) {
  process.env.MX_DB_PATH = dbPath;
  // lib/db 在模块加载时缓存 dbPath，且 middleware/auth、各路由都持有它的引用——
  // 换库必须清掉整个 API 目录的 require 缓存重载（同进程多次 startApp 的坑，fund-redline 实测）
  {
    try { require(path.join(API_DIR, 'lib/db')).close(); } catch { /* 未开 */ }
    const runtimeDirs = ['lib', 'middleware', 'routes', 'services', 'config'].map((d) => path.resolve(API_DIR, d) + path.sep);
    for (const k of Object.keys(require.cache)) {
      if (!k.includes('node_modules') && runtimeDirs.some((d) => k.startsWith(d))) delete require.cache[k];
    }
  }
  try { fs.unlinkSync(dbPath); } catch { /* 首次 */ }
  try { fs.unlinkSync(dbPath + '-wal'); } catch { /* 无 wal */ }
  try { fs.unlinkSync(dbPath + '-shm'); } catch { /* 无 shm */ }
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'retired-routes-test-secret';
  const dbmod = require(path.join(API_DIR, 'lib/db'));
  const db = dbmod.getDB();
  dbmod.init(); // schema.sql（member 表不存在时执行）
  const migrations = fs.readdirSync(path.join(API_DIR, 'migrations')).filter((f) => /^\d{3}_.*\.js$/.test(f)).sort();
  for (const f of migrations) require(path.join(API_DIR, 'migrations', f))(db);
  // .sql 迁移里只缺资金幂等表（rollback.sql 是回滚脚本、002_mysql.sql 是上游 MySQL 变换，都不在此应用）
  db.exec(fs.readFileSync(path.join(API_DIR, 'migrations', '001_funds_idempotency.sql'), 'utf8'));
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (1, 'super', '[\"*\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, group_id, status) VALUES (1, 'root', 'x', 1, 1)").run();
  db.prepare(`INSERT INTO member (id, mobile, password, balance, freeze_balance, integral, commission_income, balance_mx, prize_cash, status, currency_code)
              VALUES (9001, '18800000001', 'x', 111, 222, 333, 444, 55500, 66600, 1, 'MXN')`).run();
  return db;
}

/** 起 app：还原挂载 + 临时端口。返回 { server, url, db } */
async function startApp({ dbPath } = {}) {
  const db = buildFixtureDb(dbPath);
  require(path.join(API_DIR, 'lib/session-state')).ensureSchema(db); // adminAuth 校验 session_version
  const app = express();
  const sandbox = makeSandbox();
  const source = fs.readFileSync(path.join(API_DIR, 'index.js'), 'utf8');
  const stmts = extractAppUseStatements(source);
  if (stmts.length < 20) throw new Error('index.js 的 app.use 提取异常：仅 ' + stmts.length + ' 条');
  const keys = Object.keys(sandbox);
  const values = keys.map((k) => sandbox[k]);
  // createRateLimiter 等在挂载求值时起的 setInterval 未 unref，会撑住测试进程——收集起来在 stopApp 清理
  const timers = [];
  const origSetInterval = global.setInterval;
  global.setInterval = (...args) => { const t = origSetInterval(...args); timers.push(t); return t; };
  try {
    for (const stmt of stmts) {
      try { new Function(...keys, 'app', '"use strict";\n' + stmt)(...values, app); }
      catch (e) { throw new Error('挂载语句求值失败：' + stmt.slice(0, 140).replace(/\s+/g, ' ') + ' → ' + e.message); }
    }
  } finally {
    global.setInterval = origSetInterval;
  }
  const server = app.listen(0, '127.0.0.1');
  // 全部挂载在 listen 之前同步完成，listening 事件即可读（/health 是 app.get，不在还原范围）
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  const url = `http://127.0.0.1:${server.address().port}`;
  // 可读性探测：打一条公开路由确认整链路通（而非仅端口就绪）
  const t0 = Date.now();
  while (Date.now() - t0 < 15000) {
    try {
      const r = await fetch(url + '/api/fair/list');
      if (r.ok) return { server, url, db, timers };
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('临时应用 15s 未就绪');
}

function stopApp(handle) {
  if (!handle) return Promise.resolve();
  for (const t of handle.timers || []) clearInterval(t);
  return new Promise((resolve) => {
    handle.server.close(() => {
      // 同进程多次 startApp 必须重置 lib/db 单例（否则沿用被删文件的旧连接、夹具表全部失踪）
      try { require(path.join(API_DIR, 'lib/db')).close(); } catch { /* 已关 */ }
      resolve();
    });
    try { handle.server.closeAllConnections(); } catch { /* 旧版本无此方法 */ }
  });
}

// ───────────────────── 令牌 ─────────────────────
function hmacState(kind, record, secret) {
  return crypto.createHmac('sha256', secret).update(`${kind}:${record.id}:${record.password || ''}:${record.session_version || 0}`).digest('hex');
}

/** 会员令牌（与 routes/auth.js 登录签发的字段一致，经 middleware/auth 校验） */
function signMember(memberId, secret) {
  const db = require(path.join(API_DIR, 'lib/db')).getDB();
  const m = db.prepare('SELECT * FROM member WHERE id = ?').get(memberId);
  return jwt.sign({ id: m.id, role: 'member', auth_state: hmacState('member', m, secret) }, secret, { expiresIn: '2h' });
}

/** 后台令牌（与 routes/admin.js 登录签发的字段一致，经 adminAuth 校验；role 存于令牌） */
function signAdmin(adminId, secret) {
  const db = require(path.join(API_DIR, 'lib/db')).getDB();
  const a = db.prepare('SELECT * FROM admin WHERE id = ?').get(adminId);
  return jwt.sign({ id: a.id, username: a.username, role: 'superadmin', group_id: a.group_id, auth_state: hmacState('admin', a, secret) }, secret, { expiresIn: '2h' });
}

// ───────────────────── ③ 快照与断言 ─────────────────────
/** 全部用户表的整表快照（跳过 sqlite_% 与审计表——adminAuth 对被拒请求会追加审计行） */
function snapshotDb(db, { skipAudit = true } = {}) {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name);
  const out = {};
  for (const t of tables) {
    if (skipAudit && t === 'admin_audit_log') continue;
    try {
      out[t] = db.prepare(`SELECT * FROM "${t}"`).all();
    } catch (e) {
      out[t] = { error: e.message };
    }
  }
  return JSON.stringify(out);
}

async function request(method, url, { token, body, headers: extraHeaders } = {}) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json'; // 无此头 express.json 不解析，req.body 会是 undefined
  Object.assign(headers, extraHeaders || {}); // L52：X-Request-Id 等自定义头透传
  const resp = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await resp.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* 非 JSON */ }
  return { status: resp.status, body: json, text };
}

/**
 * 逐条断言退役：真实 HTTP → 业务码 410 + ERR_FEATURE_RETIRED 前缀 + 整库快照不变 + 命中路由（非 404）。
 * 返回诊断行数组（`POST /api/... -> 410`）。
 */
async function assertRetired(t, entries, { base, token, secret } = {}) {
  const db = require(path.join(API_DIR, 'lib/db')).getDB();
  const lines = [];
  for (const { method, path: p } of entries) {
    const before = snapshotDb(db);
    const r = await request(method, base + p, { token, body: method === 'POST' ? { id: 1 } : undefined });
    const after = snapshotDb(db);
    assert410(r, p);
    if (before !== after) throw new Error(`${method} ${p} 改动了数据库（快照不等）`);
    lines.push(`${method} ${p} -> ${r.body.code}`);
    t.diagnostic(`${method} ${p} -> ${r.body.code}`);
  }
  return lines;
}

function assert410(r, p) {
  if (!r.body) throw new Error(`${p} 未返回 JSON：${String(r.text).slice(0, 120)}`);
  if (r.body.code === 404) throw new Error(`${p} 得到 404——挂载还原未命中该路由`);
  if (r.body.code !== 410) throw new Error(`${p} 业务码 ${r.body.code} ≠ 410：${r.body.msg}`);
  if (!String(r.body.msg || '').startsWith('ERR_FEATURE_RETIRED')) throw new Error(`${p} msg 不是 ERR_FEATURE_RETIRED 前缀：${r.body.msg}`);
}

module.exports = { RETIRED_ROUTES, startApp, stopApp, signMember, signAdmin, snapshotDb, request, assertRetired, assert410, API_DIR };
