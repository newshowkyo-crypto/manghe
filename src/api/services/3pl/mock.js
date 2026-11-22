// 3PL mock（L06 从 services/3pl-mock.js 原样迁入；任务卡 J19 / M6）
// Estafeta 面单 + 轨迹状态机（每查询 +1 步，测试友好）；生产环境由 services/3pl/index.js 的 mock-guard 拦截
const crypto = require('crypto');

const FLOW = ['queued', 'picked', 'in_transit', 'delivered'];

function createLabel(carrier) {
  const prefix = carrier === 'dhl' ? 'DHL' : 'EST';
  return prefix + crypto.randomBytes(5).toString('hex').toUpperCase();
}

/** 轨迹推进：每次查询 +1 步（mock 特性；真实 3PL 由 webhook 推送状态） */
function advance(status) {
  const idx = FLOW.indexOf(status);
  if (idx < 0 || idx === FLOW.length - 1) return status;
  return FLOW[idx + 1];
}

function trackView(shippingRow) {
  const idx = FLOW.indexOf(shippingRow.status);
  return {
    shipping_id: shippingRow.shipping_id,
    label_no: shippingRow.label_no,
    carrier: shippingRow.carrier,
    status: shippingRow.status,
    steps: FLOW.map((s, i) => ({ state: s, passed: i <= idx, current: i === idx })),
    eta_days: '2-5',
  };
}

module.exports = { FLOW, createLabel, advance, trackView };
