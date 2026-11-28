#!/usr/bin/env node
/**
 * LOOP-M M03（G-111）：Provider 契约矩阵——机器可读，防手写漂移。
 *   扫描六类 provider 的实际调用点（方法/host/路径/鉴权/签名/超时/幂等/回调），生成矩阵 JSON：
 *   - verified: 'fixture'（fake-provider 或官方向量契约测试验证过）| 'NOT-VERIFIED'（官方沙箱未实测）
 *   - NOT-VERIFIED 不得标真实完成（wbs-m 完成定义 2：未验证项有 external gate）
 *   - source_fingerprints：源码 sha256 前 12 位——矩阵与代码漂移时指纹先变，测试可察觉
 * 用法：node scripts/provider-contract-report.js [--out docs/external-gates/provider-matrix.json]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const API_DIR = path.resolve(__dirname, '..');
const REPO_DIR = path.resolve(API_DIR, '..', '..', '..'); // base/src/api → 海外盲盒

// 事实源清单：{ file, sha256 } 生成时一并落盘——测试据此察觉代码漂移
const SOURCES = [
  'services/psp-gateway/dlocal/client.js',
  'services/psp-gateway/dlocal/notifications.js',
  'services/3pl/skydropx.js',
  'services/3pl/estafeta.js',
  'services/payout/real.js',
  'services/sms.js',
  'services/fx-sync.js',
  'services/capi/meta.js',
  'services/capi/tiktok.js',
];

// 矩阵数据：与源码逐条对齐（每条的 method/host/path/auth/signature/timeoutMs/idempotency/callback
// 都抄自对应源文件行；改动源码时本表必须同步——指纹 hash 会暴露漂移）
function buildMatrix() {
  const endpoints = [
    // ===== dLocal（L19/L20/L21：官方 Payins V2；dlocal-contract/signature/notification.test fixture 验证）=====
    {
      provider: 'dlocal', method: 'POST', host: 'https://api.dlocal.com', path: '/payments',
      auth: 'X-Login + X-Trans-Key 头；Authorization: V2-HMAC-SHA256, Signature: <hex>',
      signature: 'HMAC-SHA256(secret, X-Login + X-Date + RequestBody) hex（三段直接拼接；transKey 不进签名）',
      timeoutMs: 15000, idempotency: 'X-Idempotency-Key 头（≤42 字符，官方 7 天幂等窗；createPayment 以 payId 作键）',
      callback: '/api/callback/dlocal', sandboxHost: 'https://sandbox.dlocal.com',
      verified: 'fixture', fixtureTest: 'tests/dlocal-contract.test.js + dlocal-signature.test.js + dlocal-notification.test.js（官方向量 byte-exact + 本地 fake 往返）',
    },
    {
      provider: 'dlocal', method: 'GET', host: 'https://api.dlocal.com', path: '/payments/:id',
      auth: '同上（GET 签名原文 body 为空串）',
      signature: 'HMAC-SHA256(secret, X-Login + X-Date + "") hex',
      timeoutMs: 15000, idempotency: '不适用（查询幂等）',
      callback: null, sandboxHost: 'https://sandbox.dlocal.com',
      verified: 'fixture', fixtureTest: 'tests/dlocal-contract.test.js（查单 404 形状）',
    },
    {
      provider: 'dlocal', method: 'POST', host: 'https://api.dlocal.com', path: '通知回执（dLocal → 我方）',
      auth: 'Signature 头（无前缀）= HMAC(secret, X-Login + X-Date + rawBody) 恒时比对',
      signature: '验签绑定 rawBody；MOCK 态保留 dev 夹具形状（仅 mock&&!realReady）；真实态 x-hash 旧形状明确拒绝',
      timeoutMs: null, idempotency: 'event_id 去重键（refund_id/dispute_id/payment_id:status）+ provider_txn_id 唯一索引',
      callback: '/api/callback/dlocal', sandboxHost: null,
      verified: 'fixture', fixtureTest: 'tests/dlocal-notification.test.js + callback-security.test.js',
    },
    // ===== Skydropx（L32/L33/L34：OAuth + quotation + shipment；本地 fake 往返）=====
    {
      provider: 'skydropx', method: 'POST', host: 'https://pro.skydropx.com', path: '/v1/oauth/token',
      auth: 'OAuth2 client_credentials（application/x-www-form-urlencoded：grant_type/client_id/client_secret/scope）',
      signature: '无（Bearer token 制）；SKYDROPX_CLIENT_ID/CLIENT_SECRET；未配回退 SKYDROPX_API_KEY Bearer 直用（兼容）',
      timeoutMs: 10000, idempotency: 'token 缓存至过期前 60s；401 强制刷新一次重试；并发去重共享刷新',
      callback: null, sandboxHost: 'SKYDROPX_URL 可覆盖（fake 测试专用）',
      verified: 'fixture', fixtureTest: 'tests/skydropx-oauth.test.js（本地 fake OAuth 往返）',
    },
    {
      provider: 'skydropx', method: 'POST', host: 'https://pro.skydropx.com', path: '/v1/quotations',
      auth: 'Bearer OAuth token',
      signature: '无；提交前 validateShipmentFields（地址六项+postcode 5 位 MX+parcel 重量 (0,30]/尺寸 [1,120]）',
      timeoutMs: 10000, idempotency: '不适用（报价无副作用）',
      callback: null, sandboxHost: 'SKYDROPX_URL 可覆盖',
      verified: 'fixture', fixtureTest: 'tests/skydropx-quotation.test.js（多 rate 选择/缺 rate 阻断）',
    },
    {
      provider: 'skydropx', method: 'POST', host: 'https://pro.skydropx.com', path: '/v1/shipments',
      auth: 'Bearer OAuth token',
      signature: '无；非 2xx → ERR_3PL_CREATE 含状态码与 provider error 显式失败（不造假面单）',
      timeoutMs: 10000, idempotency: 'Idempotency-Key 头 = cashout 侧 shipping id（重试同键 Provider 返回首个建单）',
      callback: '/api/callback/3pl', sandboxHost: 'SKYDROPX_URL 可覆盖',
      verified: 'fixture', fixtureTest: 'tests/skydropx-shipment.test.js（幂等键/持久化三列）',
    },
    {
      provider: 'skydropx', method: 'GET', host: 'https://pro.skydropx.com', path: '/v1/shipments/:id/track',
      auth: 'Bearer OAuth token',
      signature: '无',
      timeoutMs: 8000, idempotency: '查询幂等；轮询兜底每小时（L35）',
      callback: null, sandboxHost: 'SKYDROPX_URL 可覆盖',
      verified: 'fixture', fixtureTest: 'tests/shipping-callback-polling.test.js（轮询推进/补偿）',
    },
    // ===== Estafeta（L06 预接线：[EST-NOT-VERIFIED] 沙箱联调须逐字段核对）=====
    {
      provider: 'estafeta', method: 'POST', host: 'https://api.estafeta.com/v3', path: '/labels',
      auth: 'Authorization: APIKey <ESTAFETA_KEY>',
      signature: '无（API Key 直用）',
      timeoutMs: 10000, idempotency: '未确认（联调时核对）',
      callback: '/api/callback/3pl', sandboxHost: 'ESTAFETA_URL 可覆盖',
      verified: 'NOT-VERIFIED', fixtureTest: null,
    },
    {
      provider: 'estafeta', method: 'GET', host: 'https://api.estafeta.com/v3', path: '/tracking（端点未核对）',
      auth: 'Authorization: APIKey <ESTAFETA_KEY>',
      signature: '无',
      timeoutMs: 10000, idempotency: '查询幂等',
      callback: null, sandboxHost: 'ESTAFETA_URL 可覆盖',
      verified: 'NOT-VERIFIED', fixtureTest: null,
    },
    // ===== generic payout（D0 通道插槽：[GENERIC-PAYOUT-NOT-VERIFIED] 通道方文档核对）=====
    {
      provider: 'generic-payout', method: 'POST', host: 'GENERIC_PAYOUT_BASE_URL（env）', path: '/payouts',
      auth: 'Authorization: Bearer <GENERIC_PAYOUT_API_KEY>',
      signature: '回调 x-signature = HMAC-SHA256(GENERIC_PAYOUT_SECRET, body)',
      timeoutMs: 15000, idempotency: 'body.payout_id（=cashout_id）+ Provider 侧 Idempotency-Key（L28：重试同键返回首个受理）',
      callback: '/api/callback/payout/generic', sandboxHost: null,
      verified: 'NOT-VERIFIED', fixtureTest: 'tests/payout-retry-idempotency.test.js（本地 fake 语义验证，通道形状未核对）',
    },
    // ===== SMS（sms.js：Twilio REST / 阿里云 Dysmsapi）=====
    {
      provider: 'sms-twilio', method: 'POST', host: 'https://api.twilio.com', path: '/2010-04-01/Accounts/:sid/Messages.json',
      auth: 'Basic Auth（accountSid:authToken）',
      signature: '无（Basic）',
      timeoutMs: 10000, idempotency: '不适用（发送有 429/限流在调用方）',
      callback: null, sandboxHost: null,
      verified: 'fixture', fixtureTest: 'tests/sms-provider.test.js（HTTP 形状 mock）',
    },
    {
      provider: 'sms-aliyun', method: 'POST', host: 'https://dysmsapi.ap-southeast-1.aliyuncs.com', path: '/（RPC 签名）',
      auth: 'AccessKey 签名（aliyun RPC）',
      signature: 'aliyun RPC 签名（sms.js 内实现）',
      timeoutMs: 10000, idempotency: '不适用',
      callback: null, sandboxHost: null,
      verified: 'fixture', fixtureTest: 'tests/sms-provider.test.js',
    },
    // ===== FX（fx-sync.js：每小时刷 currency_rate）=====
    {
      provider: 'fx', method: 'GET', host: 'FX_URL（env，缺省 open.er-api.com）', path: '/v6/latest/USD',
      auth: '无（免 key 源）',
      signature: '无',
      timeoutMs: 8000, idempotency: '查询幂等；L59：过期汇率（updated_at>25h）拒用不进定价链',
      callback: null, sandboxHost: 'FX_URL 可覆盖（fake 测试）',
      verified: 'fixture', fixtureTest: 'tests/fx-pricing.test.js（过期拒用/坏 JSON）',
    },
    // ===== CAPI（meta/tiktok 转化回传）=====
    {
      provider: 'capi-meta', method: 'POST', host: 'https://graph.facebook.com', path: '/v18.0/:pixel_id/events',
      auth: 'access_token query 参数（settings.meta.access_token）',
      signature: '无（token 制）',
      timeoutMs: 8000, idempotency: 'event_id 去重（Meta 侧幂等）；track_mock=false 才真实发送（services/capi/index.js:107）',
      callback: null, sandboxHost: 'settings.meta.api_base 可注入（fake endpoint）',
      verified: 'fixture', fixtureTest: 'tests/capi-contract.test.js（fake endpoint 脱敏事件）',
    },
    {
      provider: 'capi-tiktok', method: 'POST', host: 'https://business-api.tiktok.com', path: '/open_api/v1.3/event/track/',
      auth: 'access_token 头（settings.tiktok.access_token）',
      signature: '无（token 制）',
      timeoutMs: 8000, idempotency: 'event_id 去重；track_mock=false 才真实发送',
      callback: null, sandboxHost: 'settings.tiktok.api_base 可注入',
      verified: 'fixture', fixtureTest: 'tests/capi-contract.test.js',
    },
  ];

  const source_fingerprints = {};
  for (const rel of SOURCES) {
    const abs = path.join(API_DIR, rel);
    if (fs.existsSync(abs)) {
      source_fingerprints[rel] = crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex').slice(0, 12);
    }
  }

  const summary = {
    total: endpoints.length,
    fixture: endpoints.filter((e) => e.verified === 'fixture').length,
    NOT_VERIFIED: endpoints.filter((e) => e.verified === 'NOT-VERIFIED').length,
  };
  return { generated_at: new Date().toISOString(), summary, endpoints, source_fingerprints };
}

function main() {
  const argv = process.argv.slice(2);
  const outIdx = argv.indexOf('--out');
  const out = outIdx >= 0 ? path.resolve(argv[outIdx + 1]) : path.join(REPO_DIR, 'docs', 'external-gates', 'provider-matrix.json');
  const matrix = buildMatrix();
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(matrix, null, 2) + '\n');
  console.log(`[provider-matrix] ${matrix.summary.total} 端点（fixture=${matrix.summary.fixture} NOT-VERIFIED=${matrix.summary.NOT_VERIFIED}）→ ${out}`);
  console.log('[provider-matrix] NOT-VERIFIED 不得标真实完成——官方沙箱联调后逐条翻 verified（M10/M11/M14/M39）');
}

if (require.main === module) main();
module.exports = { buildMatrix, SOURCES };
