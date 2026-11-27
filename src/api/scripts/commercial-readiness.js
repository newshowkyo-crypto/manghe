// commercial-readiness.js — 商业化就绪预检（H06 / LOOP-G；L09 扩项 7→12）
// 12 项逐条 ✔/✘：全 ✔ = 可商业化（凭证全配）；当前 MOCK 态如实 ✘ 并附「如何点亮」
// L09 新增：MX 真实收款 / 回调验签密钥（复用 L03 判定）/ 出金真实通道 / 3PL 真实通道 / 数字码真库存
//           + ALLOW_MOCK_IN_PROD=1 被设置时附加一条 ✘「生产逃生门已开」
// exit 0 全绿 / exit 1 有阻塞
process.env.JWT_SECRET = process.env.JWT_SECRET || 'commercial-readiness-local-dev-key'; // 预检需要读 lib/db 依赖链（本地诊断用，不影响生产密钥）
const fs = require('fs');
const path = require('path');
const { getDB } = require('../lib/db');

function pathResolve(rel) { return path.resolve(__dirname, rel); }

/** 组装检查项（可测导出）：返回 [[名称, 通过布尔, 点亮指引], ...]；opts.escapeHatch 覆盖逃生门检测（测试注入用） */
function buildItems(db, { escapeHatch = null } = {}) {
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

  // ---- L09 新增 5 项（MOCK 态如实 ✘；编排版）----
  // 8. MX 真实收款：PSP_MX 编排解析到任一真实 Provider 且其凭证齐（dlocal / generic=D0 自有通道）
  try {
    const gateway = require('../services/psp-gateway');
    const mxPsp = gateway.resolvePsp('MX');
    let mxRealOk = false;
    let mxHint = '设 PSP_MX=dlocal（+DLOCAL_* 凭证）或 PSP_MX=generic（+GENERIC_PSP_BASE_URL/API_KEY/SECRET，自有/D0 通道）——沙箱联调后开流量；缺省 MX 走模拟适配器，生产被 L03 mock-guard 拒';
    if (mxPsp === 'dlocal') {
      const c = require('../services/psp-gateway/dlocal').config();
      mxRealOk = c.realReady && process.env.DLOCAL_MOCK === 'off';
      mxHint += '（当前 PSP_MX=dlocal：DLOCAL_MOCK=' + (process.env.DLOCAL_MOCK || 'on') + '，realReady=' + c.realReady + '）';
    } else if (mxPsp === 'generic') {
      const c = require('../services/psp-gateway/generic').config();
      mxRealOk = c.realReady;
      mxHint += '（当前 PSP_MX=generic：realReady=' + c.realReady + '，差 ' + ['baseUrl', 'apiKey', 'secret'].filter((k) => !c[k]).join('/') + '）';
    }
    items.push(['MX 真实收款（编排 Provider=' + (mxPsp || 'none') + '，非模拟适配器）', mxRealOk, mxHint]);
  } catch (e) { items.push(['MX 真实收款', false, e.message]); }

  // 9. 回调验签密钥安全（复用 L03 mock-guard 判定，不重复实现）
  items.push(['回调验签密钥安全（MX_PSP_SECRET ≥32 位强随机）', !require('../lib/mock-guard').pspSecretUnsafe(),
    '配 ≥32 位强随机 MX_PSP_SECRET（dev 默认值/短密钥在生产会拒绝启动与回调验签）']);

  // 10. 出金真实通道：PAYOUT_MODE=real 且代付凭证齐（generic 插槽：GENERIC_PAYOUT_*）
  const payoutSvc = require('../services/payout');
  items.push(['出金真实通道（generic 代付插槽）', payoutSvc.mode() === 'real' && payoutSvc.real.ready(),
    'PAYOUT_MODE=real + PAYOUT_PROVIDER=generic + GENERIC_PAYOUT_BASE_URL/API_KEY/SECRET（D0 通道带代付即填即用；回调 /api/callback/payout/generic）']);

  // 11. 3PL 真实通道：TPL_MODE=skydropx（推荐，一个 key 全承运商）或 estafeta
  try {
    const t3pl = require('../services/3pl');
    const m = t3pl.mode();
    const ok = m !== 'mock' && t3pl[m] && t3pl[m].ready();
    items.push([`3PL 真实通道（Provider=${m}）`, ok,
      m === 'mock' ? '设 TPL_MODE=skydropx（推荐：SKYDROPX_API_KEY 一个 key 发 Estafeta/PaquetExpress/99minutos/DHL/FedEx）或 TPL_MODE=estafeta'
        : `当前 TPL_MODE=${m}：凭证${ok ? '已配齐' : '未配齐（' + (m === 'skydropx' ? 'SKYDROPX_API_KEY' : 'ESTAFETA_KEY') + '）'}；沙箱联调核对 [NOT-VERIFIED] 字段后开`]);
  } catch (e) { items.push(['3PL 真实通道', false, e.message]); }

  // 12. 数字码真库存：每个 digital SKU 的非 seed_pool 可发库存 > 0（只读查库）
  try {
    const digital = require('../lib/digital-code');
    const skus = db.prepare('SELECT id, mx_meta FROM blind_box_goods WHERE status = 1 AND mx_meta IS NOT NULL').all()
      .map((r) => ({ id: r.id, mx: JSON.parse(r.mx_meta) })).filter((r) => r.mx.fulfill_type === 'digital').map((r) => r.id);
    const stock = digital.realStock(db);
    const empty = skus.filter((id) => !(stock[id] > 0));
    items.push(['数字码真库存（非 seed_pool，digital SKU 全覆盖）', skus.length > 0 && empty.length === 0,
      empty.length ? `以下 SKU 真实码为 0：${empty.slice(0, 5).join(',')}${empty.length > 5 ? '…' : ''}；用 scripts/import-digital-codes.js --file codes.csv 导入` : '']);
  } catch (e) { items.push(['数字码真库存', false, e.message]); }

  // 额外：生产逃生门已开 → 附加一条 ✘（整体门槛扣一）
  const hatch = escapeHatch === null ? process.env.ALLOW_MOCK_IN_PROD === '1' : escapeHatch;
  if (hatch) {
    items.push(['生产逃生门已开（ALLOW_MOCK_IN_PROD=1，仅限预发联调）', false, '预发联调结束必须移除该变量再开生产流量']);
  }

  return items;
}

function main() {
  require('./lib/require-db-path')('MX_DB_PATH'); // G-90：直接运行时才检查库路径（被测试 require 时不退出）
  const db = getDB();
  const items = buildItems(db);

  let allOk = true;
  for (const [name, ok, hint] of items) {
    if (!ok) allOk = false;
    console.log((ok ? '✔' : '✘') + ' ' + name + (ok ? '' : '\n    ↳ 点亮: ' + hint));
  }
  console.log();
  console.log(`[commercial] ${items.filter((i) => i[1]).length}/${items.length} ` + (allOk ? '✔ 全部就绪：可商业化运作（真实凭证态）' : '✘ 存在阻塞项（当前 MOCK/占位态——如实标注）'));
  const dir = path.resolve(__dirname, '../../../../docs/reports/LOOP-G'); // E18 同款：四级=仓库 docs
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'commercial-readiness.txt'),
    `# commercial-readiness ${new Date().toISOString()}（${items.filter((i) => i[1]).length}/${items.length}）\n` + items.map(([n, ok, h]) => (ok ? 'PASS ' : 'BLOCK ') + n + (ok ? '' : ' — 点亮: ' + h)).join('\n'));
  process.exit(allOk ? 0 : 1);
}

if (require.main === module) main();
module.exports = { buildItems };
