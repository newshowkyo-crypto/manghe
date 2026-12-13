// N55（G-93/G-78）：生产启动自检 + 跨域判定。
// 自检四项：密钥与配置齐全 / 模拟通道已关闭 / 默认管理员口令已修改 / 数据库不是开发期库。
// 不设逃生门：四项不因任何环境变量放行（ALLOW_MOCK_IN_PROD 不被识别）；需要模拟通道的环境把
// NODE_ENV 设成 production 以外的值——这时不执行自检，启动日志开头打印一行醒目提示。
'use strict';

const TEST_PREFIXES = ['18', '188', '52155']; // 与 lib/prod-db-guard.js 同源（不另写一份）

/** 非生产提示行（可测）：NODE_ENV=production 时返回 null，否则返回醒目提示 */
function nonProdNoticeLine(env) {
  if (env.NODE_ENV === 'production') return null;
  return '=== 非生产模式：未执行生产自检（模拟通道可用；生产环境必须 NODE_ENV=production 且四项自检全过） ===';
}

/**
 * 第 1 项：密钥与配置齐全。返回原因数组（空=过）。
 * @param env 环境变量对象
 * @param db 库连接（用于判定库已初始化：admin/member 表存在）
 */
function checkSecrets(env, db) {
  const reasons = [];
  // JWT_SECRET：沿用 lib/secret.js 的判定（不另写一份）
  try { require('./secret').resolveJwtSecret(); } catch (e) { reasons.push('1.1 JWT_SECRET: ' + e.message.replace('[FATAL] ', '')); }
  // MX_PSP_SECRET：沿用 mock-guard 判定
  if (require('./mock-guard').pspSecretUnsafe()) {
    reasons.push('1.2 MX_PSP_SECRET 未配置/为 dev 默认值/不足 32 位——配置 ≥32 位强随机密钥');
  }
  // L18：统一 env schema（lib/env-schema.js 单一判定源）——必填缺失/格式错/组合缺凭证逐项稳定诊断码
  // 首轮自检也要读取已保存的通道配置，避免重启时又按旧环境变量判定。
  const source = db || (env === process.env && env.MX_DB_PATH && require('fs').existsSync(env.MX_DB_PATH)
    ? require('./db').getDB() : null);
  const schema = require('./env-schema').validateEnv(require('./service-modes').effectiveEnv(source, env));
  const schemaProblems = schema.items.filter((i) => i.diagnostic).map((i) => i.diagnostic)
    .concat(schema.comboIssues.map((c) => c.diagnostic));
  // 1.3/1.4（CORS_ORIGIN/PUBLIC_BASE_URL）保留键名诊断（下方 1.3/1.4 检查保持兼容），schema 其余项追加
  for (const p of schemaProblems) {
    if (p.startsWith('ERR_ENV_FORMAT:CORS_ORIGIN') || p.startsWith('ERR_ENV_MISSING:CORS_ORIGIN')) continue; // 1.3 已报
    if (p.startsWith('ERR_ENV_FORMAT:PUBLIC_BASE_URL') || p.startsWith('ERR_ENV_MISSING:PUBLIC_BASE_URL')) continue; // 1.4 已报
    if (p.startsWith('ERR_ENV_MISSING:JWT_SECRET') || p.startsWith('ERR_ENV_FORMAT:JWT_SECRET')) continue; // 1.1 已报
    if (p.startsWith('ERR_ENV_MISSING:MX_PSP_SECRET') || p.startsWith('ERR_ENV_FORMAT:MX_PSP_SECRET')) continue; // 1.2 已报
    reasons.push('1.7 ' + p);
  }
  // CORS_ORIGIN：同源写请求带 Origin（G-78 后仍必配）
  if (!env.CORS_ORIGIN || !String(env.CORS_ORIGIN).trim()) {
    reasons.push('1.3 CORS_ORIGIN 未配置——同源的写请求带 Origin，值必须是站点自己的地址（https://…）');
  }
  // PUBLIC_BASE_URL：回调地址与分享页的基址
  if (!env.PUBLIC_BASE_URL || !/^https?:\/\//.test(String(env.PUBLIC_BASE_URL))) {
    reasons.push('1.4 PUBLIC_BASE_URL 未配置或不是 http(s) 绝对地址——回调地址与分享页用它拼绝对地址');
  }
  // MX_DB_PATH：显式设置且指向已存在的文件（lib/db 对不存在的路径会新建空库，生产不得发生）
  if (!env.MX_DB_PATH) {
    reasons.push('1.5 MX_DB_PATH 未设置——生产必须显式指定库文件路径（不设默认库路径，G-90）');
  } else {
    const fs = require('fs');
    const p = require('path').isAbsolute(env.MX_DB_PATH) ? env.MX_DB_PATH : require('path').resolve(env.MX_DB_PATH);
    if (!fs.existsSync(p)) reasons.push('1.5 MX_DB_PATH 指向的文件不存在（' + p + '）——先运行 scripts/init-mx-db.js 初始化，绝不让服务静默新建空库');
  }
  // 库已初始化（缺 admin 或 member 表）
  if (db) {
    try {
      const t = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('admin','member')").all().map((r) => r.name);
      if (!t.includes('admin') || !t.includes('member')) reasons.push('1.6 数据库未初始化（缺 admin 或 member 表）——先运行 scripts/init-mx-db.js');
    } catch { /* 库连接不可用时由其它项报 */ }
  }
  return reasons;
}

