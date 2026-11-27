// 联调预备核查清单（任务卡 K21）
const fs = require('fs');
const { getDB } = require('../lib/db');
const pushSvc = require('../services/push');

function main() {
  require('./lib/require-db-path')('MX_DB_PATH'); // G-90：不设默认库路径，未显式指定即报错退出
  const db = getDB();
  const checks = [
    ['PSP 密钥', !!process.env.MX_PSP_SECRET && process.env.MX_PSP_SECRET !== 'dev-mx-psp-secret'],
    ['CAPI 凭证（Meta/TT token）', (() => { try { const s = JSON.parse((db.prepare("SELECT value FROM track_settings WHERE key = 'capi'").get() || { value: '{}' }).value); return !s.track_mock && !!s.meta.access_token; } catch { return false; } })()],
    ['3PL 凭证', !!process.env.ESTAFETA_KEY],
    ['UMA 年调值（LFPIORPI）', (() => { try { const r = db.prepare("SELECT value FROM track_settings WHERE key = 'lfpiorpi'").get(); return !!r && JSON.parse(r.value).uma_mxn !== 108.57; } catch { return false; } })()],
    ['VAPID 密钥（推送真发）', !pushSvc.mockMode()],
    ['汇率源', !!process.env.FX_URL],
    ['dLocal 凭证（多国 PSP 真实化）', !!(process.env.DLOCAL_LOGIN && process.env.DLOCAL_TRANS_KEY && process.env.DLOCAL_SECRET && process.env.DLOCAL_MOCK === 'off')],
    ['短信通道（验证码登录真实化）', (() => { const c = require('../services/sms').config(); return !c.mock && c.realReady; })()],
  ];
  for (const [name, ok] of checks) console.log((ok ? '✔' : '✘') + ' ' + name);
  const pass = checks.filter((c) => c[1]).length;
  console.log();
}
if (require.main === module) main();
module.exports = { main };
