#!/usr/bin/env node
/**
 * LOOP-L L79（G-108）：用户真实联调闸门包——external-gate-report。
 *   汇总全部 external gates（真实凭证/真实小额支付/短信/物流/FX/推送/CAPI/域名/法务）为逐项授权表；
 *   每个闸门解锁条件 = 输入校验（L77 validate）+ sandbox 通过（L25/L39 沙箱）+ 用户明确授权（gate-authorizations.json 用户手签）；
 *   --dry-run：只生成 pending 清单与小额联调计划，不执行真实动作（收口决策：真实动作由用户后续触发）。
 * 用法：node scripts/external-gate-report.js --dry-run [--auth <gate-authorizations.json>]
 */
'use strict';
const fs = require('fs');
const path = require('path');

// 闸门总表：{ id, name, unlock 条件链, rollback }
const GATES = [
  { id: 'G1', name: 'dLocal 真实收款（MX/CO/CL/PE）', requires: ['validate:DLOCAL_*', 'sandbox:payments'], auth: true, rollback: '回退 DLOCAL_MOCK=on + 停收款入口（feature flag）' },
  { id: 'G2', name: 'Skydropx/Estafeta 真实物流', requires: ['validate:SKYDROPX_*|ESTAFETA_KEY', 'sandbox:shipping'], auth: true, rollback: '回退 TPL_MODE=mock + 停发货入口' },
  { id: 'G3', name: 'Meta/TikTok CAPI 真实回传', requires: ['validate:capi token', 'mock-check:track_mock=false'], auth: true, rollback: '回退 track_mock=true（事件只落日志）' },
  { id: 'G4', name: 'SMS 真实短信（验证码登录）', requires: ['validate:SMS_*'], auth: true, rollback: '回退 SMS_PROVIDER=mock' },
  { id: 'G5', name: '推送 VAPID + FX_URL 真实源', requires: ['validate:VAPID_*|FX_URL'], auth: true, rollback: 'FX 缺省 mock 参考值（不入定价链）' },
  { id: 'G6', name: '生产域名 + TLS + CORS/PUBLIC_BASE_URL', requires: ['validate:CORS_ORIGIN|PUBLIC_BASE_URL', 'cert:>=14 days'], auth: true, rollback: 'DNS 切回维护页' },
  { id: 'G7', name: '法务确认 + AML 阈值合规定值', requires: ['legal:approved', 'aml:provisional=false'], auth: true, rollback: 'legal_status=pending_legal（协议不可读）+ AML provisional=true' },
  { id: 'G8', name: '真实小额支付联调（首个真实订单）', requires: ['G1', 'amount:<=200 MXN'], auth: true, rollback: '全额退款 + 回退 G1' },
];

function readAuthorizations(p) {
  if (!p || !fs.existsSync(p)) return {};
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return {}; }
}

function report(authFile) {
  const auth = readAuthorizations(authFile);
  const rows = GATES.map((g) => {
    const granted = auth[g.id] === true || auth[g.id] === 'approved';
    return {
      id: g.id, name: g.name, requires: g.requires, rollback: g.rollback,
      state: granted ? 'AUTHORIZED' : 'PENDING',
      next: granted ? '可执行真实动作（责任在授权人）' : `待用户授权（解锁链：${g.requires.join(' → ')}）`,
    };
  });
  const plan = [
    '小额联调计划（G8 解锁后）：',
    '  1. MX 真实收款 1 笔 ≤200 MXN → 确认回调 paid + 对账一致',
    '  2. 全额退款该笔 → 确认 refund 落账',
    '  3. Skydropx 真实面单 1 单 → 确认 label_url + 轨迹拉取',
    '  4. 每步截图+单号入 evidence；任一步失败立即 rollback（见闸门 rollback 列）',
  ];
  return { rows, plan };
}

function main() {
  const argv = process.argv.slice(2);
  const dry = argv.includes('--dry-run');
  const authIdx = argv.indexOf('--auth');
  const authFile = authIdx >= 0 ? path.resolve(argv[authIdx + 1]) : null;
  if (!dry) { console.error('[external-gate-report] 需要 --dry-run（本脚本只出报告，不执行真实动作——收口决策）'); process.exit(2); }
  const { rows, plan } = report(authFile);
  console.log('[external-gate-report] 闸门授权表（--dry-run：只出报告不执行真实动作）');
  for (const r of rows) console.log(`  ${r.state.padEnd(10)} ${r.id} ${r.name} | ${r.next}`);
  console.log(plan.join('\n'));
  const pending = rows.filter((r) => r.state === 'PENDING').length;
  console.log(`[external-gate-report] ${rows.length} gates: AUTHORIZED=${rows.length - pending} PENDING=${pending} → 证据归 docs/reports/LOOP-L/external-gates.txt`);
  const dir = path.resolve(__dirname, '..', '..', '..', '..', 'docs', 'reports', 'LOOP-L'); // scripts→api→src→base→根/docs
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'external-gates.txt'),
    `# external gates ${new Date().toISOString()}（--dry-run 报告；真实动作由用户触发）\n` +
    rows.map((r) => `${r.state} ${r.id} ${r.name} — requires: ${r.requires.join(', ')} — rollback: ${r.rollback}`).join('\n') + '\n' + plan.join('\n') + '\n');
  process.exit(0);
}

if (require.main === module) main();
module.exports = { GATES, report };
