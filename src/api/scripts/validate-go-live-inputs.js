#!/usr/bin/env node
/**
 * LOOP-L L77（G-106）：外部输入清单与格式校验。
 *   11 项 env 凭证 + 6 项后台配置 + 估值 CSV + 数字码 CSV + 法律信息 + 域名证书的可验证格式；
 *   --dir <模板目录>：读非秘密样例（docs/templates/sample/*）生成 ready/pending 报告——收口决策：
 *   不要求用户把秘密提交到仓库或聊天（校验的是形状/占位符，不是真值）。
 * 用法：node scripts/validate-go-live-inputs.js --dir docs/templates/sample [--json]
 */
'use strict';
const fs = require('fs');
const path = require('path');

// env 凭证清单（形状校验器）：{ key, shape, hint, when? }
//   when(env) 返回 false 时该键跳过判 pending（如 mock 模式下真实凭证不要求）——M02：payout/SMS/VAPID 按模式条件要求
const ENV_ITEMS = [
  { key: 'JWT_SECRET', shape: (v) => typeof v === 'string' && v.length >= 16, hint: '≥16 字符强随机' },
  { key: 'MX_PSP_SECRET', shape: (v) => typeof v === 'string' && v.length >= 32 && v !== 'dev-mx-psp-secret', hint: '≥32 字符且非 dev 默认' },
  { key: 'CORS_ORIGIN', shape: (v) => /^https?:\/\//.test(v), hint: 'https:// 站点地址' },
  { key: 'PUBLIC_BASE_URL', shape: (v) => /^https:\/\//.test(v), hint: 'https:// 对外基址' },
  { key: 'DLOCAL_LOGIN', shape: (v) => v.length >= 4, hint: 'dLocal X-Login' },
  { key: 'DLOCAL_TRANS_KEY', shape: (v) => v.length >= 16, hint: 'dLocal X-Trans-Key-2' },
  { key: 'DLOCAL_SECRET', shape: (v) => v.length >= 32, hint: 'dLocal Secret（X-Signature 签名密钥；运行时字段名，M01 统一）' },
  { key: 'SKYDROPX_CLIENT_ID', shape: (v) => v.length >= 8, hint: 'Skydropx client id' },
  { key: 'SKYDROPX_CLIENT_SECRET', shape: (v) => v.length >= 16, hint: 'Skydropx client secret' },
  // O14 四方对账补：G2 或组的另一分支 SKYDROPX_API_KEY（skydropx.js ready() 判据——一个 key 发全承运商）
  // 与 ESTAFETA_KEY（estafeta.js ready() 判据）此前无形状校验器，shapeOk 退回「非空非占位」兜底——弱校验。
  // O28 补 when 条件：OAuth 二件已在位时 API_KEY 不必填（或组语义——ready() 任一即用）；
  // ESTAFETA_KEY 只在 TPL_MODE=estafeta 分支必填；TPL_MODE 有值时校验枚举（缺省时运行时回落 mock，不强填）
  { key: 'SKYDROPX_API_KEY', shape: (v) => v.length >= 16, hint: 'Skydropx API key（OAuth 或 API Key 二选一，多承运商推荐）', when: (kv) => !(kv.SKYDROPX_CLIENT_ID && kv.SKYDROPX_CLIENT_SECRET) },
  { key: 'ESTAFETA_KEY', shape: (v) => v.length >= 16, hint: 'Estafeta API key（TPL_MODE=estafeta 分支）', when: (kv) => kv.TPL_MODE === 'estafeta' },
  { key: 'TPL_MODE', shape: (v) => ['mock', 'skydropx', 'estafeta'].includes(v), hint: 'mock|skydropx|estafeta（G-35；生产禁 mock）', when: (kv) => kv.TPL_MODE !== undefined },
  { key: 'VAPID_PUBLIC_KEY', shape: (v) => v.length >= 40, hint: 'VAPID 公钥' },
  // M02：真实出金（generic 插槽，payout/real.js 事实源）——PAYOUT_MODE=real 时要求
  { key: 'PAYOUT_MODE', shape: (v) => ['real', 'mock'].includes(v), hint: 'real|mock' },
  { key: 'PAYOUT_PROVIDER', shape: (v) => ['generic', 'mock'].includes(v), hint: 'generic|mock' },
  { key: 'GENERIC_PAYOUT_BASE_URL', shape: (v) => /^https?:\/\//.test(v), hint: 'generic 代付 base URL', when: (kv) => kv.PAYOUT_MODE === 'real' },
  { key: 'GENERIC_PAYOUT_API_KEY', shape: (v) => v.length >= 16, hint: 'generic 代付 API key', when: (kv) => kv.PAYOUT_MODE === 'real' },
  { key: 'GENERIC_PAYOUT_SECRET', shape: (v) => v.length >= 32, hint: 'generic 代付签名 secret（回调 x-signature HMAC）', when: (kv) => kv.PAYOUT_MODE === 'real' },
  // M02：SMS（sms.js 事实源）——SMS_PROVIDER 选定分支时要求对应凭证；mock 态不要求
  { key: 'SMS_PROVIDER', shape: (v) => ['twilio', 'aliyun', 'mock'].includes(v), hint: 'twilio|aliyun|mock' },
  { key: 'SMS_TWILIO_ACCOUNT_SID', shape: (v) => /^AC[a-z0-9]{32}$/i.test(v), hint: 'Twilio AC+32', when: (kv) => kv.SMS_PROVIDER === 'twilio' },
  { key: 'SMS_TWILIO_AUTH_TOKEN', shape: (v) => v.length >= 32, hint: 'Twilio auth token ≥32', when: (kv) => kv.SMS_PROVIDER === 'twilio' },
  { key: 'SMS_TWILIO_FROM', shape: (v) => v.length >= 8, hint: 'Twilio 发送号', when: (kv) => kv.SMS_PROVIDER === 'twilio' },
  { key: 'SMS_ALIYUN_ACCESS_KEY_ID', shape: (v) => v.length >= 8, hint: '阿里云 AccessKey ID', when: (kv) => kv.SMS_PROVIDER === 'aliyun' },
  { key: 'SMS_ALIYUN_ACCESS_KEY_SECRET', shape: (v) => v.length >= 24, hint: '阿里云 AccessKey Secret ≥24', when: (kv) => kv.SMS_PROVIDER === 'aliyun' },
  { key: 'SMS_ALIYUN_SIGN_NAME', shape: (v) => v.length >= 2, hint: '阿里云短信签名（需报备）', when: (kv) => kv.SMS_PROVIDER === 'aliyun' },
  { key: 'SMS_ALIYUN_TEMPLATE_CODE', shape: (v) => /^SMS_\d+$/.test(v), hint: '阿里云模板码 SMS_xxxxxxxx', when: (kv) => kv.SMS_PROVIDER === 'aliyun' },
  // M02：VAPID（push.js 事实源）——公钥已列；私钥/subject 补齐
  { key: 'VAPID_PRIVATE_KEY', shape: (v) => v.length >= 40, hint: 'VAPID 私钥（Base64url ≥40）' },
  { key: 'VAPID_SUBJECT', shape: (v) => /^mailto:.+@.+/.test(v), hint: 'mailto: 联系地址' },
  { key: 'FX_URL', shape: (v) => /^https?:\/\//.test(v), hint: '汇率源 URL' },
];

// 6 项后台配置（track_settings/sys_config 形状——样例 JSON 文件核对）
//   M02：capi 形状升级——track_mock=false（真实回传态）时 meta/tiktok 至少一路 pixel_id+access_token 齐，
//   否则 pending（真实模式缺凭证不算代码缺口）；track_mock=true（mock 态）不要求 token。
const CONFIG_ITEMS = [
  { key: 'aml_co_cl_pe', file: 'aml-config.json', shape: (j) => j && j.CO && j.CL && j.PE && j.CO.provisional === false, hint: 'CO/CL/PE provisional=false（合规复核完成）' },
  { key: 'cashout', file: 'cashout-config.json', shape: (j) => j && j.fee_cents > 0 && j.min_cents > 0, hint: 'fee/min 正数（分）' },
  { key: 'shipping_mx', file: 'shipping-config.json', shape: (j) => j && j.freight_cents > 0 && j.eta_days_min > 0, hint: '运费/ETA' },
  { key: 'lfpiorpi', file: 'lfpiorpi-config.json', shape: (j) => j && Number(j.uma_mxn) > 0, hint: 'UMA 年调值正数' },
  { key: 'service_config', file: 'service-config.json', shape: (j) => j && (j.whatsapp || j.support_url), hint: 'whatsapp 或 support_url（至少一项）' },
  { key: 'capi', file: 'capi-config.json', shape: (j) => {
      if (!j || typeof j.track_mock !== 'boolean') return false;
      if (j.track_mock) return true; // mock 态：只要求显式布尔
      const PH = /^(CHANGE_ME|PLACEHOLDER|xxx+|<[^>]*>|\$\{[^}]+\})$/i;
      // one = 一路配齐真实 token（非占位、≥20）且 pixel/test_event_code 在
      const one = (s) => s && !PH.test((s.access_token || '').trim()) && (s.access_token || '').trim().length >= 20 && ((s.pixel_id || '').trim() || s.test_event_code);
      // 真实态：无任何一路配齐真实 token → 'pending'（真实模式缺凭证/占位不算代码缺口）；
      // 有真实 token 但 pixel 全空且 test_event_code 也空 → false（invalid）
      const anyReal = one(j.meta) || one(j.tiktok);
      if (!anyReal) return 'pending';
      const anyPixel = [j.meta, j.tiktok].some((s) => s && ((s.pixel_id || '').trim() || s.test_event_code || ''));
      return anyPixel ? true : false;
    }, hint: 'track_mock 显式（生产应 false）；真实态需 Meta/TikTok 至少一路 pixel+token' },
];

const PLACEHOLDER = /^(CHANGE_ME|PLACEHOLDER|xxx+|<[^>]+>|\$\{[^}]+\})$/i;

function validateEnvSample(dir) {
  const f = path.join(dir, 'env.sample');
  if (!fs.existsSync(f)) return ENV_ITEMS.map((i) => ({ key: i.key, state: 'pending', why: 'env.sample 缺失' }));
  const lines = fs.readFileSync(f, 'utf8').split('\n');
  const kv = {};
  for (const line of lines) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) kv[m[1]] = m[2].trim();
  }
  return ENV_ITEMS.map((i) => {
    // M02：when 条件——mock/未选分支的凭证不判 pending（如 SMS_PROVIDER=twilio 时不要求 aliyun 四件）
    if (i.when && !i.when(kv)) return { key: i.key, state: 'ready', why: null, skipped: '模式未启用' };
    const v = kv[i.key];
    if (v === undefined || v === '') return { key: i.key, state: 'pending', why: '缺项' };
    if (PLACEHOLDER.test(v)) return { key: i.key, state: 'pending', why: '占位值' };
    if (!i.shape(v)) return { key: i.key, state: 'invalid', why: '格式不符（' + i.hint + '）' };
    return { key: i.key, state: 'ready' };
  });
}

