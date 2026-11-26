// Skydropx 3PL Provider（墨西哥多承运商聚合：Estafeta/PaquetExpress/99minutos/DHL/FedEx 一个 API 全覆盖）
// 凭证：SKYDROPX_API_KEY（skydropx.com 注册 → 面板生成 API Key，有 DEMO 测试键）——一个 key 替代逐家承运商开户
// 官方 API 参考：https://pro.skydropx.com/es-MX/api-docs ——**[SKYDROPX-NOT-VERIFIED]** 字段名/端点以实测为准
// 流程：POST /v1/shipments 创建（含地址/包裹）→ 返回 tracking_number + label_url(PDF)；
//       GET /v1/shipments/{id}/track 轨迹；报价 POST /v1/quotations（本层暂不用，运费按 config）
const FLOW = ['queued', 'picked', 'in_transit', 'delivered'];

function ready() {
  return !!(process.env.SKYDROPX_API_KEY || '');
}

function baseUrl() {
  return (process.env.SKYDROPX_URL || 'https://pro.skydropx.com').replace(/\/+$/, '');
}

function headers() {
  return { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.SKYDROPX_API_KEY };
}

/** 创建面单：返回 label_no（= tracking_number）。形状不符显式失败（不造假面单）
 *  payload 由调用方（3pl/index.js）传 { address: {name,phone,street,city,state,postcode,country}, parcel: {weight_kg, description} } */
async function createLabel(carrier, payload = {}) {
  if (!ready()) {
    const e = new Error('ERR_3PL_NOT_READY: TPL_MODE=skydropx pero SKYDROPX_API_KEY no está configurada (se genera en el panel de skydropx.com)');
    e.code = 'ERR_3PL_NOT_READY';
    e.businessCode = 503;
    throw e;
  }
  const a = payload.address || {};
  const body = { // [SKYDROPX-NOT-VERIFIED] 字段名以沙箱实测为准
    carrier: carrier === 'dhl' ? 'DHL' : carrier === 'fedex' ? 'FEDEX' : 'ESTAFETA',
    origin_address: { name: process.env.SHIP_FROM_NAME || 'Blindbox MX', phone: process.env.SHIP_FROM_PHONE || '', street: process.env.SHIP_FROM_STREET || '', city: process.env.SHIP_FROM_CITY || 'CDMX', state: process.env.SHIP_FROM_STATE || 'CDMX', postal_code: process.env.SHIP_FROM_ZIP || '01000', country: 'MX' },
    destination_address: { name: a.name, phone: a.phone, street: a.street, city: a.city, state: a.state, postal_code: a.postcode, country: a.country || 'MX' },
    parcel: { weight: String(payload.parcel && payload.parcel.weight_kg || 1), height: String(payload.parcel && payload.parcel.height_cm || 10), width: String(payload.parcel && payload.parcel.width_cm || 10), length: String(payload.parcel && payload.parcel.length_cm || 10), content: (payload.parcel && payload.parcel.description) || 'premio' },
  };
  const resp = await fetch(baseUrl() + '/v1/shipments', {
    method: 'POST', headers: headers(), body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
  }).catch((e) => { throw Object.assign(new Error('ERR_3PL_HTTP: ' + e.message), { code: 'ERR_3PL_HTTP', businessCode: 503 }); });
  const j = await resp.json().catch(() => null);
  const labelNo = j && (j.tracking_number || (j.data && (j.data.tracking_number || j.data.trackingNumber)) || j.trackingNumber);
  if (!labelNo) {
    throw Object.assign(new Error('ERR_3PL_SHAPE: la respuesta de Skydropx no trae tracking_number (verifica el nombre del campo en sandbox; api-docs: pro.skydropx.com/es-MX/api-docs)'), { code: 'ERR_3PL_SHAPE', businessCode: 503 });
  }
  // 面单 PDF 由运营在 Skydropx 面板/label_url 打印；本地存 label_url 供后续发货页引用（j.label_url || j.data.label_url）
  return String(labelNo);
}

/** 轨迹推进：真实聚合平台由 webhook/轮询推进；skydropx 态本地不推步（与 estafeta 态一致） */
function advance(status) {
  return status;
}

async function queryStatus(carrier, shippingRow) {
  if (!ready()) return { code: 'ERR_3PL_NOT_READY', status: null }
  // [SKYDROPX-NOT-VERIFIED] 沙箱联调须核对状态字段映射
  try {
    const resp = await fetch(`${baseUrl()}/v1/shipments/${encodeURIComponent(shippingRow.label_no)}/track`, { headers: headers(), signal: AbortSignal.timeout(8000) })
    const body = await resp.json().catch(() => null)
    const value = String(body?.status || body?.data?.status || '').toLowerCase()
    return { queued: 'queued', picked: 'picked', in_transit: 'in_transit', en_transito: 'in_transit', delivered: 'delivered', entregado: 'delivered' }[value] || null
  } catch { return { code: 'ERR_3PL_NOT_READY', status: null } }
}


async function trackView(shippingRow) {
  let providerStatus = null;
  if (ready() && shippingRow.label_no) {
    try {
      const resp = await fetch(`${baseUrl()}/v1/shipments/${encodeURIComponent(shippingRow.label_no)}/track`, {
        headers: headers(), signal: AbortSignal.timeout(8000),
      });
      const j = await resp.json().catch(() => null);
      // [SKYDROPX-NOT-VERIFIED] 状态字段/枚举以实测为准（Skydropx 用西班牙语状态如 'en_transito'）
      providerStatus = (j && (j.status || (j.data && j.data.status))) || null;
    } catch { /* provider 不可用 → 回退本地 */ }
  }
  const idx = FLOW.indexOf(shippingRow.status);
  return {
    shipping_id: shippingRow.shipping_id,
    label_no: shippingRow.label_no,
    carrier: shippingRow.carrier,
    status: shippingRow.status,
    provider_status: providerStatus,
    steps: FLOW.map((s, i) => ({ state: s, passed: i <= idx, current: i === idx })),
    eta_days: '2-5',
  };
}

module.exports = { name: 'skydropx', ready, createLabel, advance, queryStatus, trackView };
