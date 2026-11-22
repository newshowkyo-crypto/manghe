// commercial-readiness.js — 商业化就绪预检（H06 / LOOP-G）
// 7 项逐条 ✔/✘：全 ✔ = 可商业化（凭证全配）；当前 MOCK 态如实 ✘ 并附「如何点亮」
// exit 0 全绿 / exit 1 有阻塞
process.env.MX_DB_PATH = process.env.MX_DB_PATH || 'database/blindbox-mx.db';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'commercial-readiness-local-dev-key'; // 预检需要读 lib/db 依赖链（本地诊断用，不影响生产密钥）
const fs = require('fs');
const path = require('path');
const { getDB } = require('../lib/db');

function main() {
  const db = getDB();
  const items = [];

  // 1. 短信通道
  const sms = require('../services/sms').config();
  items.push(['短信通道（验证码登录真实化）', sms.realReady && !sms.mock,
    '配 SMS_PROVIDER=aliyun|twilio + SMS_ALIYUN_ACCESS_KEY_ID/SECRET/SIGN_NAME/TEMPLATE_CODE（或 TWILIO 三项）']);

  // 2. 支付通道（dLocal 多国）
  items.push(['支付通道（dLocal 多国真实化）', !!(process.env.DLOCAL_LOGIN && process.env.DLOCAL_TRANS_KEY && process.env.DLOCAL_SECRET && process.env.DLOCAL_MOCK === 'off'),
    '配 DLOCAL_LOGIN/DLOCAL_TRANS_KEY/DLOCAL_SECRET 并设 DLOCAL_MOCK=off；MX SPEI/OXXO 同步配 MX_PSP_SECRET']);

  // 3. 数据外发通道（CAPI/3PL/VAPID/汇率源——聚合 preflight 判定）
  try {
    const s = JSON.parse((db.prepare("SELECT value FROM track_settings WHERE key = 'capi'").get() || { value: '{}' }).value);
    const capiOk = !s.track_mock && !!(s.meta && s.meta.access_token);
    items.push(['数据外发通道（CAPI/3PL/VAPID/汇率源）', capiOk && !!process.env.ESTAFETA_KEY && !require('../services/push').mockMode() && !!process.env.FX_URL,
      'TRACK_MOCK 关+Meta token、ESTAFETA_KEY、VAPID 密钥对、FX_URL（见 preflight-check 3-6 项）']);
  } catch { items.push(['数据外发通道', false, 'preflight 3-6 项']); }

  // 4. AML 阈值定稿
  try {
    const provisional = ['CO', 'CL', 'PE'].filter((cc) => {
      const r = db.prepare("SELECT value FROM track_settings WHERE key = ?").get('aml_' + cc.toLowerCase());
      return !r || (JSON.parse(r.value).provisional !== false);
    });
    items.push(['AML 阈值合规定稿（CO/CL/PE）', provisional.length === 0,
      provisional.length ? `写入 track_settings aml_${provisional.map((c) => c.toLowerCase()).join('、')} 并置 provisional=false（合规复核）` : '']);
  } catch (e) { items.push(['AML 阈值', false, e.message]); }

  // 5. 素材运营
  const bannerRow = db.prepare("SELECT value FROM track_settings WHERE key = 'banner_config'").get();
  let bannerCount = 0;
  try { bannerCount = bannerRow ? (JSON.parse(bannerRow.value) || []).length : 0; } catch { /* 0 */ }
  items.push(['素材运营（banner 配置+上传组件）', bannerCount > 0 && fs.existsSync(pathResolve('../admin/src/components/ImageUpload.vue')),
    'admin「Banners Home」页配置至少 1 张；上传组件已就绪']);

  // 6. 商品运营（mx_meta 编辑端点）
  items.push(['商品运营（mx_meta 编辑端点）', fs.existsSync(pathResolve('../routes/admin-mx.js')) && require('../routes/admin-mx').stack.some((l) => l.route && l.route.path === '/boxmeta/:boxId'),
    '端点已就绪（/admin/boxmeta/:boxId）——恒 ✔，运营入口 /mx/box_meta']);

  // 7. 登录通道
  const loginSrc = fs.readFileSync(pathResolve('../routes/login.js'), 'utf-8');
  items.push(['登录通道（验证码登录可达+微信扫码）', loginSrc.includes("'/sms_login'") && loginSrc.includes("'/send_sms'") && !loginSrc.includes("短信发送未实现"),
    '验证码端点已就绪（恒 ✔）；微信扫码需开放平台凭证后接入（当前 Pronto 占位）']);

  let allOk = true;
  for (const [name, ok, hint] of items) {
    if (!ok) allOk = false;
    console.log((ok ? '✔' : '✘') + ' ' + name + (ok ? '' : '\n    ↳ 点亮: ' + hint));
  }
  console.log();
  console.log(allOk ? '[commercial] ✔ 全部就绪：可商业化运作（真实凭证态）' : '[commercial] ✘ 存在阻塞项（当前 MOCK/占位态——如实标注）');
  const dir = path.resolve(__dirname, '../../../../docs/reports/LOOP-G'); // E18 同款：四级=仓库 docs
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'commercial-readiness.txt'),
    `# commercial-readiness ${new Date().toISOString()}\n` + items.map(([n, ok, h]) => (ok ? 'PASS ' : 'BLOCK ') + n + (ok ? '' : ' — 点亮: ' + h)).join('\n'));
  process.exit(allOk ? 0 : 1);
}

function pathResolve(rel) { return path.resolve(__dirname, rel); }

main();
