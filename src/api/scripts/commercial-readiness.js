// commercial-readiness.js — 商业化就绪预检（H06 / LOOP-G；L09 扩项 7→12）
// 12 项逐条 ✔/✘：全 ✔ = 可商业化（凭证全配）；当前 MOCK 态如实 ✘ 并附「如何点亮」
// L09 新增：MX 真实收款 / 回调验签密钥（复用 L03 判定）/ 出金真实通道 / 3PL 真实通道 / 数字码真库存
//           + ALLOW_MOCK_IN_PROD=1 被设置时附加一条 ✘「生产逃生门已开」
// L54（G-89）：cross-entry 单一真相——结论/分类（ok|gate|fail）经 scripts/readiness-core.runChecks；
//           本脚本保留 12 项明细输出（点亮指引），summary 行引用 core 结果（三入口同判）。
// exit 0 全绿 / exit 1 有阻塞
process.env.JWT_SECRET = process.env.JWT_SECRET || 'commercial-readiness-local-dev-key'; // 预检需要读 lib/db 依赖链（本地诊断用，不影响生产密钥）
const fs = require('fs');
const path = require('path');
const { getDB } = require('../lib/db');
const core = require('./readiness-core');

function pathResolve(rel) { return path.resolve(__dirname, rel); }

/** 组装检查项（可测导出）：返回 [[名称, 通过布尔, 点亮指引], ...]；opts.escapeHatch 覆盖逃生门检测（测试注入用） */
function buildItems(db, { escapeHatch = null } = {}) {
  const items = [];

  // 1. 短信通道
  const sms = require('../services/sms').config();
  items.push(['短信通道（验证码登录真实化）', sms.realReady && !sms.mock,
    '配 SMS_PROVIDER=aliyun|twilio + SMS_ALIYUN_ACCESS_KEY_ID/SECRET/SIGN_NAME/TEMPLATE_CODE（或 TWILIO 三项）']);

  // 2. 支付通道（按国别路由逐国判定，N57/G-93 口径）
  try {
    const gateway = require('../services/psp-gateway');
    const bad = [];
    for (const cc of ['MX', 'CO', 'CL', 'PE']) {
      const name = gateway.resolvePsp(cc);
      const mod = name && name !== 'mock' ? gateway.PSP_MODULES[name] : null;
      const cfg = mod && typeof mod.config === 'function' ? mod.config() : null;
      const ready = mod && (typeof mod.ready === 'function' ? mod.ready() : (cfg && cfg.realReady));
      if (!name || name === 'mock' || !ready) bad.push(cc + ':PSP_' + cc + '=' + (name || 'none') + '（凭证不齐或为 mock）');
      else if (cfg && cfg.mock) bad.push(cc + ':dLocal 仍 MOCK 态（DLOCAL_MOCK≠off）');
    }
    items.push(['支付通道（MX/CO/CL/PE 逐国真实化）', bad.length === 0,
      bad.length ? '逐国配置 PSP_<国别>=dlocal|generic 及其凭证（dLocal 另需 DLOCAL_MOCK=off）。当前：' + bad.join('; ') : '']);
  } catch (e) { items.push(['支付通道', false, e.message]); }

  // 3. 数据外发通道（CAPI/推送/汇率源——物流凭证归第 11 项按 TPL_MODE 判定，N57 更正）
  try {
    const s = JSON.parse((db.prepare("SELECT value FROM track_settings WHERE key = 'capi'").get() || { value: '{}' }).value);
    const capiOk = !s.track_mock && !!(s.meta && s.meta.access_token);
    const pushOk = !require('../services/push').mockMode();
    items.push(['数据外发通道（CAPI/推送/汇率源）', capiOk && pushOk && !!process.env.FX_URL,
      (capiOk ? '' : '后台 Track Settings 配 Meta/TikTok token 并关 track_mock；') + (pushOk ? '' : 'VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY 密钥对；') + (process.env.FX_URL ? '' : 'FX_URL 汇率源 URL（免 key：https://open.er-api.com/v6/latest/USD）')]);
  } catch (e) { items.push(['数据外发通道', false, e.message]); }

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
  // L47：组件相对路径修正——scripts/ → api → src → base/src/admin（旧相对路径少一级，恒 false）
  items.push(['素材运营（banner 配置+上传组件）', bannerCount > 0 && fs.existsSync(pathResolve('../../admin/src/components/ImageUpload.vue')),
    'admin「Banners Home」页配置至少 1 张；上传组件已就绪']);

  // 6. 商品运营（mx_meta 编辑端点）
  items.push(['商品运营（mx_meta 编辑端点）', fs.existsSync(pathResolve('../routes/admin-mx.js')) && require('../routes/admin-mx').stack.some((l) => l.route && l.route.path === '/boxmeta/:boxId'),
    '端点已就绪（/admin/boxmeta/:boxId）——恒 ✔，运营入口 /mx/box_meta']);

  // 7. 登录通道（验证码登录可达；N57 去微信扫码表述）
  const loginSrc = fs.readFileSync(pathResolve('../routes/login.js'), 'utf-8');
  items.push(['登录通道（验证码登录可达）', loginSrc.includes("'/sms_login'") && loginSrc.includes("'/send_sms'") && !loginSrc.includes("短信发送未实现"),
    '验证码端点已就绪（恒 ✔）——短信凭证配齐后即真实化']);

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

  // 11. 3PL 真实通道：TPL_MODE=skydropx（推荐，一个 key 全承运商）或 estafeta；凭证 + TPL_CARRIER（N57）
  try {
    const t3pl = require('../services/3pl');
    const m = t3pl.mode();
    const credOk = m !== 'mock' && t3pl[m] && t3pl[m].ready();
    // TPL_CARRIER 合法集合（N10 定的取值；skydropx 态映射 Estafeta/PaquetExpress/99minutos/DHL/FedEx）
    const CARRIERS = ['estafeta', 'paquetexpress', '99minutos', 'dhl', 'fedex'];
    const carrier = (process.env.TPL_CARRIER || 'estafeta').toLowerCase();
    const carrierOk = CARRIERS.includes(carrier);
    items.push([`3PL 真实通道（Provider=${m}，carrier=${carrier}${carrierOk ? '' : '（非法）'}）`, credOk && carrierOk,
      m === 'mock' ? '设 TPL_MODE=skydropx（推荐：SKYDROPX_API_KEY 一个 key 发全承运商）或 TPL_MODE=estafeta'
        : (credOk ? '' : `当前 TPL_MODE=${m}：凭证未配齐（${m === 'skydropx' ? 'SKYDROPX_API_KEY' : 'ESTAFETA_KEY'}）；`)
          + (carrierOk ? '' : `TPL_CARRIER 取值须为 ${CARRIERS.join('/')}（当前 ${carrier}）；`) + '沙箱联调核对 [NOT-VERIFIED] 字段后开']);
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

  // ---- N57 补本套件必填配置 ----
  let jwtOk = true;
  try { require('../lib/secret').resolveJwtSecret(); } catch { jwtOk = false; }
  items.push(['JWT_SECRET（16 位以上强随机，非模板占位）', jwtOk, 'openssl rand -hex 64 生成，写入 .env 的 JWT_SECRET']);
  items.push(['CORS_ORIGIN（站点自己的 https 地址，同源写请求白名单）', !!(process.env.CORS_ORIGIN || '').trim(),
    '写 .env 的 CORS_ORIGIN=https://你的域名（G-78：同源写请求带 Origin 必须在白名单）']);
  items.push(['PUBLIC_BASE_URL（回调地址与分享页的绝对地址基址）', /^https?:/i.test(String(process.env.PUBLIC_BASE_URL || '')),
    '写 .env 的 PUBLIC_BASE_URL=https://你的域名（G-92：唯一对外地址配置）']);
  {
    const m = (() => { try { return require('../services/3pl').mode(); } catch { return 'mock'; } })();
    const realChannel = m !== 'mock';
    const phone = (process.env.SHIP_FROM_PHONE || '').trim();
    const street = (process.env.SHIP_FROM_STREET || '').trim();
    const ok = !realChannel || (!!phone && !!street);
    items.push(['寄件人信息（SHIP_FROM_PHONE/SHIP_FROM_STREET，真实物流必填）', ok,
      realChannel && !ok ? '写 .env 的 SHIP_FROM_PHONE（10 位）与 SHIP_FROM_STREET——面单的 origin_address 用' : '（mock 态不拦；开真实通道前必填）']);
  }
  try {
    const bcrypt = require('bcryptjs');
    const DEV_DEFAULT = require('./lib/admin-password').DEV_DEFAULT;
    const rows = db.prepare('SELECT username, password FROM admin').all();
    const hit = rows.filter((r) => bcrypt.compareSync(DEV_DEFAULT, String(r.password || '')));
    items.push(['默认管理员口令已修改（逐账号比对初始化默认值）', rows.length > 0 && hit.length === 0,
      hit.length ? '以下账号仍在用默认口令：' + hit.map((r) => r.username).join(',') + '——后台 Cambiar contraseña 改密' : '']);
  } catch (e) { items.push(['默认管理员口令', false, e.message]); }
  try {
    const row = db.prepare("SELECT value FROM track_settings WHERE key = 'service_config'").get();
    let wa = '';
    if (row) { try { const c = JSON.parse(row.value); wa = c.whatsapp || c.whatsapp_number || ''; } catch { /* */ } }
    items.push(['客服 WhatsApp 已配置（后台 service_config）', !!wa,
      '后台「客服配置」（/admin mx/service_config）保存 WhatsApp 号码——H5 客服入口读取它']);
  } catch (e) { items.push(['客服 WhatsApp', false, e.message]); }
  try {
    // L46：查 agreement 表（真实表名——旧查询的 legal_doc 表不存在，恒 ✘）+ legal_status 法务状态
    const TYPES = ['terms', 'privacy', 'faq', 'campaign_rule', 'age_policy', 'lfpiorpi', 'self_exclusion'];
    const rows = db.prepare('SELECT type, legal_status FROM agreement').all();
    const have = new Set(rows.map((r) => r.type));
    const missing = TYPES.filter((t) => !have.has(t));
    const pendingLegal = rows.filter((r) => TYPES.includes(r.type) && r.legal_status && r.legal_status !== 'approved').map((r) => r.type);
    const ok = missing.length === 0 && pendingLegal.length === 0;
    let hint = '';
    if (missing.length) hint = '缺类型：' + missing.join(',') + '——种子已带草稿，后台补齐后经法务确认';
    else if (pendingLegal.length) hint = '待法务终审：' + pendingLegal.join(',') + '（legal_status 翻转 approved 后即可上线）';
    else hint = '文档齐备且经法务批准';
    items.push(['合规文档齐备且经法务批准（terms/privacy/faq/campaign_rule/age_policy/lfpiorpi/self_exclusion）', ok, hint]);
  } catch (e) { items.push(['合规文档', false, e.message]); }
  try {
    const valid = (s) => s === 'nominal' || /^https?:/i.test(String(s || ''));
    const allGoods = db.prepare('SELECT id, msrp_source FROM goods').all();
    const onSaleSlots = db.prepare("SELECT mx_meta FROM blind_box_goods WHERE status = 1 AND mx_meta IS NOT NULL").all()
      .map((r) => { try { return JSON.parse(r.mx_meta); } catch { return {}; } });
    const referenced = new Set(onSaleSlots.map((mx) => mx.goods_id).filter(Boolean));
    const bad = allGoods.filter((g) => referenced.has(g.id) && !valid(g.msrp_source));
    items.push(['在售盒子的奖品全部带合法估值来源（红线 14）', referenced.size === 0 || bad.length === 0,
      bad.length ? '以下在售奖品缺合法来源：' + bad.slice(0, 5).map((g) => g.id).join(',') + '——用 scripts/import-msrp-sources.js --dry-run 预检后导入，再到后台上架' : '导入之前线上没有任何在售盒子，这是合规状态（G-14）']);
  } catch (e) { items.push(['估值来源', false, e.message]); }

  // 额外：生产逃生门已开 → 附加一条 ✘（整体门槛扣一，保持最后一项）
  const hatch = escapeHatch === null ? process.env.ALLOW_MOCK_IN_PROD === '1' : escapeHatch;
  if (hatch) {
    items.push(['生产逃生门已开（ALLOW_MOCK_IN_PROD=1，仅限预发联调）', false, '预发联调结束必须移除该变量再开生产流量']);
  }

  // N57：每项带类别（credential=要用户提供凭证或信息 / local=本机配置到位就应通过）
  const CREDENTIAL_KEYS = ['短信通道', '支付通道', '数据外发通道', 'AML 阈值', '素材运营', 'MX 真实收款', '出金真实通道', '3PL 真实通道',
    '数字码真库存', '寄件人信息', '客服 WhatsApp', '合规文档', '估值来源', '登录通道'];
  return items.map(([name, ok, hint]) => {
    const kind = CREDENTIAL_KEYS.some((k) => name.includes(k)) ? 'credential' : 'local';
    return { name, ok: !!ok, hint: hint || '', kind };
  });
}

/** 小计（可测）：两行小计 */
function subtotals(items) {
  const local = items.filter((i) => i.kind === 'local');
  const cred = items.filter((i) => i.kind === 'credential');
  const localPass = local.filter((i) => i.ok).length;
  const credPass = cred.filter((i) => i.ok).length;
  return { localPass, localTotal: local.length, credPass, credTotal: cred.length,
    lines: ['[commercial] 本机应过 ' + localPass + '/' + local.length, '[commercial] 用户待填 ' + credPass + '/' + cred.length] };
}

function main() {
  require('./lib/require-db-path')('MX_DB_PATH'); // G-90：直接运行时才检查库路径（被测试 require 时不退出）
  const db = getDB();
  const items = buildItems(db);
  const coreResult = core.runChecks({ env: process.env, db }); // L54：单一真相结论

  let allOk = true;
  for (const it of items) {
    if (!it.ok) allOk = false;
    console.log((it.ok ? '✔' : '✘') + ' [' + it.kind + '] ' + it.name + (it.ok ? '' : '\n    ↳ 点亮: ' + it.hint));
  }
  console.log();
  const st = subtotals(items);
  for (const l of st.lines) console.log(l);
  console.log(`[commercial] ${items.filter((i) => i.ok).length}/${items.length} ` + (allOk ? '✔ 全部就绪：可商业化运作（真实凭证态）' : '✘ 存在阻塞项（当前 MOCK/占位态——如实标注）'));
  console.log(core.summarize(coreResult) + '（L54 单一真相：gate=待用户输入不计失败）'); // 三入口同判
  const dir = path.resolve(__dirname, '../../../../docs/reports/LOOP-G'); // E18 同款：四级=仓库 docs
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'commercial-readiness.txt'),
    `# commercial-readiness ${new Date().toISOString()}（${items.filter((i) => i.ok).length}/${items.length}）\n` + items.map((it) => (it.ok ? 'PASS [' + it.kind + '] ' : 'BLOCK [' + it.kind + '] ') + it.name + (it.ok ? '' : ' — 点亮: ' + it.hint)).join('\n') + '\n' + st.lines.join('\n') + '\n' + core.summarize(coreResult) + '\n');
  process.exit(allOk ? 0 : 1);
}

if (require.main === module) main();
module.exports = { buildItems, subtotals };
