#!/usr/bin/env node
/**
 * LOOP-N N25–N28：sandbox 准备状态汇总——每类 provider 的「本地已就绪 vs 真实 sandbox 未执行」双态报告。
 *   无真实凭证 + 无用户授权 → 全部 blocked-external（不发任何真实请求）。
 *   本地就绪面（可验证）：fake 契约测试、输入校验、回滚剧本——逐项列出测试文件作证据。
 *   输出：docs/reports/LOOP-N/sandbox-readiness.json + 控制台报告。
 * 用法：node scripts/sandbox-readiness.cjs [--json]
 */
'use strict';
const fs = require('fs');
const path = require('path');

const API = path.resolve(__dirname, '..');
const DOCS = path.resolve(API, '..', '..', '..', 'docs'); // api→src→base→海外盲盒/docs（3 级）

// 每类 provider：gate 映射、本地就绪证据（测试/脚本）、真实 sandbox 待办、回滚剧本引用
const PROVIDERS = [
  {
    id: 'dlocal-payments', gate: 'G1', provider: 'dlocal',
    local_ready: [
      'tests/dlocal-contract.test.js（官方 Payins V2 形状+官方向量 byte-exact）',
      'tests/dlocal-signature.test.js（HMAC-SHA256 三段签名）',
      'tests/dlocal-notification.test.js（回调验签+event_id 幂等）',
      'scripts/validate-go-live-inputs.js（DLOCAL_LOGIN/TRANS_KEY/SECRET 形状）',
      'tests/n20-gate-inputs.test.js（闸门链形状接入）',
    ],
    sandbox_todo: ['sandbox.dlocal.com 创建支付→回调→查单→重复通知→对账（凭证到位+G1 授权后）'],
    rollback: '回退 DLOCAL_MOCK=on + 停收款入口（feature flag）',
  },
  {
    id: 'skydropx-shipping', gate: 'G2', provider: 'skydropx',
    local_ready: [
      'tests/n01-skydropx-chain.test.js（quotation→rate→shipment 主链+无 rate 阻断，路由级）',
      'tests/n02-shipping-fields.test.js（五项痕迹/409/422/5xx/超时/并发/回调幂等）',
      'tests/skydropx-oauth.test.js + skydropx-shipment.test.js + skydropx-quotation.test.js（fake 往返）',
      'scripts/validate-go-live-inputs.js（SKYDROPX_CLIENT_ID/SECRET 形状）',
    ],
    sandbox_todo: ['官方沙箱报价→rate→建单→label_url→轨迹→webhook 逐字段核对（[SKYDROPX-NOT-VERIFIED] 收口）'],
    rollback: '回退 TPL_MODE=mock + 停发货入口',
  },
  {
    id: 'estafeta-shipping', gate: 'G2', provider: 'estafeta',
    local_ready: [
      'tests/estafeta-contract.test.js（fake 往返：label/tracking 契约形状）',
      'services/3pl/estafeta.js ready() 守卫（ESTAFETA_KEY 缺失 → ERR_3PL_NOT_READY 503）',
    ],
    sandbox_todo: ['官方沙箱 label 创建→tracking 查询逐字段核对（matrix 2 个 NOT-VERIFIED：POST /labels、GET /tracking——[EST-NOT-VERIFIED] 收口；idempotency 未确认联调时核对）'],
    rollback: '回退 TPL_MODE=mock + 停发货入口', // 与 external-gate-report G2 rollback 同源（N29 单一事实源断言）
  },
  {
    id: 'generic-payout', gate: 'G9', provider: 'generic',
    local_ready: [
      'tests/payout-retry-idempotency.test.js（本地 fake 重试/幂等语义）',
      'scripts/validate-go-live-inputs.js（PAYOUT_MODE=real ⇒ 三件套形状+when 条件）',
      'tests/n20-gate-inputs.test.js（payout-real-kit 逐键形状）',
      'external-gate-report GATES[G9]（≤200 MXN 三步计划+rollback 内置）',
    ],
    sandbox_todo: ['真实通道文档核对 + sandbox 打款 accepted→processing→到账/退回（无通道文档=NOT-VERIFIED 维持）'],
    rollback: '冻结出金队列 + 已打款项人工追回 + 回退 PAYOUT_MODE=mock',
  },
  {
    id: 'sms-vapid-fx-capi', gate: 'G3/G4/G5', provider: 'twilio/aliyun/vapid/fx/meta-tiktok',
    local_ready: [
      'tests/sms-real-shape.test.js（凭证形状/失败/重试/脱敏）',
      'tests/capi-switch.test.js（track_mock 开关两态）',
      'scripts/validate-go-live-inputs.js（SMS_*/VAPID_*/FX_URL/CAPI 形状+when）',
    ],
    sandbox_todo: ['Twilio/Aliyun sandbox 短信（验证码不回显）/VAPID 发送/FX 真实源过期拒绝/CAPI 真实回传 event_id 去重'],
    rollback: '回退 SMS_PROVIDER=mock / track_mock=true / FX mock 参考值',
  },
];

function build() {
  const generatedAt = new Date().toISOString();
  const rows = PROVIDERS.map((p) => ({
    id: p.id, gate: p.gate, provider: p.provider,
    local_status: 'ready', // 本地 fake/校验/回滚已就绪（测试可验证）
    real_status: 'blocked-external', // 无凭证无授权——不发真实请求
    local_ready: p.local_ready,
    sandbox_todo: p.sandbox_todo,
    rollback: p.rollback,
  }));
  const all = { generatedAt, mode: 'no-credentials-no-authorization', providers: rows };
  const outDir = path.join(DOCS, 'reports', 'LOOP-N');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'sandbox-readiness.json'), JSON.stringify(all, null, 2) + '\n');
  return all;
}

function main() {
  const all = build();
  console.log('[sandbox-readiness] 本地就绪面 vs 真实 sandbox 双态：');
  for (const r of all.providers) {
    console.log(`  ${r.id} [${r.gate}] local=${r.local_status} real=${r.real_status}（本地证据 ${r.local_ready.length} 项 / sandbox 待办 ${r.sandbox_todo.length} 项）`);
  }
  console.log('[sandbox-readiness] → docs/reports/LOOP-N/sandbox-readiness.json（blocked-external：零真实请求发出）');
  if (process.argv.includes('--json')) console.log(JSON.stringify(all, null, 2));
}

module.exports = { PROVIDERS, build };
if (require.main === module) main();
