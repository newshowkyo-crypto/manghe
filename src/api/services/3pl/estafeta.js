// Estafeta REST 客户端预接线（L06）——**预接线≠已联调**
// 按 Estafeta 公开 API 文档形状实现（API Key 鉴权 + label/tracking 资源）；
// ⚠ 具体端点路径/请求体/响应字段名须在沙箱联调时逐字段核对（标注 [EST-NOT-VERIFIED]），
//   解析不到预期字段时抛 ERR_3PL_SHAPE 而非猜测兜底——宁可显式失败不造假面单。
// TPL_MODE=estafeta 且 ESTAFETA_KEY 缺失 → ready()=false → ERR_3PL_NOT_READY(503)
const credentials = require('../../lib/credential-resolver');
function ready() {
  return !!credentials.readRuntime('ESTAFETA_KEY');
}

function baseUrl() {
  return credentials.readRuntime('ESTAFETA_URL', 'https://api.estafeta.com/v3').replace(/\/+$/, ''); // [EST-NOT-VERIFIED] 沙箱联调须核对
}

function notReady() {
  const e = new Error('ERR_3PL_NOT_READY: TPL_MODE=estafeta pero ESTAFETA_KEY no está configurada');
  e.code = 'ERR_3PL_NOT_READY';
  e.businessCode = 503;
  return e;
}

/** 创建面单：返回 label_no（与 mock 形状一致，路由无感）
 *  [EST-NOT-VERIFIED] 请求/响应字段以沙箱实测为准 */
async function createLabel(carrier, payload = {}) {
  if (!ready()) throw notReady();
  const resp = await fetch(`${baseUrl()}/labels`, {
    method: 'POST', redirect: 'error',
    headers: { 'Content-Type': 'application/json', Authorization: `APIKey ${credentials.readRuntime('ESTAFETA_KEY')}` },
    body: JSON.stringify({ carrier, service: payload.service || 'standard', ...payload }),
    signal: AbortSignal.timeout(10000),
  }).catch((e) => { throw Object.assign(new Error('ERR_3PL_HTTP: ' + e.message), { code: 'ERR_3PL_HTTP', businessCode: 503 }); });
  const j = await resp.json().catch(() => null);
  const labelNo = j && (j.labelNumber || j.label_no || j.trackingNumber);
  if (!resp.ok || !labelNo) {
    throw Object.assign(new Error('ERR_3PL_SHAPE: la respuesta de Estafeta no trae el campo de número de guía (verifica la forma en sandbox)'), { code: 'ERR_3PL_SHAPE', businessCode: 503 });
  }
  return String(labelNo);
}

/** 轨迹推进：真实 3PL 由 webhook 推送状态；estafeta 态本地不推步（返回原状态，联调期接 webhook 替换） */
function advance(status) {
  return status;
}

async function queryStatus(carrier, shippingRow) {
  if (!ready()) return { code: 'ERR_3PL_NOT_READY', status: null }
  // [EST-NOT-VERIFIED] 沙箱联调须核对状态字段映射
  try {
    const resp = await fetch(`${baseUrl()}/tracking?trackingNumber=${encodeURIComponent(shippingRow.label_no)}`, { headers: { Authorization: `APIKey ${credentials.readRuntime('ESTAFETA_KEY')}` }, signal: AbortSignal.timeout(8000) })
    const body = await resp.json().catch(() => null)
    const value = String(body?.status || body?.state || '').toLowerCase()
    return { queued: 'queued', picked: 'picked', in_transit: 'in_transit', delivered: 'delivered' }[value] || null
  } catch { return { code: 'ERR_3PL_NOT_READY', status: null } }
}


async function trackView(shippingRow) {
  const FLOW = ['queued', 'picked', 'in_transit', 'delivered'];
  const idx = FLOW.indexOf(shippingRow.status);
  let providerStatus = null;
  if (ready() && shippingRow.label_no) {
    try {
      const resp = await fetch(`${baseUrl()}/tracking?trackingNumber=${encodeURIComponent(shippingRow.label_no)}`, {
        headers: { Authorization: `APIKey ${credentials.readRuntime('ESTAFETA_KEY')}` },
        signal: AbortSignal.timeout(8000),
      });
      const j = await resp.json().catch(() => null);
      // [EST-NOT-VERIFIED] 状态字段映射以沙箱实测为准
      providerStatus = j && (j.status || (j.events && j.events.length && j.events[j.events.length - 1].state)) || null;
    } catch { /* provider 不可用 → 回退本地 */ }
  }
  return {
    shipping_id: shippingRow.shipping_id,
    label_no: shippingRow.label_no,
    carrier: shippingRow.carrier,
    status: shippingRow.status,
    provider_status: providerStatus, // null=未获取（联调核对后接通映射）
    steps: FLOW.map((s, i) => ({ state: s, passed: i <= idx, current: i === idx })),
    eta_days: '2-5',
  };
}

module.exports = { name: 'estafeta', ready, createLabel, advance, queryStatus, trackView };