function validateConfigSamples(dir) {
  return CONFIG_ITEMS.map((i) => {
    const f = path.join(dir, i.file);
    if (!fs.existsSync(f)) return { key: i.key, state: 'pending', why: i.file + ' 缺失' };
    let j = null;
    try { j = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return { key: i.key, state: 'invalid', why: 'JSON 解析失败' }; }
    const shape = i.shape(j);
    if (shape === 'pending') return { key: i.key, state: 'pending', why: i.hint + '——真实态凭证缺配' };
    if (!shape) return { key: i.key, state: 'invalid', why: '形状不符（' + i.hint + '）' };
    return { key: i.key, state: 'ready' };
  });
}

function validateCsvSamples(dir) {
  const out = [];
  const msrp = path.join(dir, 'msrp-sources.csv');
  if (!fs.existsSync(msrp)) out.push({ key: 'msrp_csv', state: 'pending', why: 'msrp-sources.csv 缺失' });
  else {
    const txt = fs.readFileSync(msrp, 'utf8');
    const bad = txt.split('\n').filter((l) => l.trim()).filter((l) => !/^(id|\d)/.test(l.trim()) || /,,$/.test(l));
    out.push(bad.length ? { key: 'msrp_csv', state: 'invalid', why: bad.length + ' 行格式错' } : { key: 'msrp_csv', state: 'ready' });
  }
  const codes = path.join(dir, 'digital-codes.csv');
  if (!fs.existsSync(codes)) out.push({ key: 'codes_csv', state: 'pending', why: 'digital-codes.csv 缺失' });
  else {
    const txt = fs.readFileSync(codes, 'utf8');
    const rows = txt.split('\n').filter((l) => l.trim() && !/goods_id/i.test(l));
    const bad = rows.filter((l) => l.split(',').length !== 3);
    out.push(bad.length ? { key: 'codes_csv', state: 'invalid', why: bad.length + ' 行不是三列' } : { key: 'codes_csv', state: 'ready' });
  }
  return out;
}