/** 第 2 项：模拟通道已关闭（短信/收款/出金/物流四条全部真实态）。返回原因数组 */
function checkMockChannels() {
  const reasons = [];
  // 真实通道缺凭证时拒发，不能降级为回显验证码的模拟模式。
  const sms = require('../services/sms').config();
  if (sms.mock) {
    reasons.push(sms.unavailable
      ? `2.1 短信凭证不完整（provider=${sms.provider}），已拒绝发送，禁止降级为模拟模式`
      : '2.1 短信是模拟态，生产环境需要配置并启用真实短信通道');
  }
  // 收款：每个开放国别（BR/AR 未开放；MX/CO/CL/PE）解析出的 Provider 不是 mock 且 ready()
  const gateway = require('../services/psp-gateway');
  for (const cc of ['MX', 'CO', 'CL', 'PE']) {
    const name = gateway.resolvePsp(cc);
    if (!name || name === 'mock') { reasons.push(`2.2 收款 ${cc}: Provider=mock——配置 PSP_${cc}=dlocal|generic 及其凭证`); continue; }
    const mod = name === 'mock' ? null : gateway.PSP_MODULES[name];
    if (!mod) { reasons.push(`2.2 收款 ${cc}: PSP_${cc}=${name} 模块缺失`); continue; }
    const cfg = typeof mod.config === 'function' ? mod.config() : null;
    const ready = typeof mod.ready === 'function' ? mod.ready() : (cfg && cfg.realReady);
    if (!ready) {
      reasons.push(`2.2 收款 ${cc}: PSP_${cc}=${name} 但凭证不齐（ready()=false）`);
    } else if (cfg && cfg.mock) {
      reasons.push(`2.2 收款 ${cc}: dLocal 仍是 MOCK 态——真实凭证配齐后设 DLOCAL_MOCK=off`);
    }
  }
  // 出金：mode()==='real' 且 real.ready()
  const payout = require('../services/payout');
  if (payout.mode() !== 'real') {
    reasons.push('2.3 出金是模拟态（PAYOUT_MODE≠real）——配置 PAYOUT_MODE=real + PAYOUT_PROVIDER=generic + GENERIC_PAYOUT_*');
  } else if (!payout.real.ready()) {
    reasons.push('2.3 出金 real 态但凭证不齐（GENERIC_PAYOUT_BASE_URL/API_KEY/SECRET）');
  }
  // 物流：mode()!=='mock' 且 ready()
  const tpl = require('../services/3pl');
  if (tpl.mode() === 'mock') {
    reasons.push('2.4 物流是模拟态（TPL_MODE=mock）——配置 TPL_MODE=skydropx（推荐）+ SKYDROPX_API_KEY');
  } else {
    const provider = tpl[tpl.mode()];
    if (!provider || typeof provider.ready !== 'function' || !provider.ready()) {
      reasons.push(`2.4 物流 TPL_MODE=${tpl.mode()} 但凭证不齐（SKYDROPX_API_KEY 或 ESTAFETA_KEY）`);
    }
  }
  return reasons;
}

