// 联调预备核查清单（任务卡 K21；N57 更正+补一项）
// 更正：3PL 凭证按 TPL_MODE 取对应键（SKYDROPX_API_KEY / ESTAFETA_KEY）；
//       UMA 判据改为「track_settings.lfpiorpi 已显式配置且 uma_mxn 为正数」（N16 后经后台接口写入——
//       108.57 正是 lib/cashout 的当年缺省值，判「≠ 缺省值」会罚填对的人）；
// 新增：无 Origin 请求可达（G-78）——子进程起服务，不带 Origin 的 GET /api/fair/list → 200 且 boxes 非空。
// 有 ✘ 时退出码 1，末尾打印 [preflight] N/M。
const fs = require('fs');
const { spawn } = require('child_process');
const path = require('path');
const { getDB } = require('../lib/db');
const pushSvc = require('../services/push');

/** 组装检查项（可测）：db + env 注入；返回 [[名称, 通过布尔], ...] */
function buildChecks(db, env) {
  const e = env || process.env;
  const tplMode = e.TPL_MODE === 'skydropx' ? 'skydropx' : (e.TPL_MODE === 'estafeta' ? 'estafeta' : 'mock');
  const tplKeyOk = tplMode === 'skydropx' ? !!e.SKYDROPX_API_KEY : (tplMode === 'estafeta' ? !!e.ESTAFETA_KEY : false);
  return [
    ['PSP 密钥', !!e.MX_PSP_SECRET && e.MX_PSP_SECRET !== 'dev-mx-psp-secret'],
    ['CAPI 凭证（Meta/TT token）', (() => { try { const s = JSON.parse((db.prepare("SELECT value FROM track_settings WHERE key = 'capi'").get() || { value: '{}' }).value); return !s.track_mock && !!s.meta.access_token; } catch { return false; } })()],
    [`3PL 凭证（TPL_MODE=${tplMode}）`, tplKeyOk],
    ['UMA 年调值（LFPIORPI 已显式配置且 uma_mxn 为正数）', (() => { try { const r = db.prepare("SELECT value FROM track_settings WHERE key = 'lfpiorpi'").get(); if (!r) return false; const v = JSON.parse(r.value); return v.uma_mxn !== undefined && v.uma_mxn !== null && Number(v.uma_mxn) > 0; } catch { return false; } })()],
    ['VAPID 密钥（推送真发）', !pushSvc.mockMode()],
    ['汇率源', !!e.FX_URL],
    // L24：收款 Provider 判定按实际路由（config/providers 委托 gateway.resolvePsp）——
    // 仅当任一开放国启用 dlocal 时才要求 DLOCAL_* 凭证；generic 四国无 dLocal 也通过。
    ['收款 Provider 凭证（按路由）', (() => {
      const choice = require('../config/providers');
      const anyDlocal = ['MX', 'CO', 'CL', 'PE'].some((cc) => choice.resolveProviderChoice(cc) === 'dlocal');
      if (!anyDlocal) {
        // 无 dLocal：各启用 generic 的国要求 GENERIC_PSP_* 三件套
        const anyGeneric = ['MX', 'CO', 'CL', 'PE'].some((cc) => choice.resolveProviderChoice(cc) === 'generic');
        return anyGeneric ? !!(e.GENERIC_PSP_BASE_URL && e.GENERIC_PSP_API_KEY && e.GENERIC_PSP_SECRET) : false;
      }
      return !!(e.DLOCAL_LOGIN && e.DLOCAL_TRANS_KEY && e.DLOCAL_SECRET && e.DLOCAL_MOCK === 'off');
    })()],
    ['短信通道（验证码登录真实化）', (() => { const c = require('../services/sms').config(); return !c.mock && c.realReady; })()],
  ];
}

/** 无 Origin 请求可达（G-78，可测）：以子进程按当前环境起服务，请求不带 Origin 的 fair/list */
function checkNoOriginFairList({ port, dbPath, timeoutMs = 30000 } = {}) {
  return new Promise((resolve) => {
    const p = port || 3800;
    const child = spawn(process.execPath, ['index.js'], {
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env, NODE_ENV: process.env.NODE_ENV === 'production' ? 'production' : 'staging', PORT: String(p), HOST: '127.0.0.1', MX_DB_PATH: dbPath || process.env.MX_DB_PATH, V6_ISOLATED_TEST: '1', JWT_SECRET: process.env.JWT_SECRET || 'preflight-no-origin-secret-16+' },
      stdio: 'ignore',
    });
    const base = `http://127.0.0.1:${p}`;
    const deadline = Date.now() + Math.min(timeoutMs, 8000);
    const attempt = async () => {
      let up = false;
      while (Date.now() < deadline) {
        try {
          const h = await fetch(base + '/health', { signal: AbortSignal.timeout(1500) });
          if (h.ok) { up = true; break; }
        } catch { /* not up */ }
        await new Promise((r) => setTimeout(r, 300));
      }
      if (!up) {
        // 服务起不来（端口不可用/崩溃）→ 直接 ✘，不再尝试 fair/list
        try { child.kill(); } catch { /* */ }
        return resolve({ ok: false, detail: '服务未在 ' + p + ' 端口就绪（health 不通）' });
      }
      try {
        const r = await fetch(base + '/api/fair/list', { signal: AbortSignal.timeout(5000) }); // 不带 Origin
        const body = await r.json().catch(() => null);
        const ok = r.status === 200 && body && body.data && Array.isArray(body.data.boxes) && body.data.boxes.length > 0;
        resolve({ ok, detail: ok ? 'boxes=' + body.data.boxes.length : `status=${r.status}${body && body.data && body.data.boxes ? ' boxes=' + body.data.boxes.length : ''}` });
      } catch (e) {
        resolve({ ok: false, detail: 'request failed: ' + e.message });
      } finally {
        try { child.kill(); } catch { /* */ }
      }
    };
    attempt();
  });
}

async function main() {
  require('./lib/require-db-path')('MX_DB_PATH'); // G-90：不设默认库路径，未显式指定即报错退出
  const db = getDB();
  const checks = buildChecks(db, process.env);
  for (const [name, ok] of checks) console.log((ok ? '✔' : '✘') + ' ' + name);
  // 新增：无 Origin 请求可达（G-78）
  const noOrigin = await checkNoOriginFairList({ port: process.env.PREFLIGHT_PORT ? Number(process.env.PREFLIGHT_PORT) : undefined });
  console.log((noOrigin.ok ? '✔' : '✘') + ' 无 Origin 请求可达（GET /api/fair/list → 200 且 boxes 非空）' + (noOrigin.ok ? '' : ' → ' + noOrigin.detail));
  checks.push(['无 Origin 请求可达（G-78）', noOrigin.ok]);
  const pass = checks.filter((c) => c[1]).length;
  console.log();
  console.log(`[preflight] ${pass}/${checks.length}`);
  console.log(require('./readiness-core').summarize(require('./readiness-core').runChecks({ env: process.env, db })) + '（L54 单一真相：gate=待用户输入不计失败）'); // 三入口同判
  if (pass < checks.length) process.exitCode = 1;
}
if (require.main === module) main();
module.exports = { buildChecks, checkNoOriginFairList, main };