function validateLegalAndCert(dir) {
  const out = [];
  const legal = path.join(dir, 'legal-status.json');
  if (!fs.existsSync(legal)) out.push({ key: 'legal_status', state: 'pending', why: 'legal-status.json 缺失（法务确认翻转记录）' });
  else {
    try {
      const j = JSON.parse(fs.readFileSync(legal, 'utf8'));
      out.push(j.legal_status === 'approved' ? { key: 'legal_status', state: 'ready' } : { key: 'legal_status', state: 'pending', why: 'legal_status=' + j.legal_status + '（待法务终审）' });
    } catch { out.push({ key: 'legal_status', state: 'invalid', why: 'JSON 解析失败' }); }
  }
  const cert = path.join(dir, 'domain-cert.txt');
  if (!fs.existsSync(cert)) out.push({ key: 'domain_cert', state: 'pending', why: 'domain-cert.txt 缺失（域名+到期日）' });
  else {
    const txt = fs.readFileSync(cert, 'utf8');
    const m = txt.match(/expiry[:=]\s*(\d{4}-\d{2}-\d{2})/);
    if (!m) out.push({ key: 'domain_cert', state: 'invalid', why: '缺 expiry: YYYY-MM-DD' });
    else {
      const days = (new Date(m[1]) - new Date()) / 86400000;
      out.push(days >= 14 ? { key: 'domain_cert', state: 'ready' } : { key: 'domain_cert', state: 'pending', why: `证书 ${Math.ceil(days)} 天后到期（<14 天）` });
    }
  }
  return out;
}