/** 第 3 项：默认管理员口令已修改（对每个 admin 的哈希与 DEV_DEFAULT 比对，任一命中即未通过）。返回原因数组 */
function checkAdminPassword(db) {
  const reasons = [];
  if (!db) return ['3.0 库连接不可用'];
  try {
    const rows = db.prepare('SELECT id, username, password FROM admin').all();
    const bcrypt = require('bcryptjs');
    const DEV_DEFAULT = require('../scripts/lib/admin-password').DEV_DEFAULT;
    for (const r of rows) {
      if (bcrypt.compareSync(DEV_DEFAULT, String(r.password || ''))) {
        reasons.push(`3.1 管理员 ${r.username}（id=${r.id}）仍在用初始化默认口令——立即改密（后台 Cambiar contraseña 或 RESET_ADMIN_PASSWORD=1 + ADMIN_PASSWORD 重跑 init）`);
      }
    }
  } catch (e) { reasons.push('3.0 口令比对失败: ' + e.message); }
  return reasons;
}

/** 第 4 项：数据库不是开发期库（会员数 1..500 且手机号全部测试前缀 → 未通过；空库不算；只看内容）。返回原因数组 */
function checkNotDevDb(db) {
  const reasons = [];
  if (!db) return ['4.0 库连接不可用'];
  try {
    const total = db.prepare('SELECT count(*) c FROM member').get().c;
    if (total === 0) return []; // 空库不算（新上线的生产库一开始就是空的）
    if (total > 500) return []; // 超过 500 会员=真实库，不拦
    const rows = db.prepare('SELECT mobile FROM member').all();
    const allTest = rows.every((r) => {
      const m = String(r.mobile || '');
      return m && TEST_PREFIXES.some((p) => m.startsWith(p));
    });
    if (allTest) {
      reasons.push(`4.1 库是开发期库（会员 ${total} 个且手机号全部是测试前缀 ${TEST_PREFIXES.join('/')}）——生产用全新初始化的库（G-60），判定只看内容不看文件名`);
    }
  } catch (e) { reasons.push('4.0 开发期库判定失败: ' + e.message); }
  return reasons;
}

/**
 * 汇总自检（可测）：返回未通过项数组，每项 { id, reason, fix }。
 * @param env 环境变量对象
 * @param db 库连接（确认存在后再打开；由调用方传入）
 */
function runStartupCheck(env, db) {
  const items = [];
  const push = (id, arr) => arr.forEach((reason) => items.push({ id, reason, fix: '见 docs/RUNBOOK.md §1 与 GO-LIVE.md' }));
  push('secrets', checkSecrets(env, db));
  push('mock', checkMockChannels());
  push('admin-password', checkAdminPassword(db));
  push('dev-db', checkNotDevDb(db));
  return items;
}

/**
 * CORS 判定（G-78，可测）：不带 Origin 的请求不是跨域请求——放行且不注入跨域头；
 * 带 Origin 的才做白名单（在名单内允许凭证，不在名单内拒绝；通配 * 不与凭证同时生效）。
 * CORS_ALLOW_NO_ORIGIN 已废止：这个变量不再被读取。
 * @returns { allow:boolean, headers:{ [k:string]: string } | null, reason:string }
 */
function corsDecision(origin, url, { allowedOrigins, serverToServerPrefixes }) {
  const u = String(url || '');
  if ((serverToServerPrefixes || []).some((p) => u.startsWith(p))) {
    return { allow: true, headers: null, reason: 'server-to-server（回调/短链回传/分享页）——不注入 CORS 头' };
  }
  if (!origin) {
    return { allow: true, headers: null, reason: '无 Origin：非跨域请求（同源 GET、地址栏直达、服务端调用）——放行且不注入头' };
  }
  const list = allowedOrigins || [];
  if (list.includes('*')) {
    return { allow: true, headers: { 'access-control-allow-origin': '*' }, reason: '通配 *（不与凭证同时生效）' };
  }
  if (list.includes(origin)) {
    return { allow: true, headers: { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true' }, reason: '白名单内' };
  }
  return { allow: false, headers: null, reason: `Origin ${origin} 不在白名单` };
}

module.exports = { nonProdNoticeLine, runStartupCheck, checkSecrets, checkMockChannels, checkAdminPassword, checkNotDevDb, corsDecision, TEST_PREFIXES };