function validateAll(dir) {
  return [...validateEnvSample(dir), ...validateConfigSamples(dir), ...validateCsvSamples(dir), ...validateLegalAndCert(dir)];
}

function main() {
  const argv = process.argv.slice(2);
  const dirIdx = argv.indexOf('--dir');
  const dir = dirIdx >= 0 ? path.resolve(argv[dirIdx + 1]) : null;
  const asJson = argv.includes('--json');
  if (!dir || !fs.existsSync(dir)) { console.error('[validate-inputs] --dir <模板目录> 必须存在（非秘密样例）'); process.exit(2); }
  const items = validateAll(dir);
  const ready = items.filter((i) => i.state === 'ready').length;
  const pending = items.filter((i) => i.state === 'pending');
  const invalid = items.filter((i) => i.state === 'invalid');
  if (asJson) {
    console.log(JSON.stringify({ ready, pending: pending.length, invalid: invalid.length, items }, null, 2));
  } else {
    for (const i of items) console.log(`  ${i.state.toUpperCase().padEnd(7)} ${i.key}${i.why ? ' — ' + i.why : ''}`);
    console.log(`[validate-inputs] ready=${ready}/${items.length} pending=${pending.length} invalid=${invalid.length}`);
  }
  // invalid（格式错）→ exit 1；pending（待用户提供）→ exit 0（不把凭证缺失算代码缺口）
  process.exit(invalid.length ? 1 : 0);
}

if (require.main === module) main();
module.exports = { validateAll, validateEnvSample, validateConfigSamples, validateCsvSamples, ENV_ITEMS, CONFIG_ITEMS };
